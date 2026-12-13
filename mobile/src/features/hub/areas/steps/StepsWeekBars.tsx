/**
 * The Steps area's header: its name, today's count against the goal, and the
 * last seven days as bars under the dashed goal line with each day's count
 * beneath its letter. Port of `StepsActivityBars` as the hub feed mounts it
 * (overview scene, readiness hidden) in src/components/hub/StepsActivityBars.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { useEffect } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import Svg, { Line } from "react-native-svg"

import { Footprints } from "lucide-react-native"

import { FeedAreaTitle, FeedIconTile } from "~/features/hub/feed/Feed"
import { alpha, colors, mutedFg, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

import { count, formatBarSteps, lineHeightFor } from "./format"
import {
  BAR_BORDER,
  BAR_EDGE_PAST,
  BAR_EDGE_TODAY,
  BAR_GLOW_PAST,
  BAR_GLOW_TODAY,
  BAR_PAST,
  BAR_PAST_STOPS,
  BAR_TODAY,
  BAR_TODAY_STOPS,
  EMERALD_200,
  EMERALD_300,
  STEPS_COLOR,
} from "./palette"

/** The web's fixed chart box the bar heights are worked out against. */
const BAR_AREA_PX = 76
const BAR_MAX_PX = 72
const BAR_FILL = BAR_MAX_PX / BAR_AREA_PX
const BAR_MIN = 10 / BAR_AREA_PX
const BAR_MAX_WIDTH = 32

const EASE = Easing.bezier(0.22, 0.7, 0.18, 1)
const LETTER = px(10)
const COUNT = px(9)

/** The web's `--hub-bar-area`: the chart's height follows the screen's, within limits. */
function useBarArea(): number {
  const { width, height } = useWindowDimensions()
  const clamp = (min: number, value: number, max: number) => Math.max(min, Math.min(value, max))
  return width <= 639 && height <= 880
    ? clamp(rem(2.75), height * 0.063, rem(4.25))
    : clamp(rem(3), height * 0.09, rem(4.25))
}

export function StepsWeekBars({
  values,
  labels,
  goal,
  state,
}: {
  /** The last seven tracking days, oldest first; the last one is the viewed day. */
  values: number[]
  /** One weekday letter per value. */
  labels: string[]
  goal: number | null
  /** `loading` holds the layout with dashes; `failed` says so in the summary. */
  state: "ready" | "loading" | "failed"
}) {
  const barArea = useBarArea()
  const goalValue = goal != null && Number.isFinite(goal) && goal > 0 ? goal : null
  // The goal is part of the scale, so its line always sits inside the chart.
  const scaleMax = Math.max(...values, goalValue ?? 0, 1)
  const todayIndex = values.length - 1
  const todaySteps = values[todayIndex] ?? 0
  const remaining = goalValue != null ? Math.max(0, Math.round(goalValue - todaySteps)) : null
  const goalBottom = goalValue != null ? Math.max(0.04, (goalValue / scaleMax) * BAR_FILL) * barArea : null
  // The tag sits at the end with the shorter bar, so it is never drawn over a tall one.
  const tagSide = (values[todayIndex] ?? 0) > (values[0] ?? 0) ? "left" : "right"

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <View style={styles.titleLead}>
          <FeedIconTile icon={Footprints} color={STEPS_COLOR} />
          <FeedAreaTitle color={STEPS_COLOR}>Steps</FeedAreaTitle>
        </View>
        <T size={LETTER} c={mutedFg(0.55)} tabular numberOfLines={1} style={styles.summary}>
          {state === "loading" ? (
            "—"
          ) : state === "failed" ? (
            "Could not load steps"
          ) : (
            <>
              {todaySteps > 0 ? `${count(todaySteps)} today` : "No steps yet"}
              {remaining != null && (
                <T size={LETTER} c={alpha(colors.amber, 0.7)} tabular style={styles.summaryPart}>
                  {" · "}
                  {remaining === 0 ? "goal met" : `${count(remaining)} left`}
                </T>
              )}
            </>
          )}
        </T>
      </View>

      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          state === "ready"
            ? `Steps on each of the last ${values.length} days${
                goalValue != null ? ` against a goal of ${count(goalValue)}` : ""
              }: ${values.map((value, index) => `${labels[index] ?? ""} ${value > 0 ? count(value) : "none"}`).join(", ")}`
            : "Steps on each of the last 7 days"
        }
      >
        <View style={[styles.bars, { height: barArea }]}>
          {values.map((value, index) => (
            <View key={index} style={styles.column}>
              <DayBar
                index={index}
                height={Math.max(BAR_MIN, (value / scaleMax) * BAR_FILL) * barArea}
                today={index === todayIndex}
              />
            </View>
          ))}
          {goalBottom != null && <WeekGoalLine bottom={goalBottom} tagSide={tagSide} />}
        </View>

        <LinearGradient
          colors={[white(0), white(0.08), white(0)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.floor, { top: barArea + sp(1.5) + 1.75 }]}
        />

        <View style={styles.labels}>
          {values.map((value, index) => {
            const today = index === todayIndex
            return (
              <View key={index} style={styles.labelCell}>
                <T
                  size={LETTER}
                  w={today ? "semibold" : "regular"}
                  c={today ? EMERALD_300 : mutedFg(0.5)}
                  style={styles.dayLetter}
                >
                  {labels[index] ?? ""}
                </T>
                <T
                  size={COUNT}
                  w="semibold"
                  c={today ? EMERALD_200 : mutedFg(0.75)}
                  tabular
                  numberOfLines={1}
                  style={styles.dayCount}
                >
                  {formatBarSteps(value)}
                </T>
              </View>
            )
          })}
        </View>
      </View>
    </View>
  )
}

