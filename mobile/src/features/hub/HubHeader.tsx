/**
 * The hub's header: the THEGRID wordmark, the Habits shortcut and the profile
 * avatar (the header block of WeeklyHero.tsx). It floats over the feed, which
 * scrolls up under it: clear while the feed is at the top; as the feed moves
 * under it, a thin, translucent blur comes in gradually over the first stretch
 * of scroll (eased, so it never snaps on), full behind the status bar and
 * feathering out over a long soft edge below the bar, so there is no line and
 * no dark band (the iOS scroll-edge look). Tapping the wordmark glides back
 * to the top.
 *
 * The avatar brings the profile in, in place of the feed (HubScreen), and the
 * header stays as it is through it. The avatar flies off into the profile's
 * card (AvatarFlight) and its circle becomes the settings gear; the wordmark
 * becomes the way back, "‹ HUB" in the same lettering, its underline drawing
 * in to fit. Both change back as the profile goes.
 *
 * The gear brings Settings in, in place of the profile, the same way: the cog
 * flies off into Settings' card, leaving its circle empty, and the wordmark
 * becomes "‹ PROFILE", the way back to the profile. Habits brings Habits in,
 * in place of the feed: its glyph flies off into Habits' card and the Habits
 * button steps back (it steps back for Settings too), the wordmark "‹ HUB".
 *
 * The bell, left of the avatar and the same size, drops the inbox's tray down
 * over the page (InboxTray) and takes it up again. It counts what's waiting
 * while the hub guides the week, and only shows a dot when you plan it
 * yourself. It steps back with the Habits button.
 */
