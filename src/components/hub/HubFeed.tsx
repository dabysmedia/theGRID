"use client"

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react"
import { HubCollapse, HUB_SECTION_MOTION_MS } from "@/components/hub/HubMotion"
import {
  FEED_PIN_TOP,
  feedScrollEnd,
  feedStickTops,
  layoutFeed,
  type FeedSectionLayout,
  type FeedSectionMetrics,
} from "@/lib/hub-feed"
import { toneActiveClass, toneFocusClass, type UiTone } from "@/components/ui/styles"
import { cn } from "@/lib/utils"

/**
 * Hub feed — the scrolling overview.
 *
 * Sections are plain children of the feed element marked `data-feed-section`.
 * Each has an always-visible block and an optional detail block. As a section
 * scrolls up into view its detail grows (height and `--p`, the 0…1 open
 * fraction, written from scroll position with no React state per frame), and
 * the charts inside read `--p` in CSS, so bars and lines literally grow.
 *
 * Once a section is scrolled past, it folds back up under its header, and
 * that part is done by the browser, not by script: the header and detail are
 * one `position: sticky` block in a rail that is taller than the section by
 * the detail's height. The block holds still at its pin line while the
 * section's own (clipped) bottom edge rises under it, then leaves with it.
 * Nothing changes size during a fold, so it tracks the finger exactly on
 * phones, where scrolling runs ahead of script by a frame or more. Script
 * only updates `--p` there, which shrinks the charts in place.
 * See `src/lib/hub-feed.ts` for the numbers.
 */

type SectionNodes = {
  section: HTMLElement
  fixed: HTMLElement | null
  detail: HTMLElement | null
  inner: HTMLElement | null
  open: number
  /** Detail height last written, px; -1 = natural height (pinned), -2 = nothing yet. */
  height: number
  /** Whether the native fold (sticky header, slack rail) is switched on. */
  fold: boolean
  /** Whether the section's bottom edge is clipping its detail. */
  clip: boolean
  /** Pin line and rail slack last written, px. */
  stickTop: number
  slack: number
}

function motionReduced(): boolean {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.classList.contains("grid-reduce-motion")
  )
}

function scrollParentOf(element: HTMLElement): HTMLElement {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 1) {
      return node
    }
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/**
 * Glide the feed so the section holding `target` rests at the top of the
 * screen, where it is fully open. For a section that just grew in place (the
 * crew list) so the growth lands in view instead of below the fold.
 *
 * `onlyIfAbove` leaves the scroll alone unless the header is already off the
 * top (used when the section shrinks back, so the reader is not left stranded
 * in whatever was below it).
 */
export function focusFeedSection(target: HTMLElement | null, { onlyIfAbove = false } = {}) {
  const section = target?.closest<HTMLElement>("[data-feed-section]")
  const anchor = section?.querySelector<HTMLElement>("[data-feed-static]")
  if (!anchor) return
  const scroller = scrollParentOf(anchor)
  const isPage = scroller === document.scrollingElement || scroller === document.documentElement
  /** How far the header is from its resting line, px (negative = above it). */
  const offset = () =>
    anchor.getBoundingClientRect().top - (isPage ? 0 : scroller.getBoundingClientRect().top) - FEED_PIN_TOP
  const first = offset()
  if (onlyIfAbove ? first >= 0 : Math.abs(first) < 2) return
  const behavior: ScrollBehavior = motionReduced() ? "auto" : "smooth"
  scroller.scrollBy({ top: first, behavior })
  if (behavior === "auto") return

  // The goal can move while this glides: sections above fold, and ones still
  // loading (the food timeline, a deep link's target) grow. Re-aim once each
  // glide settles, a few times at most, until the reader takes over.
  const source: HTMLElement | Document = isPage ? document : scroller
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const
  let timer = 0
  let corrections = 0
  const stop = () => {
    window.clearTimeout(timer)
    source.removeEventListener("scrollend", settle)
    for (const type of inputs) scroller.removeEventListener(type, stop)
  }
  const arm = () => {
    source.addEventListener("scrollend", settle, { once: true })
    for (const type of inputs) scroller.addEventListener(type, stop, { passive: true, once: true })
    timer = window.setTimeout(settle, 900)
  }
  function settle() {
    stop()
    const rest = offset()
    if (Math.abs(rest) <= 6 || corrections++ >= 4) return
    scroller.scrollBy({ top: rest, behavior })
    arm()
  }
  arm()
}

