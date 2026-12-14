/**
 * The hub feed's shell: the native counterpart of the web app's
 * `src/components/hub/HubFeed.tsx`.
 *
 * The hub is one scrolling feed of areas. Each area has an always-visible
 * header (`children` of FeedSection), a detail that comes alive as it scrolls
 * into view, and optionally a full view grown in place by the More / Less
 * toggle in its header (FeedMore + FeedMoreToggle). Nothing in the feed opens a
 * screen of its own.
 */
import type { LucideIcon } from "lucide-react-native"
import { ChevronDown, ChevronRight, Maximize2, Minimize2 } from "lucide-react-native"
import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react"
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  scrollTo,
  runOnUI,
  type AnimatedRef,
  type SharedValue,
} from "react-native-reanimated"
import { LinearGradient } from "expo-linear-gradient"

import { IdleDateProvider } from "~/state/ActiveDate"
import { alpha, colors, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { Collapse, FitCollapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { easeGlide, useMotionReduced, useTimedValue } from "~/ui/motion"
import { holdSettledSync } from "~/ui/settledSync"

/* ── Scroll context ─────────────────────────────────────────────────────── */

type FeedContextValue = {
  scrollRef: AnimatedRef<Animated.ScrollView>
  scrollY: SharedValue<number>
  viewport: SharedValue<number>
  contentHeight: SharedValue<number>
  /** Where the stack of sections starts inside the scroll content. */
  feedTop: SharedValue<number>
  /** Height of the chrome floating over the top of the feed: the feed scrolls under it. */
  topInset: number
  /** The lowest scroll offset: minus the inset on iOS, where the inset is a content inset. */
  minScroll: number
  /**
   * Glide the section with this label to the top of the feed (the web app's
   * `focusFeedSection`); with `open`, open its full view first (the web's `goToArea`).
   */
  focusSection: (label: string, options?: { open?: boolean }) => void
  /** Glide back to the top of the feed. */
  scrollToTop: () => void
  registerSection: (label: string, top: number) => void
  /**
   * Hands the feed an area's place (its top and height in the feed), so the
   * feed can move it on the UI thread when an area above it is put away (see
   * PendingShut). Returns the unregister.
   */
  registerBox: (id: string, top: SharedValue<number>, height: SharedValue<number>) => () => void
  /** Set by an area as it puts its full view away above the screen. */
  pendingShut: SharedValue<PendingShut | null>
  /**
   * The browser build only reports a view's layout when its size changes, not
   * when it moves, so there sections ask to be measured again whenever the
   * feed's height changes. Returns the unregister. (A phone reports moves too.)
   */
  registerRemeasure: (remeasure: (feed: ViewRef) => void) => () => void
  /** How an area's More toggle lets a ring open its full view. Returns the unregister. */
  registerOpener: (label: string, open: () => void) => () => void
}

type ViewRef = ComponentRef<typeof View>

/** An area's place in the feed, as the feed can correct it on the UI thread. */
type SectionBox = { id: string; top: SharedValue<number>; height: SharedValue<number> }

/**
 * An area putting its full view away above the screen. When the layout lands,
 * iOS keeps the screen still (maintainVisibleContentPosition) by moving the
 * scroll back by the height that went, in one scroll event. Every area below
 * moved up by as much, but their places only reach the UI thread a few frames
 * later, through JS; until then each would think it sat that much lower and
 * play its motion there (headers let go, cards fade). So the feed moves their
 * places itself, in the same scroll event as the scroll.
 */
type PendingShut = { id: string; top: number; at: number }

/**
 * On a phone the areas are the scroll view's own children, so iOS can keep the
 * reader's place by the first area in view whenever an area above the screen
 * changes size. The browser anchors its scroll by itself, so the browser build
 * keeps them in one wrapper.
 */
const FLAT_FEED = Platform.OS !== "web"
const KEEP_VISIBLE_POSITION = { minIndexForVisible: 0 }
const FEED_GAP = rem(2.25)
const FEED_END = sp(6)

const FeedContext = createContext<FeedContextValue | null>(null)

function useFeed(): FeedContextValue {
  const value = useContext(FeedContext)
  if (!value) throw new Error("Feed components must be inside FeedScroll")
  return value
}

/** An area's place in the feed, as FeedFollowDay watches it. */
type WatchedPlace = { top: SharedValue<number>; height: SharedValue<number>; measured: SharedValue<number> }
const SectionWatchContext = createContext<((place: WatchedPlace) => void) | null>(null)

/** How far below the screen, in screens, an area still follows a picked day at once. */
const FOLLOW_BELOW = 1

/**
 * Around an area in the feed (outside its FeedSection, which stays the feed's
 * own child): while the area waits well below the screen it follows a day
 * picked on the hub only once the app is idle, so picking a day builds only
 * what is in sight, or near it. An area above the screen always follows at
 * once, so nothing on screen moves when one catches up. Within a screen of the
 * bottom edge it catches up as it comes, in a render that gives way to a
 * finger, well before it shows.
 */
export function FeedFollowDay({ children }: { children: ReactNode }) {
  const { scrollY, viewport, feedTop } = useFeed()
  const [place, setPlace] = useState<WatchedPlace | null>(null)
  const [waiting, setWaiting] = useState(false)
  const wait = useCallback((next: boolean) => startTransition(() => setWaiting(next)), [])
  useAnimatedReaction(
    () => {
      if (!place || !place.measured.value) return false
      return feedTop.value + place.top.value - scrollY.value > viewport.value * (1 + FOLLOW_BELOW)
    },
    (next, previous) => {
      if (next !== previous) runOnJS(wait)(next)
    },
    [place],
  )
  return (
    <SectionWatchContext.Provider value={setPlace}>
      <IdleDateProvider live={!waiting}>{children}</IdleDateProvider>
    </SectionWatchContext.Provider>
  )
}

/** Glide to an area by its label, e.g. from a ring: `const focus = useFocusSection(); focus("Sleep", { open: true })`. */
export function useFocusSection() {
  return useFeed().focusSection
}

/** For chrome over the feed: how far it has scrolled (0 at the top), and a way back to the top. */
export function useFeedScroll() {
  const { scrollY, minScroll, scrollToTop } = useFeed()
  const scrolled = useDerivedValue(() => scrollY.value - minScroll)
  return { scrolled, scrollToTop }
}

/** Where an area header stops while its area folds under it: this far below the chrome (the web's FEED_PIN_TOP). */
const FEED_PIN_TOP = sp(2)
/** How much of an area has to be under a stopped header before its glow is full. A number, not sp(), in a worklet. */
const GLOW_RAMP = sp(3)

/** The scrolling feed. Its direct children should be FeedSections (or anything else that stacks). */
export function FeedScroll({
  children,
  header,
  chrome,
  backdrop,
  topInset = 0,
  contentStyle,
  refreshControl,
}: {
  children: ReactNode
  /** Rendered above the sections, inside the scroll content. */
  header?: ReactNode
  /** Drawn over the top of the feed (a floating header); it can read the scroll with useFeedScroll. */
  chrome?: ReactNode
  /** Drawn behind the feed, still and full size; it can read the scroll with useFeedScroll too. */
  backdrop?: ReactNode
  /** Height of that chrome: the feed starts below it and scrolls up under it. */
  topInset?: number
  contentStyle?: StyleProp<ViewStyle>
  refreshControl?: React.ReactElement
}) {
  const ref = useAnimatedRef<Animated.ScrollView>()
  // On iOS the room under the chrome is a content inset, so pull to refresh
  // shows below the chrome; elsewhere it is a spacer at the top of the content.
  const insetNative = Platform.OS === "ios"
  const minScroll = insetNative ? -topInset : 0
  const scrollY = useSharedValue(minScroll)
  const viewport = useSharedValue(800)
  const contentHeight = useSharedValue(0)
  const tops = useRef(new Map<string, number>())
  const openers = useRef(new Map<string, () => void>())
  const feedTop = useSharedValue(0)
  const feedRef = useRef<ViewRef>(null)
  const remeasures = useRef(new Set<(feed: ViewRef) => void>())
  const registerRemeasure = useCallback((remeasure: (feed: ViewRef) => void) => {
    remeasures.current.add(remeasure)
    return () => {
      remeasures.current.delete(remeasure)
    }
  }, [])

  const boxes = useSharedValue<SectionBox[]>([])
  const pendingShut = useSharedValue<PendingShut | null>(null)
  const lastContent = useSharedValue(0)
  /** A glide to an area: where it is now, and where it is headed (NaN: none). */
  const glide = useSharedValue(0)
  const glideTarget = useSharedValue(Number.NaN)

  // While the feed moves, Reanimated must not re-render rested views into
  // React: that holds back its updates for a frame or two, and stopped headers
  // twitch (see settledSync). A note to the JS side every 100ms is plenty.
  const lastHold = useSharedValue(0)
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y
      const content = event.contentSize?.height ?? 0
      const pending = pendingShut.value
      if (pending) {
        // The event that carries the put-away: the content shrank, and iOS
        // moved the scroll back by exactly as much to keep the screen still.
        const shrunk = lastContent.value - content
        if (shrunk > 0.5 && Math.abs(scrollY.value - y - shrunk) <= 1.5) {
          const list = boxes.value
          for (let i = 0; i < list.length; i++) {
            const box = list[i]
            if (box.id === pending.id) box.height.value = box.height.value - shrunk
            else if (box.top.value > pending.top) box.top.value = box.top.value - shrunk
          }
          pendingShut.value = null
        } else if (Date.now() - pending.at > 800) {
          pendingShut.value = null
        }
      }
      if (content > 0 && content !== lastContent.value) {
        lastContent.value = content
        contentHeight.value = content
      }
      scrollY.value = y
      const now = Date.now()
      if (now - lastHold.value > 100) {
        lastHold.value = now
        runOnJS(holdSettledSync)()
      }
    },
    // A finger on the feed takes it back from a glide.
    onBeginDrag: () => {
      glideTarget.value = Number.NaN
    },
  })

  // A glide to an area runs here on the UI thread, so a busy JS thread (the
  // area's full view rendering as it opens) never holds it back. It never
  // aims past the end the feed has right now; as an opening area grows, the end
  // moves on and the glide follows it to the line.
  useAnimatedReaction(
    () => {
      if (Number.isNaN(glideTarget.value)) return Number.NaN
      return Math.min(glide.value, Math.max(minScroll, contentHeight.value - viewport.value))
    },
    (y) => {
      if (Number.isNaN(y)) return
      if (Math.abs(y - scrollY.value) > 0.25) scrollTo(ref, 0, y, false)
      if (Math.abs(y - glideTarget.value) < 0.5) glideTarget.value = Number.NaN
    },
    [minScroll, ref],
  )
  const reduced = useMotionReduced()
  const glideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const glideTo = useCallback(
    (to: number) => {
      runOnUI((target: number, instant: boolean) => {
        "worklet"
        const from = scrollY.value
        cancelAnimation(glide)
        glide.value = from
        glideTarget.value = target
        // Longer for a longer way, within a range that always reads as one motion.
        const duration = Math.min(600, 340 + Math.abs(target - from) * 0.2)
        glide.value = instant ? target : withTiming(target, { duration, easing: easeGlide })
      })(to, reduced)
      // An area at the very end may stop growing short of the line: stop following then.
      if (glideTimer.current) clearTimeout(glideTimer.current)
      glideTimer.current = setTimeout(() => {
        glideTarget.value = Number.NaN
      }, 1500)
    },
    [glide, glideTarget, scrollY, reduced],
  )
  useEffect(
    () => () => {
      if (glideTimer.current) clearTimeout(glideTimer.current)
    },
    [],
  )

  const registerBox = useCallback(
    (id: string, top: SharedValue<number>, height: SharedValue<number>) => {
      runOnUI((box: SectionBox) => {
        "worklet"
        boxes.value = boxes.value.filter((entry) => entry.id !== box.id).concat([box])
      })({ id, top, height })
      return () => {
        runOnUI((key: string) => {
          "worklet"
          boxes.value = boxes.value.filter((entry) => entry.id !== key)
        })(id)
      }
    },
    [boxes],
  )

  // The inset can settle after the first frame (safe area): keep a feed that
  // is still at its top at the new top.
  const lastMin = useRef(minScroll)
  useEffect(() => {
    const was = lastMin.current
    lastMin.current = minScroll
    if (was === minScroll || !insetNative) return
    runOnUI(() => {
      "worklet"
      if (scrollY.value <= was + 1) scrollTo(ref, 0, minScroll, false)
    })()
  }, [minScroll, insetNative, ref, scrollY])

  const registerSection = useCallback((label: string, top: number) => {
    tops.current.set(label, top)
  }, [])

  const registerOpener = useCallback((label: string, open: () => void) => {
    openers.current.set(label, open)
    return () => {
      if (openers.current.get(label) === open) openers.current.delete(label)
    }
  }, [])

  const focusSection = useCallback(
    (label: string, options?: { open?: boolean }) => {
      if (options?.open) openers.current.get(label)?.()
      const top = tops.current.get(label)
      if (top == null) return
      // Its header lands on the pin line, just under the chrome. The glide
      // starts at once and follows the area as it grows (see glideTo).
      glideTo(Math.max(minScroll, feedTop.value + top - (topInset + FEED_PIN_TOP)))
    },
    [glideTo, feedTop, minScroll, topInset],
  )

  const scrollToTop = useCallback(() => {
    runOnUI(() => {
      "worklet"
      scrollTo(ref, 0, minScroll, true)
    })()
  }, [ref, minScroll])

  const value = useMemo(
    () => ({
      scrollRef: ref,
      scrollY,
      viewport,
      contentHeight,
      feedTop,
      topInset,
      minScroll,
      focusSection,
      scrollToTop,
      registerSection,
      registerBox,
      pendingShut,
      registerRemeasure,
      registerOpener,
    }),
    [
      ref,
      scrollY,
      viewport,
      contentHeight,
      feedTop,
      topInset,
      minScroll,
      focusSection,
      scrollToTop,
      registerSection,
      registerBox,
      pendingShut,
      registerRemeasure,
      registerOpener,
    ],
  )

  return (
    <FeedContext.Provider value={value}>
      {backdrop}
      <Animated.ScrollView
        ref={ref}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        contentInset={insetNative ? { top: topInset } : undefined}
        contentOffset={insetNative ? { x: 0, y: -topInset } : undefined}
        scrollIndicatorInsets={insetNative ? { top: topInset } : undefined}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        maintainVisibleContentPosition={FLAT_FEED ? KEEP_VISIBLE_POSITION : undefined}
        onLayout={(event) => {
          viewport.value = event.nativeEvent.layout.height
        }}
        onContentSizeChange={(_, height) => {
          contentHeight.value = height
          const feed = feedRef.current
          if (Platform.OS === "web" && feed) remeasures.current.forEach((remeasure) => remeasure(feed))
        }}
        contentContainerStyle={FLAT_FEED ? [contentStyle, styles.flatFeed] : contentStyle}
      >
        {/* On a phone the areas sit straight in the scroll content (see FLAT_FEED),
            spaced by its gap; what is not an area cancels the gap beside it. */}
        {!insetNative && topInset > 0 && <View style={[{ height: topInset }, FLAT_FEED && styles.flatLead]} />}
        {header != null && (FLAT_FEED ? <View style={styles.flatLead}>{header}</View> : header)}
        {FLAT_FEED ? (
          children
        ) : (
          <View
            ref={feedRef}
            style={styles.feed}
            onLayout={(event) => {
              feedTop.value = event.nativeEvent.layout.y
            }}
          >
            {children}
          </View>
        )}
        {FLAT_FEED && <View style={styles.flatEnd} />}
      </Animated.ScrollView>
      {chrome}
    </FeedContext.Provider>
  )
}

