/**
 * The hub's pinned chrome: the THEGRID wordmark, the Habits shortcut and the
 * profile avatar, then the "Overview" title row. Port of the header block in
 * WeeklyHero.tsx. Habits and Profile push their own screens here (with the
 * native back swipe) instead of replacing the feed.
 */
import { useRouter } from "expo-router"
import { ListChecks, RotateCcw } from "lucide-react-native"
import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg"

import { Avatar } from "~/components/Avatar"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, px, radius, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T, kellySlab } from "~/ui/Text"

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
const AMBER = "#fcd34d"

/** THEGRID in Kelly Slab with the glass gradient and the accent underline. */
function Wordmark() {
  const size = rem(1)
  const width = size * 4.75
  const height = size * 1.45
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="THEGRID">
      <Svg width={width} height={height}>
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
        <Rect x={0} y={size * 1.2} width={width - size * 0.3} height={2} fill={colors.primary} />
      </Svg>
    </View>
  )
}

/** The pulsing ladder-yellow status dot beside the title. */
function StatusDot() {
  const pulse = useSharedValue(0)
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1250, easing: Easing.inOut(Easing.ease) }), -1, true)
  }, [pulse])
  const glow = useAnimatedStyle(() => ({ opacity: 0.25 + pulse.value * 0.35, transform: [{ scale: 1 + pulse.value * 0.25 }] }))
  return (
    <View style={styles.dotWrap}>
      <Animated.View style={[styles.dotGlow, glow]} />
      <View style={styles.dot} />
    </View>
  )
}

export function HubHeader() {
  const router = useRouter()
  const user = useUser()
  const { activeDate, isToday, goToday } = useActiveDate()
  const viewed = parseDayKey(activeDate)

  return (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <Wordmark />
        <View style={styles.actions}>
          <Press
            onPress={() => router.push("/habits")}
            accessibilityLabel="Habits"
            style={styles.habits}
            hitSlop={4}
          >
            <ListChecks size={sp(4)} color={AMBER} strokeWidth={2} />
            <T size={px(12)} w="semibold" c="#fde68a">
              Habits
            </T>
          </Press>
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
        </View>
      </View>

      <View style={styles.titleRow}>
        <View style={styles.title}>
          <StatusDot />
          <T v="hudTitle" accessibilityRole="header">
            Overview
          </T>
        </View>
        {/* Only shows when the grade calendar has moved the hub off today. */}
        {!isToday && (
          <Press
            onPress={goToday}
            accessibilityLabel={`Viewing ${viewed.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}. Back to today`}
            style={styles.todayChip}
            hitSlop={8}
          >
            <T size={px(11)} w="semibold" c={colors.primary}>
              {MONTHS[viewed.getMonth()]} {viewed.getDate()}
            </T>
            <RotateCcw size={sp(3)} color={colors.primary} strokeWidth={2.2} />
          </Press>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { paddingTop: sp(2) },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    paddingBottom: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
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
    borderColor: alpha(colors.primary, 0.75),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#12161b",
    boxShadow: `0 0 12px ${alpha(colors.primary, 0.3)}`,
  },
  titleRow: { height: sp(7), flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: sp(2) },
  title: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  dotWrap: { width: 10, height: 10, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  dotGlow: { position: "absolute", width: 22, height: 22, borderRadius: 11, backgroundColor: alpha(colors.primary, 0.45) },
  todayChip: {
    minHeight: sp(7),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    paddingHorizontal: sp(2),
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.1),
  },
})
