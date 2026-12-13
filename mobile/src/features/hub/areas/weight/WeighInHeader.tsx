/**
 * The Weight area's header: the viewed day's weigh-in with the week's
 * sparkline, the all-time low and the trend beside it. Port of the embedded
 * `DailyWeighIn` (src/components/DailyWeighIn.tsx). Tapping the number reveals
 * "Edit weight", which opens the log sheet (the web edits in place).
 *
 * Motion: the weight counts up to each new value (the web's useCountUp, 1s),
 * the sparkline wipes in once (`hub-weight-spark-reveal`) and "Edit weight"
 * fades in (`animate-in fade-in duration-200`). Phone-only, where the web
 * swaps: a new weigh-in crossfades the sparkline to its new shape, the change
 * vs last fades in and settles, and "Edit weight" fades out again.
 */
import { format } from "date-fns"
import { ArrowDown, ArrowUp, Minus, TrendingDown, TrendingUp } from "lucide-react-native"
import { useEffect, useId, useState, type ReactNode } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, {
  Easing,
  FadeIn,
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
import { FeedAreaTitle, useFocusSection } from "~/features/hub/feed/Feed"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { Settle } from "~/features/hub/areas/water/motion"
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
/** "Edit weight": `animate-in fade-in duration-200`. */
const EDIT_IN = FadeIn.duration(200).reduceMotion(ReduceMotion.System)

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

/** The large read-only weight; never a text field, so it cannot raise the keyboard. */
function WeightReadout({ value, color }: { value: number | null; color: string }) {
  const animated = useCountUp(value)
  const decimals = value != null && String(value).includes(".") ? 1 : 0
  return (
    <T
      v="3xl"
      c={color}
      tabular
      numberOfLines={1}
      style={[styles.readout, { fontFamily: "Geist_200ExtraLight" }]}
    >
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

export function WeighInHeader({
  trailing,
  onEdit,
}: {
  /** The area's More toggle, at the end of the weight row. */
  trailing?: ReactNode
  /** Open the log sheet for the viewed day. */
  onEdit: () => void
}) {
  const user = useUser()
  const { activeDate } = useActiveDate()
  const { width: screenWidth } = useWindowDimensions()
  const focus = useFocusSection()
  const { data: dashboard } = useDashboard()
  const { data: weighIn, vacation } = useWeighIn()
  // Tapped the readout: reveal the Edit button. Moving to another day hides it again.
  const [revealedOn, setRevealedOn] = useState<string | null>(null)
  const editRevealed = revealedOn === activeDate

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
  const previousWeight = weighIn?.previousWeight ?? null
  const logged = dayWeight != null
  const shownWeight = dayWeight ?? latestWeight

  const delta = logged && previousWeight != null ? Math.round((dayWeight - previousWeight) * 10) / 10 : null

  const trend = weightTrend?.baselineTrend ?? null
  const trendDelta = weightTrend?.vsBaselineLb ?? 0
  const trendAverages = (weightTrend?.last7 ?? []).filter((v): v is number => v != null)
  const sparkDays = trendAverages.length >= 2
  const spark = weightWeekSpark(sparkDays ? trendAverages : (weighIn?.recentValues ?? []))
  const trendColor = trend === "losing" ? LOSING : trend === "gaining" ? GAINING : STEADY
  const TrendIcon = trend === "losing" ? TrendingDown : trend === "gaining" ? TrendingUp : Minus
  const trendIconColor = trend === "losing" ? LOSING : trend === "gaining" ? GAINING : "#64748b"
  const trendLabel =
    trend === "losing" ? "Losing" : trend === "gaining" ? "Gaining" : trend === "maintaining" ? "Maintaining" : null
  const trendValue = trendLabel != null ? `${trendLabel} ${trendDelta > 0 ? `+${trendDelta}` : trendDelta} lb` : null

  return (
    <View style={styles.header}>
      <View style={styles.top}>
        <View style={styles.titleBlock}>
          <FeedAreaTitle color={WEIGHT_COLOR}>Weight</FeedAreaTitle>
          {logged && previousWeight != null ? (
            <T size={px(11)} c={mutedFg(0.65)} numberOfLines={1}>
              Last recorded{" "}
              <T size={px(11)} c={fg(0.75)} tabular>
                {previousWeight} {unit}
              </T>
            </T>
          ) : !logged && latestWeight != null ? (
            <T v="hudCaption" numberOfLines={1}>
              Last{" "}
              <T v="hudCaption" c={fg(0.75)} tabular>
                {latestWeight}
              </T>{" "}
              {unit}
            </T>
          ) : null}
        </View>

        {/* The sparkline is a shortcut to its full-size version: it glides the area up, which grows the 30-day chart. */}
        {spark && screenWidth >= 360 ? (
          <Press
            onPress={() => focus("Weight")}
            accessibilityLabel={`Weight, ${sparkDays ? "last 7 days" : "recent weigh-ins"}: show the full trend chart`}
            hitSlop={{ top: 8, bottom: 4 }}
            pressedOpacity={0.7}
            style={styles.sparkButton}
          >
            <WeekSparkline spark={spark} color={trendColor} />
            <T size={px(8)} w="semibold" c={mutedFg(0.55)} style={styles.sparkLabel}>
              {sparkDays ? "7 DAYS" : "RECENT"}
            </T>
          </Press>
        ) : (
          <View style={styles.sparkButton} />
        )}

        <View style={styles.chips}>
          {weightTrend?.recordLow != null && (
            <View
              style={styles.chip}
              accessible
              accessibilityLabel={`All-time low ${weightTrend.recordLow} ${unit}${weightTrend.recordLowIsLatest ? ", set by the latest weigh-in" : ""}`}
            >
              <T v="hudMicro" c={mutedFg(0.6)}>
                Low
              </T>
              <T v="hudMicro" tabular>
                {weightTrend.recordLow}
              </T>
            </View>
          )}
          {trendValue && (
            <View style={styles.chip} accessible accessibilityLabel={`Trend: ${trendValue}`}>
              <TrendIcon size={sp(3.5)} color={trendIconColor} strokeWidth={2} />
              <T v="hudMicro" tabular>
                {trendValue}
              </T>
            </View>
          )}
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.valueRow}>
          <Press
            onPress={() => setRevealedOn(editRevealed ? null : activeDate)}
            accessibilityLabel={logged ? `Logged weight ${dayWeight} ${unit}` : "Weigh-in"}
            accessibilityState={{ expanded: editRevealed }}
            accessibilityHint="Shows the edit button"
            pressedScale={0.99}
            pressedOpacity={0.8}
            hitSlop={{ top: 6, bottom: 6 }}
            style={styles.readoutButton}
          >
            <WeightReadout value={shownWeight} color={logged ? fg(0.9) : mutedFg(0.6)} />
          </Press>
          <T v="hudUnit" style={styles.unit}>
            {unit}
          </T>
          {editRevealed && (
            <Animated.View entering={EDIT_IN} exiting={exit.fade} style={styles.editSlot}>
              <Press
                onPress={() => {
                  setRevealedOn(null)
                  onEdit()
                }}
                feedback="light"
                hitSlop={8}
                style={styles.editButton}
              >
                <T v="hudMicro">Edit weight</T>
              </Press>
            </Animated.View>
          )}
          {trailing != null && <View style={styles.trailing}>{trailing}</View>}
        </View>

        <View style={styles.deltaRow}>
          <LayoutAnimationConfig skipEntering>
            {delta != null && delta !== 0 && (
              <Animated.View entering={enter.fade} exiting={exit.fade}>
                <Settle value={delta} rise={3} style={styles.delta}>
                  {delta > 0 ? (
                    <ArrowUp size={sp(3)} color={alpha("#f87171", 0.9)} strokeWidth={2} />
                  ) : (
                    <ArrowDown size={sp(3)} color={LOSING} strokeWidth={2} />
                  )}
                  <T v="xs" c={colors.mutedForeground} tabular numberOfLines={1}>
                    {Math.abs(delta)} {unit} vs last
                  </T>
                </Settle>
              </Animated.View>
            )}
          </LayoutAnimationConfig>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { gap: sp(1.5) },
  top: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(2) },
  titleBlock: { flexShrink: 0, gap: sp(0.5) },
  sparkButton: {
    flex: 1,
    minWidth: rem(3.5),
    marginHorizontal: sp(1),
    alignItems: "center",
    gap: sp(1),
    padding: sp(1),
    borderRadius: rem(0.5),
  },
  sparkBox: { width: SPARK_BOX_W, maxWidth: "100%", height: SPARK_BOX_H },
  sparkWipe: { position: "absolute", left: -SPARK_BLEED, top: -SPARK_BLEED, bottom: -SPARK_BLEED, overflow: "hidden" },
  sparkLayer: { position: "absolute", left: 0, top: 0 },
  sparkLabel: { letterSpacing: px(8) * 0.14, lineHeight: px(8) },
  chips: { flexShrink: 0, alignItems: "flex-end" },
  chip: { flexDirection: "row", alignItems: "center", gap: sp(1), paddingHorizontal: sp(1), paddingVertical: sp(0.5) },
  body: { paddingVertical: sp(0.5) },
  valueRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: sp(2),
    paddingBottom: sp(1.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
  },
  readoutButton: { flex: 1, minWidth: 0 },
  readout: { lineHeight: rem(1.875), letterSpacing: rem(1.875) * -0.025 },
  unit: { paddingBottom: sp(1.5) },
  editSlot: { alignSelf: "center" },
  editButton: {
    height: sp(7),
    justifyContent: "center",
    paddingHorizontal: sp(2.5),
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
  trailing: { alignSelf: "center" },
  deltaRow: { flexDirection: "row", alignItems: "center", marginTop: sp(2) },
  delta: { flexDirection: "row", alignItems: "center", gap: sp(1) },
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
