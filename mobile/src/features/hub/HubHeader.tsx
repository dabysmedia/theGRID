/**
 * The hub's header: the THEGRID wordmark, the Habits shortcut and the profile
 * avatar (the header block of WeeklyHero.tsx). It floats over the feed, which
 * scrolls up under it: clear while the feed is at the top; as the feed moves
 * under it, a thin, translucent blur comes in gradually over the first stretch
 * of scroll (eased, so it never snaps on), full behind the status bar and
 * feathering out over a long soft edge below the bar, so there is no line and
 * no dark band (the iOS scroll-edge look). Tapping the wordmark glides back
 * to the top. Habits and Profile push their own screens here (with the native
 * back swipe) instead of replacing the feed.
 */
import { LinearGradient as Fade } from "expo-linear-gradient"
import { useRouter } from "expo-router"
import { ListChecks, RotateCcw } from "lucide-react-native"
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, { useAnimatedStyle, useDerivedValue } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg"

import { Avatar } from "~/components/Avatar"
import { useFeedScroll } from "~/features/hub/feed/Feed"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, px, radius, rem, sp, UI_SCALE } from "~/theme"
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

/** Height of the header's row, below the status bar. */
export const HUB_BAR = sp(14)

/** THEGRID in Kelly Slab with the glass gradient and the accent underline. */
function Wordmark() {
  // The web steps the wordmark down on narrower screens: 18px from 430 (in its own pixels), 16px below.
  const { width } = useWindowDimensions()
  const size = width / UI_SCALE >= 430 ? rem(1.125) : rem(1)
  const wordWidth = size * 4.75
  const height = size * 1.45
  return (
    <Svg width={wordWidth} height={height}>
      <Defs>
        <LinearGradient id="wordmark" x1="0" y1="0" x2="0.5" y2="1">
          <Stop offset="0" stopColor="#f1f3f6" stopOpacity={0.96} />
          <Stop offset="0.38" stopColor="#d2d53a" />
          <Stop offset="1" stopColor="#a6adb8" stopOpacity={0.92} />
        </LinearGradient>
      </Defs>
      <SvgText
        x={0}
        y={size * 0.98}
        fontFamily={kellySlab}
        fontSize={size}
        fontWeight="600"
        letterSpacing={size * -0.03}
        fill="url(#wordmark)"
      >
        THEGRID
      </SvgText>
      <Rect x={0} y={size * 1.2} width={wordWidth - size * 0.3} height={2} rx={1} fill={colors.primary} />
    </Svg>
  )
}

export function HubHeader({ height }: { /** Status bar plus HUB_BAR. */ height: number }) {
  const router = useRouter()
  const user = useUser()
  const { activeDate, isToday, goToday } = useActiveDate()
  const viewed = parseDayKey(activeDate)
  const { scrolled, scrollToTop } = useFeedScroll()

  // Clear at the top; the blur comes in on a smooth curve over the first stretch
  // of scroll, so it starts as a whisper and is only full once the feed is well under.
  const frost = useDerivedValue(() => {
    const t = Math.max(0, Math.min(1, scrolled.value / FROST))
    return t * t * (3 - 2 * t)
  })
  const veil = useAnimatedStyle(() => ({ opacity: frost.value }))
  const blur = useDerivedValue(() => frost.value * BLUR_MAX)
  const glassHeight = height + FEATHER_BELOW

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
          onPress={scrollToTop}
          feedback="light"
          accessibilityRole="header"
          accessibilityLabel="THEGRID. Back to the top"
          hitSlop={8}
          pressedScale={0.97}
        >
          <Wordmark />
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
          <Animated.View layout={layout.smooth}>
            <Press
              onPress={() => router.push("/profile")}
              accessibilityLabel={`Open ${user.name}'s profile`}
              style={styles.avatar}
              hitSlop={4}
            >
              {user.avatarUrl ? (
                <Avatar profile={user} size={sp(8)} />
              ) : (
                <T v="sm" w="bold">
                  {user.name.charAt(0).toUpperCase()}
                </T>
              )}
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
    paddingHorizontal: sp(5.5) + sp(0.5),
  },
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
  avatar: {
    width: sp(10),
    height: sp(10),
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: alpha(colors.primary, 0.7),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#12161b",
    boxShadow: `0 0 10px ${alpha(colors.primary, 0.22)}`,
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