/* ── Section ────────────────────────────────────────────────────────────── */

const SectionProgress = createContext<SharedValue<number> | null>(null)

/**
 * How far the surrounding area has come into view, 0 → 1 (the web feed's `--p`).
 * Charts read it to grow their marks as the area arrives:
 *
 *   const p = useFeedProgress()
 *   const bar = useAnimatedStyle(() => ({ transform: [{ scaleY: p.value }] }))
 */
export function useFeedProgress(): SharedValue<number> {
  const value = useContext(SectionProgress)
  const fallback = useSharedValue(1)
  return value ?? fallback
}

const SectionFold = createContext<SharedValue<number> | null>(null)

/**
 * How far a passed area has folded so far, in px (0 until it folds): the
 * height its rising bottom edge has closed over while the detail held still.
 * A detail that wants to fold its own way, like the food log stacking into a
 * deck, rides this.
 */
export function useFeedFold(): SharedValue<number> {
  const value = useContext(SectionFold)
  const fallback = useSharedValue(0)
  return value ?? fallback
}

/**
 * How an area's More toggle tells its section that the full view is open, so the
 * section can hold its header and close the view once the reader has left.
 */
type SectionHold = {
  /** The section's label, which its More toggle glides to. */
  label: string
  hold: (open: boolean, close: () => void) => void
  /** The full view as the section sees it (see FeedMoreCollapse). */
  more: SectionMore
  /** The toggle also hands over how to open and close the area, so its detail card can do it on a tap. */
  expandable: (expand: CardExpand | null) => void
}
const SectionHoldContext = createContext<SectionHold | null>(null)