/**
 * Drives the feed. Render it as the FIRST child of the feed element: React runs
 * layout effects in tree order, so this sizes the sections and settles the
 * scroll position before any later sibling (the ring bay, the steps chart)
 * measures itself for a FLIP morph.
 */
export function HubFeedEngine({
  scrollerRef,
  feedRef,
  active,
}: {
  scrollerRef: RefObject<HTMLElement | null>
  feedRef: RefObject<HTMLElement | null>
  /** False while a hub panel is expanded: every detail block stays shut. */
  active: boolean
}) {
  const nodesRef = useRef<SectionNodes[]>([])
  const metricsRef = useRef<FeedSectionMetrics[]>([])
  const frameRef = useRef(0)
  const activeRef = useRef(active)
  const observerRef = useRef<ResizeObserver | null>(null)
  const observedRef = useRef(new Set<Element>())
  const geometryRef = useRef({ start: 0, gap: 0, viewport: 0 })
  /** Details are simply all open when nothing scrolls or motion is reduced. */
  const staticRef = useRef(false)
  /** Where the feed was scrolled to, kept while a panel is expanded. */
  const lastScrollRef = useRef(0)
  const savedScrollRef = useRef(0)
  /**
   * Where the feed should land after returning to the overview. Sections that
   * were collapsed for the expanded panel (the training rail) only regain their
   * size a moment later, so the first scroll can be clamped short; the resize
   * that follows finishes the job unless the user has started scrolling.
   */
  const restoreRef = useRef<{ target: number; until: number } | null>(null)

  /** Read sizes. Only called when layout is already clean (mount, resize). */
  const measure = useCallback(() => {
    const scroller = scrollerRef.current
    const feed = feedRef.current
    if (!scroller || !feed) return
    metricsRef.current = nodesRef.current.map(({ fixed, inner }) => ({
      collapsed: fixed?.offsetHeight ?? 0,
      detail: inner?.offsetHeight ?? 0,
    }))
    const style = getComputedStyle(feed)
    const scrollerStyle = getComputedStyle(scroller)
    // offsetTop ignores transforms, so an entrance animation on the feed cannot skew this.
    const feedTop =
      feed.offsetParent === scroller
        ? feed.offsetTop
        : feed.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    const geometry = {
      start: feedTop + (parseFloat(style.paddingTop) || 0),
      gap: parseFloat(style.rowGap) || 0,
      viewport: scroller.clientHeight,
    }
    geometryRef.current = geometry
    staticRef.current =
      motionReduced() || !(scrollerStyle.overflowY === "auto" || scrollerStyle.overflowY === "scroll")

    // Reserve the feed's full scroll range up front (see feedScrollEnd).
    let minHeight = 0
    if (activeRef.current && !staticRef.current) {
      const below = parseFloat(scrollerStyle.paddingBottom) || 0
      const end = feedScrollEnd({
        ...geometry,
        tail: (parseFloat(style.paddingBottom) || 0) + below,
        sections: metricsRef.current,
      })
      if (end > 0) minHeight = end + geometry.viewport - feedTop - below
    }
    feed.style.minHeight = minHeight > 0 ? `${Math.ceil(minHeight)}px` : ""

    // Hand the fold to the browser: where each header pins, and how far its
    // rail lets it ride (the detail's height) before it leaves with the section.
    const folding = activeRef.current && !staticRef.current
    const stickTops = feedStickTops({ ...geometry, sections: metricsRef.current })
    feed.toggleAttribute("data-feed-contain", folding)
    nodesRef.current.forEach((node, index) => {
      const stickTop = stickTops[index]
      const slack = metricsRef.current[index].detail
      const fold = folding && stickTop != null && slack > 0
      if (fold !== node.fold) {
        node.fold = fold
        node.section.toggleAttribute("data-feed-fold", fold)
      }
      if (!fold || stickTop == null) return
      // (Written the first time too: the cached value starts as NaN.)
      if (!(Math.abs(stickTop - node.stickTop) < 0.5)) {
        node.stickTop = stickTop
        node.section.style.setProperty("--feed-stick-top", `${stickTop.toFixed(1)}px`)
      }
      if (!(Math.abs(slack - node.slack) < 0.5)) {
        node.slack = slack
        node.section.style.setProperty("--feed-slack", `${slack.toFixed(1)}px`)
      }
    })
  }, [feedRef, scrollerRef])

  /** Apply the layout for a scroll position. Writes only; never reads layout. */
  const apply = useCallback((scrollTop: number) => {
    const nodes = nodesRef.current
    const metrics = metricsRef.current
    if (!nodes.length || metrics.length !== nodes.length) return
    let layout: FeedSectionLayout[]
    // A pinned section is the one the expanded panel is built from (the food
    // timeline under the calories ring): it stays fully open at its natural height.
    const pinned = nodes.map((node) => node.section.hasAttribute("data-feed-pinned"))
    if (!activeRef.current) layout = nodes.map((_, index) => ({ open: pinned[index] ? 1 : 0, lead: 0 }))
    else if (staticRef.current) layout = metrics.map((m) => ({ open: m.detail > 0 ? 1 : 0, lead: 0 }))
    else layout = layoutFeed({ scrollTop, ...geometryRef.current, sections: metrics })
    nodes.forEach((node, index) => {
      const { open: value, lead } = layout[index]
      // A folding section keeps its full size (`lead` is what the fold has
      // taken so far): the browser's sticky block does the folding inside it.
      const height = pinned[index] && !activeRef.current ? -1 : lead + value * metrics[index].detail
      // The section's bottom edge only needs to cut once it is fully open or
      // folding; before that it would trim glows under a closed header.
      const clip = node.fold && (lead > 0 || value >= 0.999)
      if (clip !== node.clip) {
        node.clip = clip
        node.section.toggleAttribute("data-feed-clip", clip)
      }
      if (Math.abs(value - node.open) < 0.001 && Math.abs(height - node.height) < 0.5) return
      if (Math.abs(value - node.open) >= 0.001) {
        node.open = value
        node.section.style.setProperty("--p", value.toFixed(3))
        node.section.toggleAttribute("data-feed-open", value > 0.55)
        node.detail?.toggleAttribute("inert", value < 0.05)
      }
      if (Math.abs(height - node.height) >= 0.5) {
        node.height = height
        if (node.detail) node.detail.style.height = height < 0 ? "auto" : `${height.toFixed(1)}px`
      }
    })
  }, [])

  const schedule = useCallback(() => {
    if (frameRef.current) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0
      const scroller = scrollerRef.current
      if (!scroller) return
      apply(scroller.scrollTop)
      scroller.toggleAttribute("data-feed-scrolled", activeRef.current && scroller.scrollTop > 2)
    })
  }, [apply, scrollerRef])

  // Re-collect sections after every commit: they mount and unmount with hub state.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const feed = feedRef.current
    if (!scroller || !feed) return
    const previous = new Map(nodesRef.current.map((node) => [node.section, node]))
    nodesRef.current = Array.from(
      feed.querySelectorAll<HTMLElement>(":scope > [data-feed-section]"),
    ).map((section) => {
      const before = previous.get(section)
      return {
        section,
        fixed: section.querySelector<HTMLElement>("[data-feed-static]"),
        detail: section.querySelector<HTMLElement>("[data-feed-detail]"),
        inner: section.querySelector<HTMLElement>("[data-feed-detail-inner]"),
        open: before?.open ?? -1,
        height: before?.height ?? -2,
        fold: before?.fold ?? false,
        clip: before?.clip ?? false,
        stickTop: before?.stickTop ?? Number.NaN,
        slack: before?.slack ?? Number.NaN,
      }
    })

    const observer = (observerRef.current ??= new ResizeObserver(() => {
      measure()
      const restore = restoreRef.current
      const view = scrollerRef.current
      if (restore && view) {
        if (!activeRef.current || performance.now() > restore.until) restoreRef.current = null
        else if (Math.abs(view.scrollTop - restore.target) > 1) {
          apply(restore.target)
          view.scrollTop = restore.target
          lastScrollRef.current = view.scrollTop
        }
      }
      schedule()
    }))
    const wanted = new Set<Element>([scroller])
    for (const { fixed, inner } of nodesRef.current) {
      if (fixed) wanted.add(fixed)
      if (inner) wanted.add(inner)
    }
    // Keep the one Set (never swap it): the unmount cleanup clears this same
    // object, so a re-run of the effects (Fast Refresh, StrictMode) re-observes
    // everything instead of trusting a stale "already observed" list.
    const observed = observedRef.current
    for (const element of [...observed]) {
      if (!wanted.has(element)) {
        observer.unobserve(element)
        observed.delete(element)
      }
    }
    for (const element of wanted) {
      if (!observed.has(element)) {
        observer.observe(element)
        observed.add(element)
      }
    }
  })

  // Entering or leaving the overview. Leaving remembers where the feed was and
  // starts the expanded panel at the top; coming back sizes every section for
  // the remembered position first (so that offset exists) and then scrolls to it.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const wasActive = activeRef.current
    activeRef.current = active
    if (wasActive && !active) savedScrollRef.current = lastScrollRef.current
    measure()
    const target = active ? (wasActive ? scroller.scrollTop : savedScrollRef.current) : 0
    apply(target)
    if (wasActive !== active) {
      scroller.scrollTop = target
      if (active) lastScrollRef.current = target
      restoreRef.current = active && target > 0 ? { target, until: performance.now() + 1500 } : null
    }
    scroller.toggleAttribute("data-feed-scrolled", active && target > 2)
  }, [active, apply, measure, scrollerRef])

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const observed = observedRef.current
    const onScroll = () => {
      if (activeRef.current) lastScrollRef.current = scroller.scrollTop
      schedule()
    }
    // Any deliberate input ends a pending scroll restore.
    const onInput = () => {
      restoreRef.current = null
    }
    scroller.addEventListener("scroll", onScroll, { passive: true })
    scroller.addEventListener("wheel", onInput, { passive: true })
    scroller.addEventListener("touchstart", onInput, { passive: true })
    scroller.addEventListener("pointerdown", onInput, { passive: true })
    scroller.addEventListener("keydown", onInput)
    return () => {
      scroller.removeEventListener("scroll", onScroll)
      scroller.removeEventListener("wheel", onInput)
      scroller.removeEventListener("touchstart", onInput)
      scroller.removeEventListener("pointerdown", onInput)
      scroller.removeEventListener("keydown", onInput)
      observerRef.current?.disconnect()
      observerRef.current = null
      observed.clear()
      cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    }
  }, [schedule, scrollerRef])

  return null
}

