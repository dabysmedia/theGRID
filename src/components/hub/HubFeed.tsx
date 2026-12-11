"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react"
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
  /** Detail height last measured, px (-1 = not yet). */
  measured: number
  /** Held, and on screen at some point since (see the release in apply). */
  heldSeen: boolean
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
 * `onlyIfAbove` leaves the scroll alone unless the section's top is already off
 * the screen (used when the section shrinks back, so the reader is not left
 * stranded in whatever was below it).
 *
 * Aims at the section's own top edge, not its header: a header can be held
 * somewhere else by `position: sticky` (a folding or held area).
 */
/**
 * Fired on a held section (an area with its full view open) once the reader
 * has scrolled all the way away from it; its More toggle closes the view.
 */
const FEED_RELEASE_EVENT = "feedrelease"

/** Ends the glide in progress, if any: a newer one always wins. */
let stopGlide: (() => void) | null = null

export function focusFeedSection(target: HTMLElement | null, { onlyIfAbove = false } = {}) {
  const anchor = target?.closest<HTMLElement>("[data-feed-section]")
  if (!anchor) return
  stopGlide?.()
  stopGlide = null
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
    if (stopGlide === stop) stopGlide = null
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
  stopGlide = stop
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
    // Keep what is on screen still when a section wholly above it changes
    // size (an area's full view closing behind the reader): the browser's own
    // scroll anchoring is off in the feed. Returned so the caller can lay the
    // feed out in this same frame, before the shifted scroll is painted.
    let shift = 0
    const viewTop = scroller.getBoundingClientRect().top
    nodesRef.current.forEach((node, index) => {
      const detail = metricsRef.current[index].detail
      if (
        activeRef.current &&
        node.measured >= 0 &&
        detail !== node.measured &&
        node.section.getBoundingClientRect().bottom < viewTop
      ) {
        shift += detail - node.measured
      }
      node.measured = detail
    })
    if (shift !== 0 && scroller.scrollTop > 0) {
      scroller.scrollTop += shift
      lastScrollRef.current = scroller.scrollTop
    }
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
      const fold =
        folding &&
        stickTop != null &&
        slack > 0 &&
        !node.section.hasAttribute("data-feed-held") &&
        !node.section.hasAttribute("data-feed-scroll-away")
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
    return shift !== 0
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
    const scrolling = activeRef.current && !staticRef.current
    const { start, gap, viewport } = geometryRef.current
    /** The slot's top edge, px below the top of the scroll viewport. */
    let top = start - scrollTop
    nodes.forEach((node, index) => {
      const { open: grown, lead } = layout[index]
      // Scrolled all the way past (or back above) an area whose full view is
      // open: put it away. Only once it has been on screen while held, so a
      // ring or deep link that opens an area off screen still gets there.
      const size = lead + metrics[index].collapsed + grown * metrics[index].detail
      if (!scrolling || !node.section.hasAttribute("data-feed-held")) node.heldSeen = false
      else if (top < viewport && top + size > 0) node.heldSeen = true
      else if (node.heldSeen) {
        node.heldSeen = false
        node.section.dispatchEvent(new CustomEvent(FEED_RELEASE_EVENT))
      }
      top += size + gap
      // An area whose full view is open is being read: once passed it stays
      // fully shown and just scrolls away (no fold either, see measure), so
      // nothing in it fades or is cut while the reader is in it. Its size is
      // the same either way.
      const value = lead > 0 && node.section.hasAttribute("data-feed-held") ? 1 : grown
      // A folding section keeps its full size (`lead` is what the fold has
      // taken so far): the browser's sticky block does the folding inside it.
      const height = pinned[index] && !activeRef.current ? -1 : lead + grown * metrics[index].detail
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
        measured: before?.measured ?? -1,
        heldSeen: before?.heldSeen ?? false,
        stickTop: before?.stickTop ?? Number.NaN,
        slack: before?.slack ?? Number.NaN,
      }
    })

    const observer = (observerRef.current ??= new ResizeObserver(() => {
      // A shift (see measure) is laid out at once, in the frame it is painted.
      if (measure()) apply(scrollerRef.current?.scrollTop ?? 0)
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
    // An area's full view opening or closing (`data-feed-held`, set by
    // whichever component owns that area, often not a re-render of this one)
    // switches its fold and --p at once, without waiting for it to resize.
    const held = new MutationObserver(() => {
      if (measure()) apply(scroller.scrollTop)
      schedule()
    })
    if (feedRef.current) {
      held.observe(feedRef.current, { subtree: true, attributes: true, attributeFilter: ["data-feed-held"] })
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
      held.disconnect()
      observerRef.current?.disconnect()
      observerRef.current = null
      observed.clear()
      cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    }
  }, [apply, feedRef, measure, schedule, scrollerRef])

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
  fold = true,
  held = false,
  accent,
  pinned = false,
  className,
  staticClassName,
  detailClassName,
  label,
}: {
  /**
   * The area's full view is open (FeedMore): it stops folding and fading so
   * it reads like a page, and its header rides at the top of the screen as a
   * bar in the area's colour, keeping the Less toggle in reach.
   */
  held?: boolean
  /** The area's colour, for the held header bar and the full view's rule. */
  accent?: string
  /**
   * False: once passed, the section is not held under its header and cut from
   * below; it simply scrolls away with the page while `--p` still runs down,
   * so its content can animate out as it goes (the crew list). Its size and
   * place are the same either way.
   */
  fold?: boolean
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
      data-feed-scroll-away={fold ? undefined : ""}
      data-feed-held={held ? "" : undefined}
      aria-label={label}
      className={cn("hub-feed-section min-w-0", className)}
      style={{ "--p": 0, ...(accent ? { "--feed-accent": accent } : null) } as CSSProperties}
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

/**
 * An area’s name in its header, large enough to tell at a glance which area is
 * on screen (and which one a held header belongs to). Every area header uses it,
 * so the feed reads as a run of clearly named areas, each in a light tint of its
 * own colour. `as="span"` inside a button.
 */
export function FeedAreaTitle({
  children,
  color,
  className,
  as: Tag = "h3",
}: {
  children: ReactNode
  /** The area’s accent; the title wears a light tint of it. */
  color?: string
  className?: string
  as?: "h3" | "span"
}) {
  return (
    <Tag
      className={cn("feed-area-title block min-w-0 truncate", className)}
      style={color ? { color: `color-mix(in srgb, ${color} 58%, white)` } : undefined}
    >
      {children}
    </Tag>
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
        <FeedAreaTitle as={onOpen ? "span" : "h3"} color={color}>{title}</FeedAreaTitle>
        <span className="mt-1 flex items-baseline gap-1.5">
          {value != null && (
            <span className="text-lg font-semibold leading-none tracking-tight tabular-nums text-foreground">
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

/** What an area's More/Less toggle and its full view share. */
export interface FeedMoreState {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** DOM id of the full view, for the toggle's aria-controls. */
  id: string
}

/** Full-view state for an area that keeps its own (the trackers). */
export function useFeedMore(id: string): FeedMoreState {
  const [open, setOpen] = useState(false)
  return { open, onOpenChange: setOpen, id }
}

/**
 * An area's third size. Scrolling gives every area two (folded under its
 * header, and its detail grown out); the More toggle in the area's header
 * (FeedMoreToggle) grows this full, verbose view in place below the detail.
 * Nothing leaves the feed.
 *
 * While it is open the section is held (`FeedSection held`): it reads like a
 * page and its header, with the Less toggle, stays at the top of the screen.
 *
 * The full view mounts on first open (it may load data of its own) and then
 * stays mounted, so closing and reopening it never respawns anything.
 */
export function FeedMore({
  open,
  id,
  children,
  className,
}: Pick<FeedMoreState, "open" | "id"> & {
  children: ReactNode
  /** Applied while open (spacing above), so a shut view leaves no gap. */
  className?: string
}) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  return (
    <HubCollapse open={open} durationMs={HUB_SECTION_MOTION_MS} className={cn(open && className)}>
      <div id={id} inert={!open} className="pb-1">
        {/* Hairline in the area's colour: the detail ends, its full view begins. */}
        <div aria-hidden className="feed-more-rule mb-3 h-px" />
        {mounted ? children : null}
      </div>
    </HubCollapse>
  )
}

/**
 * The More/Less control in an area's header. Drawn in the area's own colour
 * and shape (a tile beside a tile glyph, a pill beside a round + button), so it
 * reads as part of that header rather than a generic button. Opening glides
 * the area to the top so its full view lands in view; closing brings the
 * header back if the reader had scrolled into the view.
 */
export function FeedMoreToggle({
  open,
  onOpenChange,
  id,
  color,
  title,
  label = "More",
  icon: Icon,
  shape = "tile",
  className,
}: FeedMoreState & {
  /** Area accent. */
  color: string
  /** Area name, for the accessible label ("See more sleep"). */
  title: string
  /** What the closed toggle says. */
  label?: string
  /** Leading icon while closed (e.g. Play for "Start"). */
  icon?: LucideIcon
  /** `tile` matches a rounded-square glyph, `pill` a round button beside it. */
  shape?: "tile" | "pill"
  className?: string
}) {
  const ref = useRef<HTMLButtonElement>(null)
  // Scrolled all the way away from the open view: put it away (HubFeedEngine).
  useEffect(() => {
    const section = ref.current?.closest("[data-feed-section]")
    if (!open || !section) return
    const release = () => onOpenChange(false)
    section.addEventListener(FEED_RELEASE_EVENT, release)
    return () => section.removeEventListener(FEED_RELEASE_EVENT, release)
  }, [open, onOpenChange])
  const toggle = () => {
    const next = !open
    onOpenChange(next)
    // The glide re-aims as it settles, so the view growing (or shrinking)
    // under it as this commits is taken care of.
    focusFeedSection(ref.current, { onlyIfAbove: !next })
  }
  return (
    <button
      ref={ref}
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-controls={id}
      aria-label={open ? `Show less ${title.toLowerCase()}` : `${label === "More" ? "See more" : label} ${title.toLowerCase()}`}
      data-open={open ? "" : undefined}
      className={cn(
        "feed-more-toggle ui-press inline-flex shrink-0 items-center justify-center gap-1 border text-[12px] font-semibold touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60",
        shape === "pill" ? "h-8 rounded-full pl-2.5 pr-2" : "h-9 rounded-xl pl-2.5 pr-2",
        className,
      )}
      style={{ "--feed-more-accent": color } as CSSProperties}
    >
      {Icon && !open && <Icon className="size-3.5" aria-hidden />}
      <span>{open ? "Less" : label}</span>
      <ChevronDown
        className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")}
        aria-hidden
      />
    </button>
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