import { LinearGradient as Fade } from "expo-linear-gradient"
import { Bell, ListChecks, RotateCcw, Settings } from "lucide-react-native"
import { useId } from "react"
import { Platform, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg"

import { Avatar } from "~/components/Avatar"
import type { Spot } from "~/features/hub/Flight"
import type { HubView } from "~/features/hub/hubView"
import { useInbox } from "~/features/inbox/data"
import { inboxTray, useInboxTrayOpen } from "~/features/inbox/tray"
import { HANDOFF } from "~/features/profile/cascade"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate, usePickedDate } from "~/state/ActiveDate"
import { alpha, colors, px, radius, rem, sp, UI_SCALE, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { enter, exit, layout } from "~/ui/motion"
import { ProgressiveBlur } from "~/ui/ProgressiveBlur"
import { Press } from "~/ui/Press"
import { T, kellySlab } from "~/ui/Text"

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
const AMBER = "#fcd34d"
/** Scroll over which the blur comes in. Worklets can only read numbers here, not call sp(). */
const FROST = sp(30)
/** How strong the blur gets: well short of full, so the feed still shows through as glass. */
const BLUR_MAX = 48
/** The blur runs on past the bar by this much, fading out, and is full down to this far above the bar's bottom. */
const FEATHER_BELOW = sp(7)
const FEATHER_ABOVE = sp(6)
/** How far the old word drifts left as it goes and the new one comes in from. Numbers, for the worklets. */
const WORD_DRIFT = sp(2.5)
/** Below this on a view's timeline its mark is home in the header (the flight hands over here, see cascade). */
const HOME = HANDOFF.low
/** "PROFILE" in Kelly Slab, in ems (as "HUB" is 1.95), for the underline under "‹ PROFILE". */
const PROFILE_EM = 3.8

/** Height of the header's row, below the status bar. */
export const HUB_BAR = sp(14)
/** The row's side padding, and the avatar's size: together they place the avatar (hubAvatarSpot). */
const ROW_PAD = sp(5.5) + sp(0.5)
const AVATAR = sp(10)
/** The bell's circle: the avatar's size, just left of it. */
const BELL = AVATAR
/** Between the actions on the right of the row. */
const ACTIONS_GAP = sp(1.5)
/** The gear's and the Habits glyph's sizes, and the Habits button's side padding (it places the glyph). */
const GEAR_ICON = sp(4.5)
const HABITS_ICON = sp(4)
const HABITS_PAD = sp(2.5)

/**
 * Where the header's avatar sits on screen (left, top, size), for the flight into the profile's card, and
 * the gear's (the same circle) into Settings'. `top` is the status bar's height. Kept in step with the
 * row's styles below.
 */
export function hubAvatarSpot(screenWidth: number, top: number): Spot {
  return { x: screenWidth - ROW_PAD - AVATAR, y: top + (HUB_BAR - AVATAR) / 2, size: AVATAR }
}

/** Where the bell's circle sits on screen: the inbox's tray drops from under it. */
export function hubBellSpot(screenWidth: number, top: number): Spot {
  return { x: screenWidth - ROW_PAD - AVATAR - ACTIONS_GAP - BELL, y: top + (HUB_BAR - BELL) / 2, size: BELL }
}

/**
 * Where the Habits button's glyph sits on screen, for the flight into Habits' card. The button sits just
 * left of the bell; `buttonWidth` is its measured width (its label sets it).
 */
export function hubHabitsSpot(screenWidth: number, top: number, buttonWidth: number): Spot {
  const right = screenWidth - ROW_PAD - AVATAR - ACTIONS_GAP - BELL - ACTIONS_GAP
  return { x: right - buttonWidth + 1 + HABITS_PAD, y: top + (HUB_BAR - HABITS_ICON) / 2, size: HABITS_ICON }
}

/**
 * The gear as the header's circle draws it, scaled by `scale` (the flight draws it at the card's size and
 * shrinks it back to the circle's): a dark round button with a hairline edge.
 */
export function GearLook({ scale = 1 }: { scale?: number }) {
  return (
    <View style={[styles.gear, { borderWidth: scale }]}>
      <Settings size={GEAR_ICON * scale} color={colors.foreground} strokeWidth={2} />
    </View>
  )
}

/** The Habits button's glyph, scaled by `scale` (for its flight). */
export function HabitsGlyph({ scale = 1 }: { scale?: number }) {
  return <ListChecks size={HABITS_ICON * scale} color={AMBER} strokeWidth={2} />
}

/** The Habits glyph's size: the flight starts from it. */
export const HUB_HABITS_GLYPH = HABITS_ICON

/** The wordmark's size: the web steps it down on narrower screens (18px from 430 of its own pixels, 16px below). */
function useWordSize() {
  const { width } = useWindowDimensions()
  return width / UI_SCALE >= 430 ? rem(1.125) : rem(1)
}

/**
 * THEGRID in Kelly Slab with the glass gradient and the accent underline, or, while the profile or Habits
 * shows, "‹ HUB" in the same lettering, and while Settings shows, "‹ PROFILE". `away` runs from 0
 * (THEGRID) to 1 (HUB), `settings` on from there to 1 (PROFILE): the word fades over and the underline
 * draws in, or out, to the new word's width.
 */
function Wordmark({ away, settings }: { away: SharedValue<number>; settings: SharedValue<number> }) {
  const size = useWordSize()
  const id = useId()
  const wordWidth = size * 4.75
  const height = size * 1.45
  const baseline = size * 0.98
  const lineFull = wordWidth - size * 0.3
  // "‹ HUB": a drawn chevron, then the word.
  const chevron = size * 0.5
  const hubAt = chevron + size * 0.32
  const lineShort = hubAt + size * 1.95
  const lineLong = hubAt + size * PROFILE_EM
  const shrink = lineShort / lineFull
  const grow = lineLong / lineFull

  const oldWord = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, away.value / 0.45))
    return { opacity: 1 - x, transform: [{ translateX: -WORD_DRIFT * x }] }
  })
  // The chevron and "HUB" come in together; "HUB" then gives way to "PROFILE" behind the same chevron.
  const newWord = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (away.value - 0.3) / 0.5))
    const q = 1 - (1 - x) * (1 - x) * (1 - x)
    return { opacity: q, transform: [{ translateX: WORD_DRIFT * (1 - q) }] }
  })
  const hubWord = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, settings.value / 0.45))
    return { opacity: 1 - x, transform: [{ translateX: -WORD_DRIFT * x }] }
  })
  const profileWord = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (settings.value - 0.3) / 0.5))
    const q = 1 - (1 - x) * (1 - x) * (1 - x)
    return { opacity: q, transform: [{ translateX: WORD_DRIFT * (1 - q) }] }
  })
  const underline = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (away.value - 0.1) / 0.6))
    const q = x * x * (3 - 2 * x)
    const y = Math.min(1, Math.max(0, (settings.value - 0.1) / 0.6))
    const r = y * y * (3 - 2 * y)
    return { transform: [{ scaleX: 1 + (shrink - 1) * q + (grow - shrink) * r }] }
  })
  const word = (label: string) => (
    <SvgText x={hubAt} y={baseline} fontFamily={kellySlab} fontSize={size} fontWeight="600" letterSpacing={size * -0.03} fill={fill}>
      {label}
    </SvgText>
  )

  const fill = `url(#${id})`
  const gradient = (
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="0.5" y2="1">
        <Stop offset="0" stopColor="#f1f3f6" stopOpacity={0.96} />
        <Stop offset="0.38" stopColor="#d2d53a" />
        <Stop offset="1" stopColor="#a6adb8" stopOpacity={0.92} />
      </LinearGradient>
    </Defs>
  )
  return (
    <View style={{ width: wordWidth, height }}>
      <Animated.View style={[absoluteFill, oldWord]}>
        <Svg width={wordWidth} height={height}>
          {gradient}
          <SvgText x={0} y={baseline} fontFamily={kellySlab} fontSize={size} fontWeight="600" letterSpacing={size * -0.03} fill={fill}>
            THEGRID
          </SvgText>
        </Svg>
      </Animated.View>
      <Animated.View style={[absoluteFill, newWord]}>
        <Svg width={wordWidth} height={height}>
          {gradient}
          <Path
            d={`M ${chevron * 0.85} ${baseline - size * 0.74} L ${chevron * 0.2} ${baseline - size * 0.37} L ${chevron * 0.85} ${baseline}`}
            stroke={fill}
            strokeWidth={size * 0.14}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
        <Animated.View style={[absoluteFill, hubWord]}>
          <Svg width={wordWidth} height={height}>
            {gradient}
            {word("HUB")}
          </Svg>
        </Animated.View>
        <Animated.View style={[absoluteFill, profileWord]}>
          <Svg width={wordWidth} height={height}>
            {gradient}
            {word("PROFILE")}
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.underline, { top: size * 1.2, width: lineFull }, underline]} />
    </View>
  )
}