/**
 * One feed section: `children` is the always-visible block, `detail` the part
 * that grows on scroll.
 */
export function FeedSection({
  show = true,
  children,
  detail,
  pinned = false,
  className,
  staticClassName,
  detailClassName,
  label,
}: {
  /**
   * Keep the detail fully open, at its natural height, while a hub panel is
   * expanded. For the one section an expanded panel is built from.
   */
  pinned?: boolean
  /** Unmounted when false (a hub panel is expanded and this block steps aside). */
  show?: boolean
  children: ReactNode
  detail?: ReactNode
  className?: string
  /** Classes for the always-visible block (e.g. `relative` as a positioning origin). */
  staticClassName?: string
  detailClassName?: string
  label?: string
}) {
  if (!show) return null
  return (
    <section
      data-feed-section=""
      data-feed-pinned={pinned ? "" : undefined}
      aria-label={label}
      className={cn("hub-feed-section min-w-0", className)}
      style={{ "--p": 0 } as React.CSSProperties}
    >
      {/* The rail is taller than the section by the detail's height once the
          engine switches the fold on; the block inside it is what sticks. */}
      <div data-feed-rail="" className="hub-feed-rail">
        <div data-feed-stick="" className="hub-feed-stick">
          <div data-feed-static="" className={staticClassName}>
            {children}
          </div>
          {detail != null && detail !== false && (
            <div data-feed-detail="" className="hub-feed-detail" style={{ height: 0 }}>
              <div data-feed-detail-inner="" className={cn("hub-feed-detail-inner pt-4", detailClassName)}>
                {detail}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/** Compact title row for a section that has no instrument of its own. */
export function FeedSectionHeader({
  icon: Icon,
  title,
  value,
  unit,
  caption,
  color,
  onOpen,
  openLabel,
  trailing,
  narrowChevron = true,
}: {
  icon: LucideIcon
  title: string
  value?: ReactNode
  unit?: ReactNode
  caption?: ReactNode
  /** Accent colour for the icon tile and value. */
  color: string
  onOpen?: () => void
  openLabel?: string
  trailing?: ReactNode
  /** False drops the chevron under 360px, for a row that has its own button beside it. */
  narrowChevron?: boolean
}) {
  const body = (
    <>
      <span
        className="grid size-10 shrink-0 place-items-center rounded-xl border"
        style={{
          color,
          borderColor: `color-mix(in srgb, ${color} 28%, transparent)`,
          background: `color-mix(in srgb, ${color} 10%, transparent)`,
        }}
      >
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="type-hud-micro block">{title}</span>
        <span className="mt-0.5 flex items-baseline gap-1.5">
          {value != null && (
            <span className="text-xl font-semibold leading-none tracking-tight tabular-nums text-foreground">
              {value}
            </span>
          )}
          {unit != null && <span className="text-xs text-muted-foreground">{unit}</span>}
        </span>
        {caption != null && (
          <span className="mt-1 block truncate text-[11px] text-muted-foreground/75">{caption}</span>
        )}
      </span>
      {trailing}
      {onOpen && (
        <span
          aria-hidden
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-muted-foreground transition-colors group-hover:border-white/20 group-hover:text-foreground",
            !narrowChevron && "max-[359px]:hidden",
          )}
        >
          <ChevronRight className="size-4" />
        </span>
      )}
    </>
  )
  const rowClass = "flex w-full min-w-0 items-center gap-3 rounded-2xl px-1 py-1 text-left"
  if (!onOpen) return <div className={rowClass}>{body}</div>
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={openLabel ?? `Open ${title.toLowerCase()}`}
      className={cn(
        rowClass,
        "ui-press group touch-manipulation hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
      )}
    >
      {body}
    </button>
  )
}

/** Card that holds a section's grown-out detail. */
export function FeedDetailCard({
  children,
  className,
  accent,
}: {
  children: ReactNode
  className?: string
  /** Soft colour wash in the top-left corner. */
  accent?: string
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 max-[359px]:p-3 sm:p-4",
        className,
      )}
      style={
        accent
          ? {
              backgroundImage: `radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, ${accent} 11%, transparent), transparent 62%)`,
            }
          : undefined
      }
    >
      {children}
    </div>
  )
}