/** One day's bar. It grows to a new height in turn, left to right, when the numbers arrive or change. */
function DayBar({ index, height, today }: { index: number; height: number; today: boolean }) {
  const reduced = useMotionReduced()
  const grown = useSharedValue(height)

  useEffect(() => {
    grown.value = reduced
      ? height
      : withDelay(45 + index * 58, withTiming(height, { duration: 720, easing: EASE }))
  }, [grown, height, index, reduced])

  const animated = useAnimatedStyle(() => ({ height: grown.value }))
  const face = today ? BAR_TODAY : BAR_PAST

  return (
    <Animated.View style={[styles.bar, { boxShadow: today ? BAR_GLOW_TODAY : BAR_GLOW_PAST }, animated]}>
      <View style={styles.barFace}>
        {/* On the web the gradient repeats under the 1px border, so the rim
            reads dark along the top and bright along the foot. */}
        <View style={[styles.barRimTop, { backgroundColor: face[2] }]} />
        <View style={[styles.barRimFoot, { backgroundColor: face[0] }]} />
        <View style={styles.barInner}>
          <LinearGradient colors={face} locations={today ? BAR_TODAY_STOPS : BAR_PAST_STOPS} style={absoluteFill} />
          <LinearGradient colors={["#ffffff55", "#ffffff00"]} style={styles.barSheen} />
          {today && <BarGlint still={reduced} />}
          <View style={[styles.barEdge, { backgroundColor: today ? BAR_EDGE_TODAY : BAR_EDGE_PAST }]} />
        </View>
        <View style={styles.barRim} />
      </View>
    </Animated.View>
  )
}

/** The slanted glint across today's bar, breathing like the web's `animate-pulse`. */
function BarGlint({ still }: { still: boolean }) {
  const breath = useSharedValue(still ? 0.25 : 1)

  useEffect(() => {
    if (still) {
      breath.value = 0.25
      return
    }
    breath.value = withRepeat(
      withSequence(
        withTiming(0.5, { duration: 1000, easing: Easing.bezier(0.4, 0, 0.6, 1) }),
        withTiming(1, { duration: 1000, easing: Easing.bezier(0.4, 0, 0.6, 1) }),
      ),
      -1,
    )
  }, [breath, still])

  const animated = useAnimatedStyle(() => ({ opacity: breath.value }))

  return (
    <Animated.View style={[absoluteFill, animated]}>
      <LinearGradient
        colors={["#ffffff00", "#ffffff66", "#ffffff00"]}
        locations={[0.35, 0.5, 0.65]}
        start={{ x: -0.1, y: 0.35 }}
        end={{ x: 1.1, y: 0.65 }}
        style={absoluteFill}
      />
    </Animated.View>
  )
}

