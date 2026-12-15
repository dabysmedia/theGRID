/**
 * The Weight area's header, in the shape every area's has: the icon and the
 * name, the viewed day's weight right beside it (the latest one, dimmed,
 * before today's weigh-in), the week's sparkline and More at the end, and
 * under the name the week in words ("Down 0.7 lb this week"). Port of the
 * embedded `DailyWeighIn` (src/components/DailyWeighIn.tsx).
 *
 * Phone-only: the web's header also repeats the weight as "Last 195.9", shows
 * the all-time low and the change vs the last weigh-in, and edits the weight
 * in place. Here the low is named on the 30-day chart below, and the log
 * button sits at the foot of the area's card.
 *
 * Motion: the weight counts up to each new value (the web's useCountUp, 1s)
 * and the sparkline wipes in once (`hub-weight-spark-reveal`). Phone-only,
 * where the web swaps: a new weigh-in crossfades the sparkline to its new shape.
 */
import { format } from "date-fns"
import { Minus, Scale, TrendingDown, TrendingUp } from "lucide-react-native"
import { useEffect, useId, type ReactNode } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, {
  Easing,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg"

import { WEIGHT_COLOR, useWeighIn } from "~/features/hub/areas/weight/data"
import { useDashboard } from "~/features/hub/data"
import { FeedSectionHeader, useFocusSection } from "~/features/hub/feed/Feed"
import { useUser } from "~/session/SessionContext"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, rem, sp, UI_SCALE } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { enter, exit, useCountUp, useMotionReduced } from "~/ui/motion"

const SPARK_W = 88
const SPARK_H = 24
/** The sparkline's box on screen: `w-[5.5rem] h-6`. */
const SPARK_BOX_W = rem(5.5)
const SPARK_BOX_H = sp(6)
const SPARK_SCALE = SPARK_BOX_W / SPARK_W
/** Room drawn around the sparkline's box. */
const SPARK_BLEED = 5

const LOSING = "#22c55e"
const GAINING = "#ef4444"
const STEADY = "#14b8a6"
const AMBER_100 = "#fef3c7"
const AMBER_500 = "#f59e0b"
/** The ring around the sparkline's last dot (`oklch(0.16 0.01 250)`). */
const SPARK_DOT_RING = "#0a0e11"

type Spark = { line: string; area: string; lastX: number; lastY: number; dots: { x: number; y: number }[] }

function weightWeekSpark(values: number[]): Spark | null {
  const nums = values.filter((v) => Number.isFinite(v))
  if (nums.length < 2) return null

  const min = Math.min(...nums)
  const max = Math.max(...nums)
  // Give flat / near-flat weeks a little vertical room so the line still reads.
  const padY = 3.5
  const visualRange = Math.max(max - min, 0.8)
  const yMin = (min + max) / 2 - visualRange / 2
  const n = nums.length
  const yFor = (v: number) => SPARK_H - padY - ((v - yMin) / visualRange) * (SPARK_H - padY * 2)

  const dots = nums.map((v, i) => ({ x: (i / (n - 1)) * SPARK_W, y: yFor(v) }))
  const line = dots.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
  const last = dots[dots.length - 1]
  const first = dots[0]
  const area = `${line} L${last.x.toFixed(1)},${SPARK_H} L${first.x.toFixed(1)},${SPARK_H} Z`
  return { line, area, lastX: last.x, lastY: last.y, dots }
}

/** The weight beside the name, counting up to each new value; dimmed until the viewed day has a weigh-in. */
function WeightReadout({ value, logged }: { value: number | null; logged: boolean }) {
  const animated = useCountUp(value)
  const decimals = value != null && String(value).includes(".") ? 1 : 0
  return (
    <T v="lg" w="semibold" c={logged ? fg(0.95) : mutedFg(0.6)} tabular>
      {value == null ? "—" : (animated ?? 0).toFixed(decimals)}
    </T>
  )
}

/** The week's sparkline, wiped in from the left once (the web's `hub-weight-spark-reveal`). */
function WeekSparkline({ spark, color }: { spark: Spark; color: string }) {
  // Per colour too: while the line crossfades, the outgoing drawing keeps its own fill on the web build.
  const gradientId = "weighSpark" + useId().replace(/[^a-zA-Z0-9]/g, "") + color.replace(/[^a-zA-Z0-9]/g, "")
  const reduced = useMotionReduced()
  const reveal = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    reveal.value = withDelay(
      120,
      withTiming(1, { duration: 880, easing: Easing.bezier(0.22, 0.7, 0.18, 1), reduceMotion: ReduceMotion.System }),
      ReduceMotion.System,
    )
  }, [reveal])
  const wipe = useAnimatedStyle(() => ({ width: (SPARK_BOX_W + SPARK_BLEED * 2) * reveal.value, opacity: reveal.value }))
  // The drawing is a little larger than its box, so the dots on its edges are not cut in half.
  const bleed = SPARK_BLEED / SPARK_SCALE

  return (
    <View style={styles.sparkBox}>
      <Animated.View style={[styles.sparkWipe, wipe]}>
        {/* A new weigh-in crossfades the line to its new shape (the first one only wipes in). */}
        <LayoutAnimationConfig skipEntering>
          <Animated.View key={`${color}|${spark.line}`} entering={enter.fade} exiting={exit.fade} style={styles.sparkLayer}>
            <Svg
              width={SPARK_BOX_W + SPARK_BLEED * 2}
              height={SPARK_BOX_H + SPARK_BLEED * 2}
              viewBox={`${-bleed} ${-bleed} ${SPARK_W + bleed * 2} ${SPARK_H + bleed * 2}`}
            >
              <Defs>
                <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                  <Stop offset="1" stopColor={color} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Path d={spark.area} fill={`url(#${gradientId})`} />
              <Path d={spark.line} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
              {spark.dots.slice(0, -1).map((dot, index) => (
                <Circle key={index} cx={dot.x} cy={dot.y} r={1.15} fill={color} opacity={0.55} />
              ))}
              <Circle cx={spark.lastX} cy={spark.lastY} r={2.35} fill={color} stroke={SPARK_DOT_RING} strokeWidth={1.15} />
            </Svg>
          </Animated.View>
        </LayoutAnimationConfig>
      </Animated.View>
    </View>
  )
}