/**
 * An area's full view as its section sees it: how tall it stands open, and a
 * switch that shuts it at once, for when the section puts it away out of sight.
 */
type SectionMore = { shut: SharedValue<number>; height: SharedValue<number> }

/**
 * Put a held area away above the screen at once, without moving what is on it:
 * iOS keeps the place (see FLAT_FEED and PendingShut). The browser anchors its
 * scroll by itself, so there it closes as usual.
 */
const KEEP_PLACE_ON_RELEASE = FLAT_FEED

/**
 * An area that can grow its full view: tapping its detail card does what its
 * More / Less toggle does (as tapping the HRV tile grows its chart).
 */
type CardExpand = { open: boolean; toggle: () => void; color: string }
const CardExpandContext = createContext<CardExpand | null>(null)

/**
 * The expand glyph on a card that opens its area: the card's first heading
 * shows it, beside its summary, so the card reads as something to tap.
 */
type CardGlyph = { first: string | null; claim: (id: string) => () => void; shown: SharedValue<number>; color: string }
const CardGlyphContext = createContext<CardGlyph | null>(null)

/** For a card's heading: the glyph to show at its end, if this heading is the card's first. */
export function useCardGlyph(): { shown: SharedValue<number>; color: string } | null {
  const card = useContext(CardGlyphContext)
  const id = useId()
  const claim = card?.claim
  useEffect(() => claim?.(id), [claim, id])
  return card && card.first === id ? { shown: card.shown, color: card.color } : null
}

/** Grow / shrink glyph, cross-fading as the area opens and closes (the HRV tile's). */
export function ExpandGlyph({ shown, color }: { shown: SharedValue<number>; color: string }) {
  const grow = useAnimatedStyle(() => ({ opacity: 1 - shown.value }))
  const shrink = useAnimatedStyle(() => ({ opacity: shown.value }))
  const ink = tint(color, 62)
  return (
    <View style={styles.glyph} pointerEvents="none">
      <Animated.View style={[styles.glyphIcon, grow]}>
        <Maximize2 size={sp(3.5)} color={ink} strokeWidth={2.2} />
      </Animated.View>
      <Animated.View style={[styles.glyphIcon, shrink]}>
        <Minimize2 size={sp(3.5)} color={ink} strokeWidth={2.2} />
      </Animated.View>
    </View>
  )
}

/**
 * Where a section sits, for the rows of its detail that play out on their own
 * as each reaches the top of the feed (FeedLeaveRow).
 */
type SectionPlace = {
  sectionRef: React.RefObject<ViewRef | null>
  feedTop: SharedValue<number>
  /** The section's top in the feed, less the bleed of a pinning section's box. */
  top: SharedValue<number>
  bleed: number
  scrollY: SharedValue<number>
  minScroll: number
  /**
   * The line a row recedes toward: the pin line under the chrome, or, while the
   * area is held with its header stopped there, that header's bottom edge.
   */
  line: SharedValue<number>
  /**
   * How much of their receding the rows are let to show, 0 → 1: all of it,
   * except in a held area (its full view open, being read), where it comes in
   * only as the area's end comes up the screen and the next area with it.
   */
  letThrough: SharedValue<number>
  arrival: SharedValue<number>
  /**
   * How far what is drawn here sits from where it lies in the layout: a
   * stopped header is carried down by its pin, a folding detail held still by
   * its lead (each counters the scroll by that much).
   */
  shift: SharedValue<number>
  /** Calls back whenever the section's layout may have moved its rows. */
  onRelayout: (remeasure: () => void) => () => void
}
const SectionPlaceContext = createContext<SectionPlace | null>(null)

/** How far below the pin line a FeedLeaveRow starts to play out (measured at its middle). */
const LEAVE_ROW_WINDOW = sp(40)
/**
 * How much of a FeedLeaveRow is still there as its middle reaches the pin line.
 * It never plays out fully in view: it keeps going at the same pace under the
 * chrome, the way the crew's cards are still half there as they go under it.
 */
const LEAVE_ROW_AT_LINE = 0.55
/** The scroll over which a FeedLeaveRow plays out all the way, at that pace. */
const LEAVE_ROW_TRAVEL = LEAVE_ROW_WINDOW / (1 - LEAVE_ROW_AT_LINE)
/** In a held area: how far its end rises up the screen while its rows' receding comes in. */
const HELD_LEAVE_RAMP = sp(40)

