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
 * in to fit. Both change back as the profile goes. Habits stays put and pushes
 * its own screen.
 */
import { LinearGradient as Fade } from "expo-linear-gradient"
import { useRouter } from "expo-router"
import { ListChecks, RotateCcw, Settings } from "lucide-react-native"
import { useId } from "react"
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg"

import { Avatar } from "~/components/Avatar"
import { HANDOFF } from "~/features/profile/cascade"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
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
/** Below this on the timeline the avatar is home in its circle (the flight hands over here, see cascade). */
const HOME = HANDOFF.low

/** Height of the header's row, below the status bar. */
export const HUB_BAR = sp(14)
/** The row's side padding, and the avatar's size: together they place the avatar (hubAvatarSpot). */
const ROW_PAD = sp(5.5) + sp(0.5)
const AVATAR = sp(10)

/**
 * Where the header's avatar sits on screen (left, top, size), for the flight into the profile's card.
 * `top` is the status bar's height. Kept in step with the row's styles below.
 */
export function hubAvatarSpot(screenWidth: number, top: number) {
  return { x: screenWidth - ROW_PAD - AVATAR, y: top + (HUB_BAR - AVATAR) / 2, size: AVATAR }
}

/** The wordmark's size: the web steps it down on narrower screens (18px from 430 of its own pixels, 16px below). */
function useWordSize() {
  const { width } = useWindowDimensions()
  return width / UI_SCALE >= 430 ? rem(1.125) : rem(1)
}

/**
 * THEGRID in Kelly Slab with the glass gradient and the accent underline, or, while the profile shows,
 * "‹ HUB" in the same lettering. `profile` runs from 0 (THEGRID) to 1 (HUB): the word fades over and
 * the underline draws in to the new word's width.
 */
function Wordmark({ profile }: { profile: SharedValue<number> }) {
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
  const shrink = lineShort / lineFull

  const oldWord = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, profile.value / 0.45))
    return { opacity: 1 - x, transform: [{ translateX: -WORD_DRIFT * x }] }
  })
  const newWord = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (profile.value - 0.3) / 0.5))
    const q = 1 - (1 - x) * (1 - x) * (1 - x)
    return { opacity: q, transform: [{ translateX: WORD_DRIFT * (1 - q) }] }
  })
  const underline = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (profile.value - 0.1) / 0.6))
    const q = x * x * (3 - 2 * x)
    return { transform: [{ scaleX: 1 + (shrink - 1) * q }] }
  })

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
          <SvgText x={hubAt} y={baseline} fontFamily={kellySlab} fontSize={size} fontWeight="600" letterSpacing={size * -0.03} fill={fill}>
            HUB
          </SvgText>
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.underline, { top: size * 1.2, width: lineFull }, underline]} />
    </View>
  )
}

export function HubHeader({
  height,
  scrolled,
  profile,
  profileShown,
  onWordmark,
  onProfile,
}: {
  /** Status bar plus HUB_BAR. */
  height: number
  /** How far what is under the header has scrolled (0 at its top): the feed's, or the profile's while it shows. */
  scrolled: SharedValue<number>
  /** 0 with the feed showing, 1 with the profile showing, in between while one gives way to the other. */
  profile: SharedValue<number>
  /** Whether the profile is showing (or on its way in). */
  profileShown: boolean
  /** The wordmark: back to the top of the feed, or, as "‹ HUB", back to the feed. */
  onWordmark: () => void
  /** The avatar: brings the profile in. */
  onProfile: () => void
}) {
  const router = useRouter()
  const user = useUser()
  const { activeDate, isToday, goToday } = useActiveDate()
  const viewed = parseDayKey(activeDate)

  // Clear at the top; the blur comes in on a smooth curve over the first stretch
  // of scroll, so it starts as a whisper and is only full once the feed is well under.
  const frost = useDerivedValue(() => {
    const t = Math.max(0, Math.min(1, scrolled.value / FROST))
    return t * t * (3 - 2 * t)
  })
  const veil = useAnimatedStyle(() => ({ opacity: frost.value }))
  const blur = useDerivedValue(() => frost.value * BLUR_MAX)
  const glassHeight = height + FEATHER_BELOW

  // The avatar is in its circle only while the feed shows: the moment the profile starts to come in,
  // its stand-in takes off from exactly here (AvatarFlight), and lands back here as the profile goes.
  const avatarStyle = useAnimatedStyle(() => ({ opacity: profile.value <= HOME ? 1 : 0 }))
  // The gear takes the empty circle once the avatar is well on its way.
  const gearStyle = useAnimatedStyle(() => {
    const x = Math.min(1, Math.max(0, (profile.value - 0.5) / 0.4))
    const q = 1 - (1 - x) * (1 - x) * (1 - x)
    return { opacity: q, transform: [{ scale: 0.6 + 0.4 * q }, { rotate: `${(1 - q) * -60}deg` }] }
  })

  const openSettings = () => router.push({ pathname: "/settings", params: { from: "profile" } })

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
          accessibilityRole={profileShown ? "button" : "header"}
          accessibilityLabel={profileShown ? "Back to the hub" : "THEGRID. Back to the top"}
          hitSlop={profileShown ? 12 : 8}
          pressedScale={0.97}
        >
          <Wordmark profile={profile} />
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
          <Animated.View layout={layout.smooth}>
            <Press onPress={() => router.push("/habits")} accessibilityLabel="Habits" style={styles.habits} hitSlop={4}>
              <ListChecks size={sp(4)} color={AMBER} strokeWidth={2} />
              <T v="xs" w="semibold" c="#fde68a">
                Habits
              </T>
            </Press>
          </Animated.View>
          {/* One circle: the avatar (opens the profile), or, while the profile shows, the settings gear. */}
          <Animated.View layout={layout.smooth}>
            <Press
              onPress={profileShown ? openSettings : onProfile}
              accessibilityLabel={profileShown ? "Open settings" : `Open ${user.name}'s profile`}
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
              <Animated.View style={[styles.gear, gearStyle]} pointerEvents="none">
                <Settings size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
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
  actions: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  habits: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(AMBER, 0.2),
    backgroundColor: alpha(AMBER, 0.1),
  },
  slot: { width: AVATAR, height: AVATAR },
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
    borderWidth: 1,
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