export function WeighInHeader({ trailing }: { /** The area's More toggle, at the end of the row. */ trailing?: ReactNode }) {
  const user = useUser()
  const { width: screenWidth } = useWindowDimensions()
  const focus = useFocusSection()
  const { data: dashboard } = useDashboard()
  const { data: weighIn, vacation } = useWeighIn()

  if (vacation && user.vacationResumeDate) {
    return (
      <View style={styles.vacation}>
        <T size={px(11)} w="medium" c={colors.mutedForeground} style={styles.vacationTitle} accessibilityRole="header">
          Weigh-in
        </T>
        <View style={styles.vacationNote}>
          <T size={px(11)} c={alpha(AMBER_100, 0.9)} style={styles.vacationText}>
            Vacation until{" "}
            <T size={px(11)} w="semibold" c={alpha(AMBER_100, 0.9)} tabular>
              {format(parseDayKey(user.vacationResumeDate), "MMM d, yyyy")}
            </T>
            . Weight is hidden and logging is paused.
          </T>
        </View>
      </View>
    )
  }

  const weightTrend = dashboard.weightTrend
  const unit = weighIn?.unit ?? "lbs"
  const dayWeight = weighIn?.dayWeight ?? null
  const latestWeight = weighIn?.latestWeight ?? null
  const logged = dayWeight != null
  const shownWeight = dayWeight ?? latestWeight

  const trend = weightTrend?.baselineTrend ?? null
  const trendDelta = Math.abs(weightTrend?.vsBaselineLb ?? 0)
  const trendAverages = (weightTrend?.last7 ?? []).filter((v): v is number => v != null)
  const sparkDays = trendAverages.length >= 2
  const spark = weightWeekSpark(sparkDays ? trendAverages : (weighIn?.recentValues ?? []))
  const trendColor = trend === "losing" ? LOSING : trend === "gaining" ? GAINING : STEADY
  const TrendIcon = trend === "losing" ? TrendingDown : trend === "gaining" ? TrendingUp : Minus
  // The week in words: the trend now against a week ago (the web's chip, "Losing -0.7 lb").
  const trendLine =
    trend === "losing"
      ? `Down ${trendDelta} lb this week`
      : trend === "gaining"
        ? `Up ${trendDelta} lb this week`
        : trend === "maintaining"
          ? "Steady this week"
          : null
  // The sparkline needs the room a Pro Max's width gives once the name, the weight and More are in.
  const roomForSpark = screenWidth / UI_SCALE >= 430

  return (
    <FeedSectionHeader
      icon={Scale}
      title="Weight"
      color={WEIGHT_COLOR}
      value={<WeightReadout value={shownWeight} logged={logged} />}
      unit={unit}
      below={
        trendLine ? (
          <View style={styles.trend} accessible accessibilityLabel={`Trend: ${trendLine}`}>
            <TrendIcon size={sp(3.5)} color={trendColor} strokeWidth={2} />
            <T v="xs" c={alpha(trendColor, 0.9)} tabular numberOfLines={1}>
              {trendLine}
            </T>
          </View>
        ) : !logged && latestWeight != null ? (
          <T v="xs" c={colors.mutedForeground} numberOfLines={1}>
            Last weigh-in
          </T>
        ) : null
      }
      trailing={
        <View style={styles.trailing}>
          {/* The sparkline is a shortcut to its full-size version: it glides the area up, which grows the 30-day chart. */}
          {spark && roomForSpark ? (
            <Press
              onPress={() => focus("Weight")}
              accessibilityLabel={`Weight, ${sparkDays ? "last 7 days" : "recent weigh-ins"}: show the full trend chart`}
              hitSlop={{ top: 8, bottom: 8 }}
              pressedOpacity={0.7}
            >
              <WeekSparkline spark={spark} color={trendColor} />
            </Press>
          ) : null}
          {trailing}
        </View>
      }
    />
  )
}

const styles = StyleSheet.create({
  sparkBox: { width: SPARK_BOX_W, height: SPARK_BOX_H },
  sparkWipe: { position: "absolute", left: -SPARK_BLEED, top: -SPARK_BLEED, bottom: -SPARK_BLEED, overflow: "hidden" },
  sparkLayer: { position: "absolute", left: 0, top: 0 },
  trailing: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  trend: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  vacation: { gap: sp(3) },
  vacationTitle: { textTransform: "uppercase", letterSpacing: px(11) * 0.2 },
  vacationNote: {
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: alpha(AMBER_500, 0.2),
    backgroundColor: alpha(AMBER_500, 0.05),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  vacationText: { lineHeight: px(11) * 1.625 },
})
