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
import { ChevronDown, ChevronRight } from "lucide-react-native"
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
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
  type SharedValue,
} from "react-native-reanimated"
import { LinearGradient } from "expo-linear-gradient"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { alpha, colors, mutedFg, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

/* ── Scroll context ─────────────────────────────────────────────────────── */

type FeedContextValue = {
  scrollY: SharedValue<number>
  viewport: SharedValue<number>
  contentHeight: SharedValue<number>
  /** Where the stack of sections starts inside the scroll content. */
  feedTop: SharedValue<number>
  /**
   * Glide the section with this label to the top of the feed (the web app's
   * `focusFeedSection`); with `open`, open its full view first (the web's `goToArea`).
   */
  focusSection: (label: string, options?: { open?: boolean }) => void
  registerSection: (label: string, top: number) => void
  /** How an area's More toggle lets a ring open its full view. Returns the unregister. */
  registerOpener: (label: string, open: () => void) => () => void
}

const FeedContext = createContext<FeedContextValue | null>(null)

function useFeed(): FeedContextValue {
  const value = useContext(FeedContext)
  if (!value) throw new Error("Feed components must be inside FeedScroll")
  return value
}

/** Glide to an area by its label, e.g. from a ring: `const focus = useFocusSection(); focus("Sleep", { open: true })`. */
export function useFocusSection() {
  return useFeed().focusSection
}

/** The scrolling feed. Its direct children should be FeedSections (or anything else that stacks). */
export function FeedScroll({
  children,
  header,
  contentStyle,
  refreshControl,
}: {
  children: ReactNode
  /** Rendered above the sections, inside the scroll content. */
  header?: ReactNode
  contentStyle?: StyleProp<ViewStyle>
  refreshControl?: React.ReactElement
}) {
  const ref = useAnimatedRef<Animated.ScrollView>()
  const scrollY = useSharedValue(0)
  const viewport = useSharedValue(800)
  const contentHeight = useSharedValue(0)
  const tops = useRef(new Map<string, number>())
  const openers = useRef(new Map<string, () => void>())
  const feedTop = useSharedValue(0)

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y
  })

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
      // Opening first, so the area is already growing when the glide is aimed.
      if (options?.open) openers.current.get(label)?.()
      const top = tops.current.get(label)
      if (top == null) return
      const y = Math.max(0, feedTop.value + top - sp(2))
      runOnUI(() => {
        "worklet"
        scrollTo(ref, 0, y, true)
      })()
    },
    [ref],
  )

  const value = useMemo(
    () => ({ scrollY, viewport, contentHeight, feedTop, focusSection, registerSection, registerOpener }),
    [scrollY, viewport, contentHeight, feedTop, focusSection, registerSection, registerOpener],
  )

  return (
    <FeedContext.Provider value={value}>
      <Animated.ScrollView
        ref={ref}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        onLayout={(event) => {
          viewport.value = event.nativeEvent.layout.height
        }}
        onContentSizeChange={(_, height) => {
          contentHeight.value = height
        }}
        contentContainerStyle={contentStyle}
      >
        {header}
        <View
          style={styles.feed}
          onLayout={(event) => {
            feedTop.value = event.nativeEvent.layout.y
          }}
        >
          {children}
        </View>
      </Animated.ScrollView>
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
 * How far a passed area has folded so far, in px (0 until it is passed): the
 * height its rising bottom edge has closed over. A detail that wants to fold
 * its own way, like the food log stacking into a deck, rides this.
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
type SectionHold = { hold: (open: boolean, close: () => void) => void }
const SectionHoldContext = createContext<SectionHold | null>(null)

/** Where a held header rides, measured from the top of the feed (the web's FEED_PIN_TOP). */
const FEED_PIN_TOP = sp(2)
/** How far past its own box a folding section still shows: out to the screen's sides, and up into the gap above. */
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
  /** The area's colour, for the glow under a held header. */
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
   * for an area that should simply scroll off, like the crew.
   */
  fold?: boolean
  /** The detail is a deck of cards that stacks as it folds (the food log): it stays visible longer. */
  deck?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { scrollY, viewport, contentHeight, feedTop, registerSection } = useFeed()
  const reduced = useMotionReduced()
  const top = useSharedValue(0)
  const measured = useSharedValue(0)
  const sectionHeight = useSharedValue(0)
  const headerHeight = useSharedValue(0)

  // Held: by the prop, or by the More toggle in this section's header.
  const [toggleHeld, setToggleHeld] = useState(false)
  const closeRef = useRef<(() => void) | null>(null)
  const holdValue = useMemo<SectionHold>(
    () => ({
      hold: (open, close) => {
        closeRef.current = close
        setToggleHeld(open)
      },
    }),
    [],
  )
  const held = heldProp ?? toggleHeld
  const release = useCallback(() => {
    if (onRelease) onRelease()
    else closeRef.current?.()
  }, [onRelease])

  const hasDetail = detail != null && detail !== false
  const folds = fold && hasDetail

  /** How far the header has been carried down to stay at the pin line. */
  const carried = useDerivedValue(() => {
    if (!held || !measured.value) return 0
    const room = Math.max(0, sectionHeight.value - headerHeight.value)
    return Math.max(0, Math.min(room, scrollY.value + FEED_PIN_TOP - (feedTop.value + top.value)))
  })
  const headerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: carried.value }] }))
  const stuck = useDerivedValue(() => withTiming(carried.value > 0.5 ? 1 : 0, { duration: 260 }))
  const backdropStyle = useAnimatedStyle(() => ({ opacity: stuck.value }))

  /**
   * The fold (the web's `lead`): how far a passed section has closed, in px.
   * Header and detail hold still as one block while the section's bottom edge
   * rises under them at 1px per px scrolled, until only the header is left and
   * it leaves with the section. The section keeps its size the whole time, so
   * nothing below it moves. A held section (its full view open) never folds:
   * it is being read.
   */
  const lead = useDerivedValue(() => {
    if (!folds || held || reduced || !measured.value) return 0
    const height = sectionHeight.value
    const detailHeight = height - headerHeight.value
    const screen = viewport.value
    if (detailHeight <= 0 || screen <= 0) return 0
    // The same line as the web's feedSectionRange: a short section folds once its
    // header reaches the pin line; a tall one once its bottom edge has come up
    // the screen, the taller the sooner, so it folds while most of it is in view.
    const tallness = Math.min(1, Math.max(0, (height - screen * 0.6) / (screen * 0.6)))
    const foldLine = screen * (0.55 + 0.3 * tallness)
    const rest = feedTop.value + top.value
    const closeStart = Math.min(FEED_PIN_TOP, foldLine - height, rest)
    const onScreen = rest - scrollY.value
    return Math.max(0, Math.min(detailHeight, closeStart - onScreen))
  })
  const blockStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lead.value }] }))

  // Scrolled all the way past (or back above) an area whose full view is open:
  // put it away. Only once it has been on screen while held, so a ring that
  // opens an area off screen still gets there.
  const heldSeen = useSharedValue(false)
  useAnimatedReaction(
    () => {
      if (!held || !measured.value) return 0
      const start = feedTop.value + top.value - scrollY.value
      return start < viewport.value && start + sectionHeight.value > 0 ? 1 : 2
    },
    (state) => {
      if (state === 0) heldSeen.value = false
      else if (state === 1) heldSeen.value = true
      else if (heldSeen.value) {
        heldSeen.value = false
        runOnJS(release)()
      }
    },
  )

  const p = useDerivedValue(() => {
    if (reduced) return 1
    if (!measured.value) return 0
    // Arriving: fully there once the section's top has risen from the bottom
    // edge to a little past the middle of the screen, or the feed can scroll no further.
    let arrived = 1
    if (!(scrollY.value + viewport.value >= contentHeight.value - 4 && contentHeight.value > 0)) {
      const into = scrollY.value + viewport.value - (feedTop.value + top.value)
      arrived = interpolate(into, [viewport.value * 0.08, viewport.value * 0.4], [0, 1], "clamp")
    }
    // Folding: the detail's marks un-grow as its edge closes over them.
    const detailHeight = sectionHeight.value - headerHeight.value
    const open = detailHeight > 0 ? 1 - lead.value / detailHeight : 1
    return arrived * open
  })

  const detailStyle = useAnimatedStyle(() => ({
    // A deck fades late: it should still be there to look at while it stacks.
    opacity: Math.max(0, Math.min(1, deck ? p.value * 3.2 - 0.12 : p.value * 1.5 - 0.2)),
    transform: [{ translateY: (1 - p.value) * 12 }, { scale: 0.97 + p.value * 0.03 }],
  }))

  if (!show) return null

  // A folding section is drawn inside a box widened out to the screen's sides
  // and up into the gap above, so glows and full-bleed rows survive the clip
  // and only the bottom edge cuts.
  const bleed = folds ? FOLD_BLEED_TOP : 0
  const onLayout = (event: LayoutChangeEvent) => {
    const y = event.nativeEvent.layout.y + bleed
    top.value = y
    sectionHeight.value = event.nativeEvent.layout.height - bleed
    measured.value = 1
    registerSection(label, y)
  }

  return (
    <SectionProgress.Provider value={p}>
      <SectionFold.Provider value={lead}>
        <SectionHoldContext.Provider value={holdValue}>
          <View
            accessibilityLabel={label}
            onLayout={onLayout}
            pointerEvents="box-none"
            style={[folds && styles.foldClip, style]}
          >
            <Animated.View style={blockStyle} pointerEvents="box-none">
              <Animated.View
                style={[styles.sectionHeader, headerStyle]}
                onLayout={(event) => {
                  headerHeight.value = event.nativeEvent.layout.height
                }}
              >
                {/* What scrolls under a held header fades out into the page, and a thin
                    glow in the area's colour runs beneath it. Both sit outside the
                    header's box, so holding changes no size. */}
                {held && (
                  <Animated.View style={[styles.heldBackdrop, backdropStyle]} pointerEvents="none">
                    <View style={styles.heldSolid} />
                    <LinearGradient colors={[colors.background, alpha(colors.background, 0)]} style={styles.heldFade} />
                    <LinearGradient
                      colors={[wash(accent ?? "#94a3b8", 0), wash(accent ?? "#94a3b8", 80), wash(accent ?? "#94a3b8", 0)]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.heldGlow}
                    />
                  </Animated.View>
                )}
                {children}
              </Animated.View>
              {hasDetail && <Animated.View style={[styles.detail, detailStyle]}>{detail}</Animated.View>}
            </Animated.View>
          </View>
        </SectionHoldContext.Provider>
      </SectionFold.Provider>
    </SectionProgress.Provider>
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

/** Title row for an area with no instrument of its own: icon tile, name, value line, caption, trailing control. */
export function FeedSectionHeader({
  icon: Icon,
  title,
  value,
  unit,
  caption,
  color,
  trailing,
}: {
  icon: LucideIcon
  title: string
  value?: ReactNode
  unit?: ReactNode
  caption?: ReactNode
  /** Accent colour for the icon tile and title. */
  color: string
  trailing?: ReactNode
}) {
  return (
    <View style={styles.headerRow}>
      <View style={[styles.iconTile, { borderColor: wash(color, 28), backgroundColor: wash(color, 10) }]}>
        <Icon size={px(18)} color={color} strokeWidth={2} />
      </View>
      <View style={styles.headerText}>
        <FeedAreaTitle color={color}>{title}</FeedAreaTitle>
        <View style={styles.valueLine}>
          {value != null && (
            <T v="lg" w="semibold" tabular style={{ lineHeight: rem(1.25), letterSpacing: rem(1.125) * -0.025 }}>
              {value}
            </T>
          )}
          {unit != null && (
            <T v="xs" c={colors.mutedForeground}>
              {unit}
            </T>
          )}
        </View>
        {caption != null && (
          <T size={px(11)} c={mutedFg(0.75)} numberOfLines={1} style={{ marginTop: sp(1) }}>
            {caption}
          </T>
        )}
      </View>
      {trailing}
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
  // SVG ids are global on the web build, so each card needs its own.
  const washId = "wash" + useId().replace(/[^a-zA-Z0-9]/g, "")
  return (
    <View style={[styles.detailCard, style]}>
      {accent && (
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id={washId} cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="scale(1.2 0.9)">
              <Stop offset="0" stopColor={accent} stopOpacity={0.11} />
              <Stop offset="0.62" stopColor={accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${washId})`} />
        </Svg>
      )}
      {children}
    </View>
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
 * An area's full view, grown in place below its detail. Mounts on first open
 * and stays mounted, so closing and reopening never respawns anything.
 */
export function FeedMore({ open, children, accent }: Pick<FeedMoreState, "open"> & { children: ReactNode; accent?: string }) {
  return (
    <Collapse open={open} lazy>
      <View style={styles.more}>
        {/* Hairline in the area's colour: the detail ends, its full view begins. */}
        <LinearGradient
          colors={[wash(accent ?? "#94a3b8", 0), wash(accent ?? "#94a3b8", 45), wash(accent ?? "#94a3b8", 0)]}
          locations={[0, 0.3, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.moreRule}
        />
        {children}
      </View>
    </Collapse>
  )
}

/**
 * The More / Less control in an area's header, drawn in the area's colour.
 * `tile` sits beside a rounded-square glyph, `pill` beside a round button.
 * Opening glides the area to the top of the feed.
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
  const { focusSection, registerOpener } = useFeed()
  // Tell the section its full view is open, and how to close it.
  const section = useContext(SectionHoldContext)
  const close = useCallback(() => onOpenChange(false), [onOpenChange])
  useEffect(() => {
    section?.hold(open, close)
  }, [section, open, close])
  // A ring that leads here can open the full view too (`focusSection(title, { open: true })`).
  useEffect(() => registerOpener(title, () => onOpenChange(true)), [registerOpener, title, onOpenChange])
  const text = open ? tint(color, 35) : tint(color, 68)
  const turn = useDerivedValue(() => withTiming(open ? 1 : 0, { duration: 300 }), [open])
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return (
    <Press
      onPress={() => {
        const next = !open
        onOpenChange(next)
        if (next) setTimeout(() => focusSection(title), 60)
      }}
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
  feed: { gap: rem(2.25), paddingBottom: sp(6) },
  detail: { paddingTop: sp(4), transformOrigin: "top" },
  sectionHeader: { zIndex: 20 },
  foldClip: {
    overflow: "hidden",
    marginHorizontal: -FOLD_BLEED_X,
    paddingHorizontal: FOLD_BLEED_X,
    marginTop: -FOLD_BLEED_TOP,
    paddingTop: FOLD_BLEED_TOP,
  },
  // Up past the top of the feed and out across the screen's side gutters.
  heldBackdrop: { position: "absolute", top: -sp(8), left: -sp(5.5), right: -sp(5.5), bottom: -sp(5) },
  heldSolid: { flex: 1, backgroundColor: colors.background },
  heldFade: { height: sp(5) },
  heldGlow: { position: "absolute", left: "12%", right: "12%", bottom: sp(3.5), height: 1 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  iconTile: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.xl,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: { flex: 1, minWidth: 0 },
  valueLine: { flexDirection: "row", alignItems: "baseline", gap: sp(1.5), marginTop: sp(1) },
  detailCard: {
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    padding: sp(3.5),
  },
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