export function HubHeader({
  height,
  scrolled,
  profile,
  settings,
  habits,
  view,
  onWordmark,
  onProfile,
  onSettings,
  onHabits,
  onHabitsWidth,
}: {
  /** Status bar plus HUB_BAR. */
  height: number
  /** How far what is under the header has scrolled (0 at its top): the feed's, or the view's while one shows. */
  scrolled: SharedValue<number>
  /** The profile's timeline: 0 with the feed showing, 1 with the profile showing, in between while one gives way to the other. */
  profile: SharedValue<number>
  /** Settings' timeline: 0 with the profile showing, 1 with Settings showing. */
  settings: SharedValue<number>
  /** Habits' timeline: 0 with the feed showing, 1 with Habits showing. */
  habits: SharedValue<number>
  /** What the hub is showing (or bringing in). */
  view: HubView
  /** The wordmark: back to the top of the feed, or, as "‹ HUB" or "‹ PROFILE", one step back. */
  onWordmark: () => void
  /** The avatar: brings the profile in. */
  onProfile: () => void
  /** The gear: brings Settings in. */
  onSettings: () => void
  /** The Habits button: brings Habits in. */
  onHabits: () => void
  /** The Habits button's width, once laid out (it places the glyph's flight). */
  onHabitsWidth: (width: number) => void
}) {
  const user = useUser()
  const { today, goToday } = useActiveDate()
  // The day just picked, so the chip answers the tap itself (see ActiveDateProvider).
  const picked = usePickedDate()
  const isToday = picked === today
  const viewed = parseDayKey(picked)

  // Clear at the top; the blur comes in on a smooth curve over the first stretch
  // of scroll, so it starts as a whisper and is only full once the feed is well under.
  const frost = useDerivedValue(() => {
    const t = Math.max(0, Math.min(1, scrolled.value / FROST))
    return t * t * (3 - 2 * t)
  })
  const veil = useAnimatedStyle(() => ({ opacity: frost.value }))
  const blur = useDerivedValue(() => frost.value * BLUR_MAX)
  const glassHeight = height + FEATHER_BELOW

  // Either view over the feed turns the wordmark into "‹ HUB" (both at once only while one gives way to the other).
  const away = useDerivedValue(() => 1 - (1 - profile.value) * (1 - habits.value))
  // The avatar is in its circle only while the feed (or Habits) shows: the moment the profile starts to come
  // in, its stand-in takes off from exactly here (AvatarFlight), and lands back here as the profile goes.
  const avatarStyle = useAnimatedStyle(() => ({ opacity: profile.value <= HOME ? 1 : 0 }))
  // The gear takes the empty circle once the avatar is well on its way, and leaves it again (its stand-in
  // takes off from exactly here) the moment Settings starts to come in.
  const gearStyle = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (profile.value - 0.5) / 0.4))
    const q = 1 - (1 - x) * (1 - x) * (1 - x)
    return {
      opacity: settings.value <= HOME ? q : 0,
      transform: [{ scale: 0.6 + 0.4 * q }, { rotate: `${(1 - q) * -60}deg` }],
    }
  })
  // The Habits glyph is in its button only while Habits is put away; the button itself steps back while
  // Habits or Settings shows (it is back before the glyph lands in it).
  const habitsGlyphStyle = useAnimatedStyle(() => ({ opacity: habits.value <= HOME ? 1 : 0 }))
  const habitsStyle = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (Math.max(habits.value, settings.value) - 0.1) / 0.4))
    const q = x * x * (3 - 2 * x)
    return { opacity: 1 - q, transform: [{ scale: 1 - 0.06 * q }] }
  })

  const onFeed = view === "feed"
  const habitsAway = view === "habits" || view === "settings"
  const inbox = useInbox()
  const trayOpen = useInboxTrayOpen()
  const waiting = inbox.loading || inbox.failed ? 0 : inbox.count
  // Guide me counts; I'll plan myself only marks that something is there.
  const badge = waiting === 0 ? null : inbox.planMode === "guide" ? (waiting > 9 ? "9+" : String(waiting)) : ""
  const circle =
    view === "settings"
      ? null
      : view === "profile"
        ? { onPress: onSettings, label: "Open settings" }
        : { onPress: onProfile, label: `Open ${user.name}'s profile` }

  return (
    <View style={[styles.header, { height }]}>
      {/* The blur, fading out at its bottom edge. Its tint is the plain dark one (the
          system materials wash it grey), with the page's own near-black over it so it reads as dark glass. */}
      <View style={[styles.glass, { height: glassHeight }]} pointerEvents="none">
        {Platform.OS === "android" ? null : (
          <ProgressiveBlur
            solidUntil={(height - FEATHER_ABOVE) / glassHeight}
            tint="dark"
            intensity={blur}
            style={absoluteFill}
          />
        )}
        <Animated.View style={[absoluteFill, veil]}>
          <Fade
            colors={[alpha(colors.background, 0.4), alpha(colors.background, 0.16), alpha(colors.background, 0)]}
            locations={[0, 0.5, 1]}
            style={absoluteFill}
          />
        </Animated.View>
      </View>

      <View style={styles.row}>
        <Press
          onPress={onWordmark}
          feedback="light"
          accessibilityRole={onFeed ? "header" : "button"}
          accessibilityLabel={
            onFeed ? "THEGRID. Back to the top" : view === "settings" ? "Back to your profile" : "Back to the hub"
          }
          hitSlop={onFeed ? 8 : 12}
          pressedScale={0.97}
        >
          <Wordmark away={away} settings={settings} />
        </Press>
        <Animated.View style={styles.actions} layout={layout.smooth}>
          {/* Only shows when the grade calendar has moved the hub off today. */}
          {!isToday && (
            <Animated.View entering={enter.pop} exiting={exit.fade}>
              <Press
                onPress={goToday}
                accessibilityLabel={`Viewing ${viewed.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}. Back to today`}
                style={styles.todayChip}
                hitSlop={6}
              >
                <T size={px(11)} w="semibold" c={colors.primary}>
                  {MONTHS[viewed.getMonth()]} {viewed.getDate()}
                </T>
                <RotateCcw size={sp(3)} color={colors.primary} strokeWidth={2.2} />
              </Press>
            </Animated.View>
          )}
          <Animated.View
            layout={layout.smooth}
            onLayout={(event: LayoutChangeEvent) => onHabitsWidth(event.nativeEvent.layout.width)}
            pointerEvents={habitsAway ? "none" : "auto"}
            accessibilityElementsHidden={habitsAway}
            importantForAccessibility={habitsAway ? "no-hide-descendants" : "auto"}
          >
            <Animated.View style={habitsStyle}>
              <Press onPress={onHabits} accessibilityLabel="Habits" style={styles.habits} hitSlop={4}>
                <Animated.View style={habitsGlyphStyle}>
                  <HabitsGlyph />
                </Animated.View>
                {/* Just the glyph while the day chip needs the room. */}
                {isToday && (
                  <T v="xs" w="semibold" c="#fde68a">
                    Habits
                  </T>
                )}
              </Press>
            </Animated.View>
          </Animated.View>
          <Animated.View
            layout={layout.smooth}
            pointerEvents={habitsAway ? "none" : "auto"}
            accessibilityElementsHidden={habitsAway}
            importantForAccessibility={habitsAway ? "no-hide-descendants" : "auto"}
          >
            <Animated.View style={habitsStyle}>
              <Press
                onPress={inboxTray.toggle}
                feedback="light"
                accessibilityLabel={
                  trayOpen ? "Close the inbox" : waiting === 0 ? "Inbox" : `Inbox, ${waiting} waiting`
                }
                accessibilityState={{ expanded: trayOpen }}
                style={[styles.bell, trayOpen ? styles.bellOn : null]}
                hitSlop={4}
              >
                <Bell size={GEAR_ICON} color={trayOpen ? colors.primary : colors.foreground} strokeWidth={2} />
                {badge != null && (
                  <Animated.View
                    entering={enter.pop}
                    exiting={exit.fade}
                    style={badge === "" ? styles.dot : styles.badge}
                    pointerEvents="none"
                  >
                    {badge === "" ? null : (
                      <T size={px(9)} w="bold" c={colors.primaryForeground} tabular>
                        {badge}
                      </T>
                    )}
                  </Animated.View>
                )}
              </Press>
            </Animated.View>
          </Animated.View>
          {/* One circle: the avatar (opens the profile), or, while the profile shows, the settings gear (opens
              Settings, and flies into it, leaving the circle empty until it comes back). */}
          <Animated.View
            layout={layout.smooth}
            pointerEvents={circle ? "auto" : "none"}
            accessibilityElementsHidden={!circle}
            importantForAccessibility={circle ? "auto" : "no-hide-descendants"}
          >
            <Press
              onPress={circle?.onPress}
              accessibilityLabel={circle?.label ?? "Settings"}
              style={styles.slot}
              hitSlop={4}
            >
              <Animated.View style={[styles.avatar, avatarStyle]}>
                {user.avatarUrl ? (
                  <Avatar profile={user} size={sp(8)} />
                ) : (
                  <T v="sm" w="bold">
                    {user.name.charAt(0).toUpperCase()}
                  </T>
                )}
              </Animated.View>
              <Animated.View style={[absoluteFill, gearStyle]} pointerEvents="none">
                <GearLook />
              </Animated.View>
            </Press>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { position: "absolute", top: 0, left: 0, right: 0, justifyContent: "flex-end", zIndex: 50 },
  glass: { position: "absolute", top: 0, left: 0, right: 0 },
  row: {
    height: HUB_BAR,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    paddingHorizontal: ROW_PAD,
  },
  underline: { position: "absolute", left: 0, height: 2, borderRadius: 1, backgroundColor: colors.primary, transformOrigin: "left" },
  actions: { flexDirection: "row", alignItems: "center", gap: ACTIONS_GAP },
  habits: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: HABITS_PAD,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(AMBER, 0.2),
    backgroundColor: alpha(AMBER, 0.1),
  },
  slot: { width: AVATAR, height: AVATAR },
  // The gear's circle, ringed in the accent while its tray is down.
  bell: {
    width: BELL,
    height: BELL,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: "#12161b",
    alignItems: "center",
    justifyContent: "center",
  },
  bellOn: { borderColor: alpha(colors.primary, 0.6), backgroundColor: "#171b12" },
  badge: {
    position: "absolute",
    top: -sp(0.5),
    right: -sp(0.75),
    minWidth: sp(4.25),
    height: sp(4.25),
    paddingHorizontal: sp(1),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  dot: {
    position: "absolute",
    top: sp(1.5),
    right: sp(1.75),
    width: sp(2),
    height: sp(2),
    borderRadius: 9999,
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: "#12161b",
  },
  avatar: {
    ...absoluteFill,
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: alpha(colors.primary, 0.7),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#12161b",
    boxShadow: `0 0 10px ${alpha(colors.primary, 0.22)}`,
  },
  // The card's old gear button (an outline icon button), round to fit the circle.
  gear: {
    ...absoluteFill,
    borderRadius: 9999,
    borderColor: white(0.15),
    backgroundColor: "#12161b",
    alignItems: "center",
    justifyContent: "center",
  },
  todayChip: {
    minHeight: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    paddingHorizontal: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.1),
  },
})