/** The dashed amber goal line across the week; it glides when the scale changes. */
function WeekGoalLine({ bottom, tagSide }: { bottom: number; tagSide: "left" | "right" }) {
  const reduced = useMotionReduced()
  const at = useSharedValue(bottom)

  useEffect(() => {
    at.value = reduced ? bottom : withTiming(bottom, { duration: 640, easing: EASE })
  }, [at, bottom, reduced])

  const animated = useAnimatedStyle(() => ({ bottom: at.value }))

  return (
    <Animated.View style={[styles.goalLine, animated]} pointerEvents="none">
      <View style={styles.goalDash}>
        <Svg width="100%" height={1.5}>
          <Line
            x1="0"
            y1={0.75}
            x2="100%"
            y2={0.75}
            stroke={alpha(colors.amber, 0.9)}
            strokeWidth={1.5}
            strokeDasharray="3 2"
          />
        </Svg>
      </View>
      <T
        size={px(8)}
        w="semibold"
        c={alpha(colors.amber, 0.85)}
        style={[styles.goalTag, tagSide === "right" ? styles.goalTagRight : styles.goalTagLeft]}
      >
        GOAL
      </T>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { paddingTop: sp(1.5), paddingBottom: sp(1) },
  titleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: sp(1.5),
    rowGap: sp(0.5),
    marginBottom: sp(2),
  },
  titleLead: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  summary: { marginLeft: "auto", flexShrink: 0, lineHeight: lineHeightFor(LETTER), letterSpacing: 0 },
  summaryPart: { lineHeight: lineHeightFor(LETTER), letterSpacing: 0 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: sp(1), paddingHorizontal: sp(0.5) },
  column: { flex: 1, minWidth: 0, height: "100%", alignItems: "center", justifyContent: "flex-end" },
  bar: {
    width: "72%",
    maxWidth: BAR_MAX_WIDTH,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
  },
  barFace: {
    ...absoluteFill,
    overflow: "hidden",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
  },
  barRimTop: { position: "absolute", left: 0, right: 0, top: 0, height: 1 },
  barRimFoot: { position: "absolute", left: 0, right: 0, bottom: 0, height: 1 },
  barInner: { position: "absolute", left: 0, right: 0, top: 1, bottom: 1, overflow: "hidden" },
  barRim: {
    ...absoluteFill,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
    borderWidth: 1,
    borderColor: BAR_BORDER,
  },
  barSheen: { position: "absolute", left: 1, right: 1, top: 0, height: "33.3%", opacity: 0.35 },
  barEdge: { position: "absolute", left: 1, right: 1, top: 0, height: 1 },
  goalLine: { position: "absolute", left: 0, right: 0, height: 1, zIndex: 20 },
  goalDash: { marginHorizontal: sp(0.5), height: 1.5, boxShadow: "0 0 8px #fbbf2466" },
  goalTag: {
    position: "absolute",
    top: -sp(3),
    lineHeight: lineHeightFor(px(8)),
    letterSpacing: px(8) * 0.14,
  },
  goalTagLeft: { left: 0 },
  goalTagRight: { right: 0 },
  floor: { position: "absolute", left: 0, right: 0, height: 1 },
  labels: { flexDirection: "row", gap: sp(1), paddingHorizontal: sp(0.5), marginTop: sp(1.5) },
  labelCell: { flex: 1, minWidth: 0 },
  dayLetter: { textAlign: "center", lineHeight: lineHeightFor(LETTER), letterSpacing: LETTER * 0.05 },
  dayCount: { textAlign: "center", marginTop: sp(0.5), lineHeight: lineHeightFor(COUNT), letterSpacing: 0 },
})