/** How far past its own box a pinning section still shows: out to the screen's sides, and up into the gap above. */
const FOLD_BLEED_X = sp(5.5)
const FOLD_BLEED_TOP = sp(8)

export function FeedSection({
  label,
  show = true,
  children,
  detail,
  accent,
  held: heldProp,
  onRelease,
  fold = true,
  leaveUnder = false,
  deck = false,
  style,
}: {
  /** The area's name: its accessibility label and its key for `useFocusSection`. */
  label: string
  /** Not rendered when false. */
  show?: boolean
  /** The always-visible header block. */
  children: ReactNode
  /** The part that comes alive on scroll (usually FeedDetailCards, then a FeedMore). */
  detail?: ReactNode
  /** The area's colour, for the glow under a pinned header. */
  accent?: string
  /**
   * The area is being read with its full view open: its header rides at the top
   * of the feed until the end of the area pushes it off. A FeedMoreToggle in the
   * header sets this by itself; pass it only for an area with its own control.
   */
  held?: boolean
  /** Called once a held area has been scrolled fully out of view, to close it. */
  onRelease?: () => void
  /**
   * Once scrolled past, the area folds away under its header (default). False
   * for an area that simply scrolls off while its detail plays out, like the crew.
   */
  fold?: boolean
  /**
   * For an area that does not fold: its detail's card stays whole and in place
   * as it scrolls away, and nothing plays out with the area as a whole. Its
   * rows play out one by one instead, each as it reaches the top of the feed
   * (wrap them in FeedLeaveRow), so what recedes is always what is leaving,
   * never a card left empty in the middle of the screen. The grade calendar
   * uses this.
   */
  leaveUnder?: boolean
  /** The detail is a deck of cards that stacks as it folds (the food log): it folds from the moment its header stops. */
  deck?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { scrollY, viewport, contentHeight, feedTop, topInset, minScroll, registerSection, registerBox, pendingShut, registerRemeasure } =
    useFeed()
  const reduced = useMotionReduced()
  const top = useSharedValue(0)
  const measured = useSharedValue(0)
  const sectionHeight = useSharedValue(0)
  const headerHeight = useSharedValue(0)
  const boxId = useId()
  useEffect(() => registerBox(boxId, top, sectionHeight), [registerBox, boxId, top, sectionHeight])
  // Its place, for an area that follows a picked day only once near the screen (FeedFollowDay).
  const watch = useContext(SectionWatchContext)
  useEffect(() => watch?.({ top, height: sectionHeight, measured }), [watch, top, sectionHeight, measured])

  // Held: by the prop, or by the More toggle in this section's header.
  const [toggleHeld, setToggleHeld] = useState(false)
  const [expand, setExpand] = useState<CardExpand | null>(null)
  const closeRef = useRef<(() => void) | null>(null)
  const moreShut = useSharedValue(0)
  const moreHeight = useSharedValue(0)
  const holdValue = useMemo<SectionHold>(
    () => ({
      label,
      hold: (open, close) => {
        closeRef.current = close
        setToggleHeld(open)
        if (open) moreShut.value = 0
      },
      more: { shut: moreShut, height: moreHeight },
      expandable: setExpand,
    }),
    [label, moreShut, moreHeight],
  )
  const held = heldProp ?? toggleHeld
  const release = useCallback(() => {
    if (onRelease) onRelease()
    else closeRef.current?.()
  }, [onRelease])

  const hasDetail = detail != null && detail !== false
  const folds = fold && hasDetail
  /** Its header stops under the chrome while the area below it is passed. */
  const pins = hasDetail && (fold || held)
  const pinTop = topInset + FEED_PIN_TOP

  /**
   * The section's motion as it is passed, all measured in px of scroll past the
   * moment its header reaches the pin line:
   *
   * - `pin`: how far the header has been carried down to stay on the pin line.
   *   It stops there until the section's bottom edge comes up to meet it, then
   *   leaves with the section. Every area's header stops at the top first.
   * - `lead` (the web's fold): how far the detail has been held still while the
   *   bottom edge rises over it at 1px per px scrolled. A short area folds from
   *   the moment its header stops; a tall one first scrolls its detail up under
   *   the header until its bottom edge has come up the screen (the taller, the
   *   sooner), so it folds while most of what is left is in view. A deck folds
   *   from the start, so its cards can stack in view.
   * - `passed`: for an area that does not fold, how far it has been pushed
   *   past, which plays its detail out (the web's `--p` falling for the crew).
   *   A `leaveUnder` area has none: its rows play out by themselves.
   *
   * The section keeps its size the whole time, so nothing below it moves. A
   * held section (its full view open) never folds: it is being read.
   */
  const motion = useDerivedValue(() => {
    const none = { pin: 0, lead: 0, passed: 0, span: 1 }
    if (!measured.value || !hasDetail) return none
    const height = sectionHeight.value
    const detailHeight = Math.max(0, height - headerHeight.value)
    const room = viewport.value - topInset
    if (detailHeight <= 0 || room <= 0) return none
    const rest = feedTop.value + top.value
    const onScreen = rest - scrollY.value
    // A section that already starts above the pin line counts from where it rests.
    const restOnScreen = rest - minScroll
    const past = pinTop - onScreen - Math.max(0, pinTop - restOnScreen)
    const tallness = Math.min(1, Math.max(0, (height - room * 0.6) / (room * 0.6)))
    const foldLine = topInset + room * (0.55 + 0.3 * tallness)
    if (!pins) {
      // The web's range for an area that scrolls off: its marks play out once
      // its bottom edge has come up to the fold line.
      if (leaveUnder) return none
      const closeStart = Math.min(pinTop, foldLine - height, restOnScreen)
      return { pin: 0, lead: 0, passed: Math.max(0, Math.min(detailHeight, closeStart - onScreen)), span: detailHeight }
    }
    const pin = Math.max(0, Math.min(detailHeight, past))
    if (!folds || held || reduced) return { pin, lead: 0, passed: 0, span: 1 }
    const start = deck ? 0 : Math.min(detailHeight, Math.max(0, pinTop + height - foldLine))
    const span = Math.max(1, detailHeight - start)
    return { pin, lead: Math.max(0, Math.min(span, past - start)), passed: 0, span }
  })
  // `motion` is a fresh object every frame, so everything that reads it would
  // run every frame for every area on the page. These plain numbers only change
  // for the area actually being passed, so the rest of the feed stays idle and
  // the frame stays short enough for the stopped header to hold perfectly still.
  const pin = useDerivedValue(() => motion.value.pin)
  const lead = useDerivedValue(() => motion.value.lead)
  const open = useDerivedValue(() => {
    const { lead: folded, passed, span } = motion.value
    return 1 - Math.min(1, (folded + passed) / span)
  })

  const headerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pin.value }] }))
  // The detail is clipped at the header's bottom edge, so what scrolls up
  // under a stopped header goes out of sight there: the clip moves down with
  // the header, and the detail inside moves back up by the same amount.
  const clipStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pin.value }] }))
  // A glow in the area's colour marks the edge while something is passing under it.
  const glowStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, (pin.value - lead.value) / GLOW_RAMP)),
  }))

  // Scrolled all the way past (or back above) an area whose full view is open:
  // put it away, once. Only after it has been on screen while held, so a ring
  // that opens an area off screen still gets there.
  //
  // Above the screen, the full view shuts at once, and iOS moves the scroll
  // back by the height that went, in the same frame, without stopping a fling:
  // nothing on screen moves (see PendingShut). It waits until the area is
  // wholly above the screen, not just under the header bar: iOS keeps the
  // place by the first view in sight, which must be an area below this one.
  // Below the screen it closes as usual.
  //
  // States: 0 not held, 1 in sight, 2 above the screen, 3 below it, 4 under the header bar.
  const heldSeen = useSharedValue(false)
  const released = useSharedValue(false)
  const keepPlace = KEEP_PLACE_ON_RELEASE
  useAnimatedReaction(
    () => {
      if (!held || !measured.value) return 0
      const start = feedTop.value + top.value - scrollY.value
      const bottom = start + sectionHeight.value
      if (start >= viewport.value) return 3
      if (bottom < -1) return 2
      return bottom > topInset ? 1 : 4
    },
    (state) => {
      if (state === 0) {
        heldSeen.value = false
        released.value = false
        return
      }
      if (state === 1) {
        heldSeen.value = true
        return
      }
      // Once only: until the area closes, its own layout catching up must not put it away again.
      if (state === 4 || !heldSeen.value || released.value) return
      released.value = true
      if (state === 2 && keepPlace && moreHeight.value > 0) {
        pendingShut.value = { id: boxId, top: top.value, at: Date.now() }
        moreShut.value = 1
      }
      runOnJS(release)()
    },
  )

  // Arriving: fully there once the section's top has risen from the bottom
  // edge to a little past the middle of the screen, or the feed can scroll no further.
  const arrival = useDerivedValue(() => {
    if (reduced) return 1
    if (!measured.value) return 0
    if (scrollY.value + viewport.value >= contentHeight.value - 4 && contentHeight.value > 0) return 1
    const into = scrollY.value + viewport.value - (feedTop.value + top.value)
    return interpolate(into, [viewport.value * 0.08, viewport.value * 0.4], [0, 1], "clamp")
  })
  const p = useDerivedValue(() => {
    if (reduced) return 1
    if (!measured.value) return 0
    // Leaving: the detail's marks un-grow as its edge closes over them, or as
    // an area that does not fold is pushed past.
    return arrival.value * open.value
  })

  // For the rows of a leaveUnder area (FeedLeaveRow): the line they recede
  // toward, and how much of it they show. Held, the header stops at the top
  // and the detail is cut at its bottom edge; the rows keep still while the
  // full view is read, and recede only as its end comes up the screen.
  const rowLine = useDerivedValue(() => (held ? pinTop + headerHeight.value : pinTop))
  const rowLetThrough = useDerivedValue(() => {
    if (!held) return 1
    const bottom = feedTop.value + top.value + sectionHeight.value - scrollY.value
    return Math.max(0, Math.min(1, (viewport.value - bottom) / HELD_LEAVE_RAMP))
  })

  const detailStyle = useAnimatedStyle(() => {
    const v = p.value
    const counter = -pin.value + lead.value
    // A leaveUnder detail stays whole and in place: only its own marks play out.
    if (!fold && leaveUnder) return { opacity: 1, transform: [{ translateY: counter }] }
    // An area that scrolls off only fades its detail (the web's crew).
    if (!fold) return { opacity: Math.max(0, Math.min(1, v * 2 - 0.1)), transform: [{ translateY: counter }] }
    // A deck stays in front, whole and sharp, the whole way: it only rises in
    // when it arrives, and as it folds its cards slide into the stack and the
    // closing edge takes them. No scale and no fade, because iOS draws text and
    // pictures into bitmaps, and a scaled one goes soft.
    if (deck) {
      const arriving = arrival.value
      return {
        opacity: Math.max(0, Math.min(1, arriving * 1.5 - 0.2)),
        transform: [{ translateY: counter + (1 - arriving) * 12 }],
      }
    }
    return {
      opacity: Math.max(0, Math.min(1, v * 1.5 - 0.2)),
      transform: [{ translateY: counter + (1 - v) * 12 }, { scale: 0.97 + v * 0.03 }],
    }
  })

  // A pinning section is drawn inside a box widened out to the screen's sides
  // and up into the gap above, so glows and full-bleed rows survive the clip
  // and only the bottom edge cuts.
  const bleed = pins ? FOLD_BLEED_TOP : 0
  // An area above this one growing or closing moves it every frame of that:
  // only what changed is handed to the UI thread (each hand-over has a cost).
  const placed = useRef({ top: Number.NaN, height: Number.NaN })
  const place = (y: number, height: number) => {
    const last = placed.current
    if (y + bleed !== last.top) top.value = y + bleed
    if (height - bleed !== last.height) sectionHeight.value = height - bleed
    if (Number.isNaN(last.top)) measured.value = 1
    placed.current = { top: y + bleed, height: height - bleed }
    registerSection(label, y + bleed)
  }
  const sectionRef = useRef<ViewRef>(null)
  // Rows that play out on their own measure where they sit in the section
  // again whenever its layout changes (coalesced to one pass a frame).
  const relayouts = useRef(new Set<() => void>())
  const relayoutQueued = useRef(false)
  const relayout = useCallback(() => {
    if (relayoutQueued.current || relayouts.current.size === 0) return
    relayoutQueued.current = true
    requestAnimationFrame(() => {
      relayoutQueued.current = false
      relayouts.current.forEach((remeasure) => remeasure())
    })
  }, [])
  const onRelayout = useCallback((remeasure: () => void) => {
    relayouts.current.add(remeasure)
    return () => {
      relayouts.current.delete(remeasure)
    }
  }, [])
  const sectionPlace = useMemo<SectionPlace>(
    () => ({
      sectionRef,
      feedTop,
      top,
      bleed,
      scrollY,
      minScroll,
      line: rowLine,
      letThrough: rowLetThrough,
      arrival,
      shift: lead,
      onRelayout,
    }),
    [feedTop, top, bleed, scrollY, minScroll, rowLine, rowLetThrough, arrival, lead, onRelayout],
  )
  // The same for what sits in the header (a card there lights by its place too).
  const headerPlace = useMemo<SectionPlace>(() => ({ ...sectionPlace, shift: pin }), [sectionPlace, pin])
  // Rows sit where they sit inside the section, so a section that only moved
  // (an area above it growing or closing, every frame of it) has nothing to
  // measure again. Only a change of its own size does.
  const laidHeight = useRef(-1)
  const onLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout
    place(y, height)
    if (Math.abs(height - laidHeight.current) > 0.5) {
      laidHeight.current = height
      relayout()
    }
  }
  const placeRef = useRef(place)
  placeRef.current = place
  useEffect(() => {
    if (Platform.OS !== "web") return
    return registerRemeasure((feed) => {
      sectionRef.current?.measureLayout(feed, (_x, y, _width, height) => placeRef.current(y, height))
    })
  }, [registerRemeasure])

  if (!show) return null
  const glow = accent ?? "#94a3b8"

  return (
    <SectionProgress.Provider value={p}>
      <SectionFold.Provider value={lead}>
        <SectionHoldContext.Provider value={holdValue}>
          <View
            ref={sectionRef}
            // One native view per area, never flattened into its parts: iOS keeps
            // the reader's place by the first of these in sight (see FLAT_FEED).
            collapsable={false}
            accessibilityLabel={label}
            onLayout={onLayout}
            pointerEvents="box-none"
            style={[pins && styles.foldClip, style]}
          >
            <Animated.View
              style={[styles.sectionHeader, headerStyle]}
              onLayout={(event) => {
                headerHeight.value = event.nativeEvent.layout.height
                relayout()
              }}
            >
              {/* A thin glow in the area's colour runs under a stopped header while
                  its area passes beneath. It sits outside the header's box, so it
                  changes no size. */}
              {pins && (
                <Animated.View style={[styles.pinGlowWrap, glowStyle]} pointerEvents="none">
                  <LinearGradient
                    colors={[wash(glow, 0), wash(glow, 70), wash(glow, 0)]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.pinGlow}
                  />
                </Animated.View>
              )}
              <SectionPlaceContext.Provider value={headerPlace}>{children}</SectionPlaceContext.Provider>
            </Animated.View>
            {hasDetail && (
              <Animated.View style={[pins && styles.detailClip, clipStyle]} pointerEvents="box-none">
                <Animated.View style={[styles.detail, pins && styles.detailInClip, detailStyle]} onLayout={relayout}>
                  <SectionPlaceContext.Provider value={sectionPlace}>
                    <CardExpandContext.Provider value={expand}>{detail}</CardExpandContext.Provider>
                  </SectionPlaceContext.Provider>
                </Animated.View>
              </Animated.View>
            )}
          </View>
        </SectionHoldContext.Provider>
      </SectionFold.Provider>
    </SectionProgress.Provider>
  )
}