/**
 * An area's third size. Scrolling gives every area two (folded under its
 * header, and its detail grown out); "See more" grows the full, verbose view in
 * place below the detail and glides the area to the top so it lands in view,
 * and "Show less" folds it back, the way the crew list does. Nothing leaves
 * the feed.
 *
 * The full view mounts on first open (it may load data of its own) and then
 * stays mounted, so closing and reopening it never respawns anything.
 * Controlled with `open`/`onOpenChange`, or left to keep its own state.
 */
export function FeedMore({
  open: openProp,
  onOpenChange,
  color,
  label = "See more",
  children,
  className,
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Area accent for the button. */
  color: string
  /** What the closed button says. */
  label?: string
  children: ReactNode
  className?: string
}) {
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const [openLocal, setOpenLocal] = useState(false)
  const open = openProp ?? openLocal
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const toggle = () => {
    const next = !open
    if (openProp === undefined) setOpenLocal(next)
    onOpenChange?.(next)
    focusFeedSection(root.current, { onlyIfAbove: !next })
  }
  return (
    <div ref={root} className={className}>
      <HubCollapse open={open} durationMs={HUB_SECTION_MOTION_MS}>
        <div id={id} inert={!open} className="pb-3">
          {mounted ? children : null}
        </div>
      </HubCollapse>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={id}
        className="ui-press inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold touch-manipulation hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60"
        style={{
          color: `color-mix(in srgb, ${color} 62%, white)`,
          background: `color-mix(in srgb, ${color} 9%, transparent)`,
          borderColor: `color-mix(in srgb, ${color} 22%, transparent)`,
        }}
      >
        {open ? "Show less" : label}
        <ChevronDown
          className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
          aria-hidden
        />
      </button>
    </div>
  )
}

/** An action at the foot of a detail card (log, start): it opens a sheet or another screen. */
export function FeedOpenButton({
  children,
  onClick,
  tone = "primary",
  color,
  icon: Icon,
  className,
}: {
  children: ReactNode
  onClick: () => void
  /** Leading icon for an action (log, add); without one the button ends in a chevron. */
  icon?: LucideIcon
  tone?: UiTone
  /** Section accent; overrides `tone`. */
  color?: string
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "ui-press group inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold touch-manipulation hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-2",
        color ? "border focus-visible:outline-white/60" : [toneActiveClass[tone], toneFocusClass[tone]],
        className,
      )}
      style={
        color
          ? {
              color: `color-mix(in srgb, ${color} 62%, white)`,
              background: `color-mix(in srgb, ${color} 13%, transparent)`,
              borderColor: `color-mix(in srgb, ${color} 26%, transparent)`,
            }
          : undefined
      }
    >
      {Icon && <Icon className="size-4" aria-hidden />}
      {children}
      {!Icon && (
        <ChevronRight
          className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
      )}
    </button>
  )
}