/**
 * A row of a `leaveUnder` area's detail that plays out on its own as it nears
 * the top of the feed, the way the crew's cards recede as they go: the marks
 * inside it (Pop, SlideLine, Fade and the rest) read this row's progress
 * instead of the area's. It starts a little way below the pin line under the
 * chrome and is still about half there when its middle reaches the line, then
 * plays out the rest under the chrome, so nothing empties in view and rows
 * further down are untouched until they get there. In a held area it waits
 * for the area's end (see SectionPlace.letThrough). Outside such an area it is
 * a plain View and its marks read the area's progress as usual.
 */
export function FeedLeaveRow({ children, style, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  const place = useContext(SectionPlaceContext)
  const parent = useFeedProgress()
  const reduced = useMotionReduced()
  const fallback = useSharedValue(0)
  const { ref, offset, height, remeasure } = useSectionOffset(place)

  // Plain values and shared values only: the worklet below may not capture refs or functions.
  const active = place != null && !reduced
  const feedTop = place?.feedTop ?? fallback
  const top = place?.top ?? fallback
  const scrollY = place?.scrollY ?? fallback
  const arrival = place?.arrival ?? fallback
  const line = place?.line ?? fallback
  const letThrough = place?.letThrough ?? fallback
  const bleed = place?.bleed ?? 0
  const minScroll = place?.minScroll ?? 0
  const p = useDerivedValue(() => {
    if (!active || offset.value < 0) return parent.value
    const middle = feedTop.value + top.value - bleed + offset.value + height.value / 2
    const onScreen = middle - scrollY.value
    // A row that rests near the top already starts from where it rests.
    const start = Math.min(line.value + LEAVE_ROW_WINDOW, middle - minScroll)
    const leave = Math.max(0, Math.min(1, (onScreen - start + LEAVE_ROW_TRAVEL) / LEAVE_ROW_TRAVEL))
    return arrival.value * (1 - letThrough.value * (1 - leave))
  })
  return (
    <SectionProgress.Provider value={p}>
      <View ref={ref} collapsable={false} style={style} accessibilityLabel={accessibilityLabel} onLayout={remeasure}>
        {children}
      </View>
    </SectionProgress.Provider>
  )
}

/**
 * Where a view sits in its section (its top, from the section's top, and its
 * height), measured on layout and again whenever the section's layout moves.
 * `offset` is -1 until measured, or outside a section.
 */
function useSectionOffset(place: SectionPlace | null) {
  const ref = useRef<ViewRef>(null)
  const offset = useSharedValue(-1)
  const height = useSharedValue(0)
  const sectionRef = place?.sectionRef
  const remeasure = useCallback(() => {
    const section = sectionRef?.current
    if (!section) return
    ref.current?.measureLayout(section, (_x, y, _width, h) => {
      offset.value = y
      height.value = h
    })
  }, [sectionRef, offset, height])
  const onRelayout = place?.onRelayout
  useEffect(() => onRelayout?.(remeasure), [onRelayout, remeasure])
  return { ref, offset, height, remeasure }
}

/** How dim a card's light gets toward the bottom of the screen (it is full through the upper middle). */
const LIGHT_LOW = 0.3

/**
 * The light on a card in the feed, the web's own recipe (.hub-grade-hero):
 * the card's colour glows in from its top left corner and, fainter, its bottom
 * right, and a hairline of light runs along its top edge. A card with no
 * colour catches a faint white light at its top left instead.
 *
 * The gradients are drawn by the card's own view (CSS gradients, sized in
 * percent), so they sit exactly on the card at every size, even while it
 * grows. The light is full while the card is in the upper middle of the
 * screen, where it is read, and dims as the card sits lower, so cards light up
 * as they come into focus. Put it first inside a card with a 1pt border.
 */
export function FeedCardLight({
  radius: cornerRadius,
  color,
  glow = 0,
  under = 0,
  reach = [1.2, 0.9],
}: {
  /** The card's corner radius. */
  radius: number
  /** The colour that glows in from the corners; none for a neutral card. */
  color?: string
  /** That glow's strength at the top left corner, and at the bottom right. */
  glow?: number
  under?: number
  /** How far the top left glow reaches, as parts of the card's width and height. */
  reach?: [number, number]
}) {
  const feed = useContext(FeedContext)
  const place = useContext(SectionPlaceContext)
  const reduced = useMotionReduced()
  const fallback = useSharedValue(0)
  const { ref, offset, height, remeasure } = useSectionOffset(place)

  // Plain values and shared values only: the worklet below may not capture refs or functions.
  const active = place != null && feed != null && !reduced
  const feedTop = place?.feedTop ?? fallback
  const top = place?.top ?? fallback
  const scrollY = place?.scrollY ?? fallback
  const shift = place?.shift ?? fallback
  const viewport = feed?.viewport ?? fallback
  const bleed = place?.bleed ?? 0
  const inset = feed?.topInset ?? 0
  const lit = useDerivedValue(() => {
    if (!active || offset.value < 0 || viewport.value <= 0) return 1
    const cardTop = feedTop.value + top.value - bleed + offset.value - scrollY.value + shift.value
    const view = viewport.value
    const seenTop = Math.max(cardTop, inset)
    const seenBottom = Math.min(cardTop + height.value, view)
    // The middle of what is in view; a card off screen counts from the edge it is past.
    const middle = seenBottom > seenTop ? (seenTop + seenBottom) / 2 : cardTop < inset ? inset : view
    const t = Math.max(0, Math.min(1, (middle / view - 0.5) / 0.42))
    return 1 - t * t * (3 - 2 * t)
  })
  const style = useAnimatedStyle(() => ({ opacity: LIGHT_LOW + (1 - LIGHT_LOW) * lit.value }))

  const percent = (part: number) => `${Math.round(part * 100)}%`
  const glows =
    color && (glow > 0 || under > 0)
      ? [
          glow > 0 &&
            `radial-gradient(${percent(reach[0])} ${percent(reach[1])} at 0% 0%, ${alpha(color, glow)} 0%, ${alpha(color, 0)} 58%)`,
          under > 0 && `radial-gradient(90% 120% at 100% 100%, ${alpha(color, under)} 0%, ${alpha(color, 0)} 62%)`,
        ]
          .filter(Boolean)
          .join(", ")
      : `radial-gradient(120% 110% at 0% 0%, ${white(0.045)} 0%, ${white(0)} 60%)`
  return (
    <View ref={ref} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={remeasure}>
      <Animated.View
        style={[
          styles.cardLight,
          // Inside the card's 1pt border, so its corners are the border's inner curve.
          { borderRadius: Math.max(0, cornerRadius - 1), backgroundImage: glows },
          style,
        ]}
      />
    </View>
  )
}

/* ── Headers ────────────────────────────────────────────────────────────── */

/** An area's name: the first and largest thing in its header, in a light tint of its colour. */
export function FeedAreaTitle({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <T v="areaTitle" c={color ? tint(color, 58) : colors.foreground} numberOfLines={1} accessibilityRole="header">
      {children}
    </T>
  )
}

/** An area's icon in its tinted tile, as it leads the area's header. */
export function FeedIconTile({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <View style={[styles.iconTile, { borderColor: wash(color, 28), backgroundColor: wash(color, 10) }]}>
      <Icon size={px(18)} color={color} strokeWidth={2} />
    </View>
  )
}

/**
 * Header for an area with no instrument of its own. The icon tile and the
 * area's name share one line, so the name sits level with its icon, and the
 * area's headline figure (value and unit) follows right beside the name, with
 * the trailing control at the end. Anything more goes in `below`: one line
 * under the name (phone-only; the web stacks name, value and caption).
 */
export function FeedSectionHeader({
  icon,
  title,
  value,
  unit,
  inline,
  below,
  color,
  trailing,
}: {
  icon: LucideIcon
  title: string
  /** The headline figure, beside the name. */
  value?: ReactNode
  unit?: ReactNode
  /** A whole line of its own beside the name, in place of value and unit (the food area's day). */
  inline?: ReactNode
  /** One line under the name, in line with it (the weight area's trend). */
  below?: ReactNode
  /** Accent colour for the icon tile and title. */
  color: string
  trailing?: ReactNode
}) {
  return (
    <View style={styles.headerBlock}>
      <View style={styles.headerRow}>
        <FeedIconTile icon={icon} color={color} />
        <View style={styles.titleLine}>
          <View style={styles.titleName}>
            <FeedAreaTitle color={color}>{title}</FeedAreaTitle>
          </View>
          {inline != null ? <View style={styles.inlineSlot}>{inline}</View> : null}
          {inline == null && value != null && (
            <View style={styles.inlineValue}>
              <T v="lg" w="semibold" tabular style={styles.inlineNumber}>
                {value}
              </T>
              {unit != null && (
                <T v="xs" c={colors.mutedForeground} numberOfLines={1} style={styles.inlineUnit}>
                  {unit}
                </T>
              )}
            </View>
          )}
        </View>
        {trailing}
      </View>
      {below != null && <View style={styles.below}>{below}</View>}
    </View>
  )
}

/** Card that holds an area's grown-out detail, with an optional colour wash in its top-left corner. */
export function FeedDetailCard({
  children,
  accent,
  style,
}: {
  children: ReactNode
  accent?: string
  style?: StyleProp<ViewStyle>
}) {
  const expand = useContext(CardExpandContext)
  const content = (
    <>
      <FeedCardLight radius={radius["2xl"]} color={accent} glow={0.11} under={0.045} />
      {children}
    </>
  )
  if (expand) {
    return (
      <ExpandCard expand={expand} style={[styles.detailCard, style]}>
        {content}
      </ExpandCard>
    )
  }
  return <View style={[styles.detailCard, style]}>{content}</View>
}

/**
 * A detail card that opens its area's full view when tapped, and closes it
 * again: the glyph in its first heading says so, and while the area is open
 * its edge lights in the area's colour. The press waits a beat before it shows,
 * so a finger that lands on the card to scroll never makes it sink. VoiceOver
 * keeps reading the card's own contents; the header's More / Less is the
 * control it announces.
 */
function ExpandCard({ expand, style, children }: { expand: CardExpand; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduced = useMotionReduced()
  const shown = useSharedValue(expand.open ? 1 : 0)
  useEffect(() => {
    shown.value = reduced ? (expand.open ? 1 : 0) : withTiming(expand.open ? 1 : 0, { duration: 200 })
  }, [expand.open, reduced, shown])
  const [claims, setClaims] = useState<string[]>([])
  const claim = useCallback((id: string) => {
    setClaims((list) => [...list, id])
    return () => setClaims((list) => list.filter((entry) => entry !== id))
  }, [])
  const glyph = useMemo<CardGlyph>(
    () => ({ first: claims[0] ?? null, claim, shown, color: expand.color }),
    [claims, claim, shown, expand.color],
  )
  const edge = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Press
      onPress={expand.toggle}
      accessible={false}
      // Not a button to assistive tech (and not a <button> on the web, which may not hold the card's own buttons).
      accessibilityRole="none"
      feedback="light"
      pressedScale={0.99}
      unstable_pressDelay={90}
      style={style}
    >
      <CardGlyphContext.Provider value={glyph}>{children}</CardGlyphContext.Provider>
      <Animated.View pointerEvents="none" style={[styles.openEdge, { borderColor: wash(expand.color, 55) }, edge]} />
    </Press>
  )
}

/* ── More / Less ────────────────────────────────────────────────────────── */

/** What an area's More / Less toggle and its full view share. */
export interface FeedMoreState {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function useFeedMore(): FeedMoreState {
  const [open, setOpen] = useState(false)
  return { open, onOpenChange: setOpen }
}

/**
 * One row of a list whose first rows are always there and the rest come with
 * the area's full view (the crew's cards): `shown` for a row that is always
 * there. Every row is one of these, so a row that moves from one kind to the
 * other (a member changing rank) keeps its place in the tree and is not built
 * again; only the folding rows count toward the full view's height.
 */
export function FeedMoreRow({ open, shown, children }: { open: boolean; shown: boolean; children: ReactNode }) {
  const section = useContext(SectionHoldContext)
  return (
    <FitCollapse open={shown || open} hold={shown ? null : section?.more}>
      {children}
    </FitCollapse>
  )
}

/**
 * The Collapse that holds an area's full view: its section can shut it at once
 * when it puts the area away out of sight (see FeedSection). FeedMore uses it;
 * use it directly only for a full view with a look of its own (the crew).
 */
export function FeedMoreCollapse({ open, children, lazy }: { open: boolean; children: ReactNode; lazy?: boolean }) {
  const section = useContext(SectionHoldContext)
  return (
    <Collapse open={open} lazy={lazy} hold={section?.more}>
      {children}
    </Collapse>
  )
}

/**
 * An area's full view, grown in place below its detail. Mounts on first open
 * and stays mounted, so closing and reopening never respawns anything.
 */
export function FeedMore({ open, children, accent }: Pick<FeedMoreState, "open"> & { children: ReactNode; accent?: string }) {
  return (
    <FeedMoreCollapse open={open} lazy>
      <View style={styles.more}>
        {/* Hairline in the area's colour: the detail ends, its full view begins. */}
        <LinearGradient
          colors={[wash(accent ?? "#94a3b8", 0), wash(accent ?? "#94a3b8", 45), wash(accent ?? "#94a3b8", 0)]}
          locations={[0, 0.3, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.moreRule}
        />
        {/* Cards in the full view are there to be read: a tap on one does not close it. */}
        <CardExpandContext.Provider value={null}>{children}</CardExpandContext.Provider>
      </View>
    </FeedMoreCollapse>
  )
}

/**
 * The More / Less control in an area's header, drawn in the area's colour.
 * `tile` sits beside a rounded-square glyph, `pill` beside a round button.
 * Opening grows the full view in place and leaves the feed where it is: the
 * reader scrolls into it themselves (the user asked for this; never move
 * their place on an expand). Rings and other shortcuts still glide.
 */
export function FeedMoreToggle({
  open,
  onOpenChange,
  color,
  title,
  label = "More",
  icon: Icon,
  shape = "tile",
}: FeedMoreState & {
  color: string
  /** Area name, for the accessible label and for gliding to it. */
  title: string
  label?: string
  /** Leading icon while closed (e.g. Play for "Start"). */
  icon?: LucideIcon
  shape?: "tile" | "pill"
}) {
  const { registerOpener } = useFeed()
  // Tell the section its full view is open, and how to close it.
  const section = useContext(SectionHoldContext)
  const close = useCallback(() => onOpenChange(false), [onOpenChange])
  useEffect(() => {
    section?.hold(open, close)
  }, [section, open, close])
  // Opening grows the full view where it is; the feed keeps its place.
  const toggle = useCallback(() => onOpenChange(!open), [open, onOpenChange])
  // Its area's detail card opens and closes the full view too.
  useEffect(() => {
    section?.expandable({ open, toggle, color })
  }, [section, open, toggle, color])
  useEffect(() => () => section?.expandable(null), [section])
  // A ring that leads here can open the full view too (`focusSection(title, { open: true })`).
  useEffect(() => registerOpener(title, () => onOpenChange(true)), [registerOpener, title, onOpenChange])
  const text = open ? tint(color, 35) : tint(color, 68)
  const turn = useTimedValue(open ? 1 : 0, { duration: 300 })
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return (
    <Press
      onPress={toggle}
      accessibilityLabel={open ? `Show less ${title.toLowerCase()}` : `${label === "More" ? "See more" : label} ${title.toLowerCase()}`}
      accessibilityState={{ expanded: open }}
      hitSlop={6}
      style={[
        styles.toggle,
        shape === "pill" ? styles.togglePill : styles.toggleTile,
        {
          backgroundColor: wash(color, open ? 22 : 9),
          borderColor: wash(color, open ? 48 : 26),
        },
      ]}
    >
      {Icon && !open && <Icon size={sp(3.5)} color={text} strokeWidth={2.2} />}
      <T size={px(12)} w="semibold" c={text}>
        {open ? "Less" : label}
      </T>
      <Animated.View style={chevron}>
        <ChevronDown size={sp(3.5)} color={text} strokeWidth={2.2} />
      </Animated.View>
    </Press>
  )
}

/** An action at the foot of a detail card (log, start): it opens a sheet or another screen. */
export function FeedOpenButton({
  children,
  onPress,
  color = colors.primary,
  icon: Icon,
}: {
  children: ReactNode
  onPress: () => void
  color?: string
  /** Leading icon for an action (log, add); without one the button ends in a chevron. */
  icon?: LucideIcon
}) {
  const text = tint(color, 62)
  return (
    <Press
      onPress={onPress}
      feedback="light"
      style={[styles.openButton, { backgroundColor: wash(color, 13), borderColor: wash(color, 26) }]}
    >
      {Icon && <Icon size={sp(4)} color={text} strokeWidth={2} />}
      <T size={px(13)} w="semibold" c={text}>
        {children}
      </T>
      {!Icon && <ChevronRight size={sp(4)} color={text} strokeWidth={2} />}
    </Press>
  )
}

const styles = StyleSheet.create({
  feed: { gap: FEED_GAP, paddingBottom: FEED_END },
  flatFeed: { gap: FEED_GAP },
  flatLead: { marginBottom: -FEED_GAP },
  flatEnd: { height: FEED_END, marginTop: -FEED_GAP },
  detail: { paddingTop: sp(4), transformOrigin: "top" },
  sectionHeader: { zIndex: 20 },
  foldClip: {
    overflow: "hidden",
    marginHorizontal: -FOLD_BLEED_X,
    paddingHorizontal: FOLD_BLEED_X,
    marginTop: -FOLD_BLEED_TOP,
    paddingTop: FOLD_BLEED_TOP,
  },
  // The detail's clip reaches out across the screen's side gutters like the section's.
  detailClip: { overflow: "hidden", marginHorizontal: -FOLD_BLEED_X },
  detailInClip: { paddingHorizontal: FOLD_BLEED_X },
  pinGlowWrap: { position: "absolute", left: 0, right: 0, bottom: -1, height: 1 },
  pinGlow: { position: "absolute", left: "8%", right: "8%", top: 0, height: 1 },
  headerBlock: { paddingHorizontal: sp(1), paddingVertical: sp(1) },
  headerRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  titleLine: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(2.5) },
  titleName: { flexShrink: 0 },
  inlineValue: { flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  inlineNumber: { lineHeight: rem(1.5), letterSpacing: rem(1.125) * -0.025 },
  inlineUnit: { flexShrink: 1 },
  // Takes the rest of the line and wraps inside it, level with the name's baseline.
  inlineSlot: { flex: 1, minWidth: 0 },
  // Under the name: past the icon tile and the gap beside it.
  below: { marginLeft: sp(10) + sp(3), marginTop: sp(1) },
  iconTile: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.xl,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  detailCard: {
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    padding: sp(3.5),
  },
  // The light along the card's top edge: the web's `inset 0 1px 0` highlight.
  cardLight: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, boxShadow: `inset 0 1px 0 ${white(0.08)}` },
  // Laid over the card's own border (the card clips it to its outline).
  openEdge: { position: "absolute", top: -1, left: -1, right: -1, bottom: -1, borderRadius: radius["2xl"], borderWidth: 1 },
  glyph: { width: sp(3.5), height: sp(3.5) },
  glyphIcon: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  more: { paddingTop: sp(3), paddingBottom: sp(1) },
  moreRule: { height: 1, marginBottom: sp(3) },
  toggle: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1), borderWidth: 1, paddingLeft: sp(2.5), paddingRight: sp(2) },
  toggleTile: { height: sp(9), borderRadius: radius.xl },
  togglePill: { height: sp(8), borderRadius: 9999 },
  openButton: {
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    paddingHorizontal: sp(3),
  },
})
