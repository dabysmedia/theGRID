/**
 * The day's steps hour by hour: a bar per hour, the dashed goal line and the
 * running total drawn over them. Port of the chart inside `StepsDetail` in
 * src/components/hub/HubFeedDetails.tsx; the marks grow as the area scrolls in.
 *
 * Drag across the plot (or rest a finger on it, then drag) to read an hour:
 * the line follows the finger, the hour under it lights up, the running
 * total's dot sits on it and the hour's count rides over the finger, with a
 * tick at each new hour. It all runs on the UI thread (ui/scrub), so it keeps
 * up with the finger and the card does not re-render while it moves. A drag
 * that starts up or down is left to the feed, and a plain tap passes through
 * to the card.
 */
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useMemo, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import Svg, { Polyline } from "react-native-svg"

import { GoalLine, hourLabel, useGrow } from "~/features/hub/feed/marks"
import { px, sp, tint, wash, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { ease, easeOut, timing, useMotionReduced } from "~/ui/motion"
import { ScrubDot, ScrubLine, ScrubReadout, useScrub, useScrubTicks } from "~/ui/scrub"

import { count } from "./format"
import { RUNNING_LINE, STEPS_COLOR } from "./palette"

const HOURS = 24
const PLOT_HEIGHT = sp(24)
/** The plot's top margin, where the reading rides over the finger. */
const READOUT_ROOM = sp(5)
const READOUT_WIDTH = sp(40)
const STAGGER = { step: 0.028, span: 0.65 }
const BAR_FACE = [tint(STEPS_COLOR, 70), STEPS_COLOR] as const
const DOT = 7
/** The bars' dimming and lighting: in quickly under the finger, out a beat slower. */
const LIGHT_IN = { duration: 120, easing: easeOut }
const LIGHT_OUT = { duration: 160, easing: ease }

export function HourlyChart({
  values,
  peak,
  peakIndex,
  nowIndex,
  goal,
  ceiling,
  unbucketed,
  startHour,
}: {
  /** 24 counts from the tracking day's first hour. */
  values: number[]
  /** The tallest hour's count (at least 1), the bars' scale. */
  peak: number
  /** Which hour that is; -1 when nothing is synced. */
  peakIndex: number
  /** The hour it is now on this scale; later hours are dimmed. */
  nowIndex: number
  goal: number
  /** Top of the running total's scale. */
  ceiling: number
  /** Steps with no hour, which the running total starts from. */
  unbucketed: number
  startHour: number
}) {
  const [width, setWidth] = useState(0)
  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width
    if (Math.abs(next - width) > 0.5) setWidth(next)
  }

  // The running total up to now, as points across the plot.
  const totals = useMemo(() => {
    const list: number[] = []
    let total = unbucketed
    for (const value of values) {
      total += value
      list.push(total)
    }
    return list
  }, [values, unbucketed])
  const y = (total: number) => PLOT_HEIGHT - (total / ceiling) * PLOT_HEIGHT
  const x = (index: number) => ((index + 0.5) / HOURS) * width
  const drawn = Math.min(nowIndex + 1, HOURS)
  const line = totals
    .slice(0, drawn)
    .map((total, index) => `${x(index).toFixed(2)},${y(total).toFixed(2)}`)
    .join(" ")

  // The scrub: which hour is under the finger, worked out on the UI thread.
  const scrub = useScrub(0, width, { enabled: width > 0 })
  const { x: fingerX, active } = scrub
  const hour = useDerivedValue(() =>
    width > 0 ? Math.min(HOURS - 1, Math.max(0, Math.floor((fingerX.value / width) * HOURS))) : 0,
  )
  /** The hour being read, or -1 when no finger is on the plot. */
  const picked = useDerivedValue(() => (active.value ? hour.value : -1))
  useScrubTicks(scrub, hour)
  const readouts = useMemo(
    () =>
      values.map(
        (value, index) => `${count(value)} steps · ${hourLabel(startHour + index)}–${hourLabel(startHour + index + 1)}`,
      ),
    [values, startHour],
  )
  const readout = useDerivedValue(() => readouts[hour.value] ?? "")
  // The running total's dot, on the line at the hour being read (none for hours still to come).
  const dotXs = useMemo(() => Array.from({ length: drawn }, (_, index) => ((index + 0.5) / HOURS) * width), [drawn, width])
  const dotYs = useMemo(
    () => totals.slice(0, drawn).map((total) => PLOT_HEIGHT - (total / ceiling) * PLOT_HEIGHT),
    [totals, ceiling, drawn],
  )

  // The line is wiped in from the left as the area arrives (the web's `feed-wipe-x`).
  const wipe = useGrow(0, STAGGER)
  const clipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - wipe.value) * width }] }))
  const unclipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - wipe.value) * width }] }))

  return (
    <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
      <View
        style={styles.plot}
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${
          peakIndex >= 0
            ? `Steps per hour from ${hourLabel(startHour)}. Busiest hour ${hourLabel(startHour + peakIndex)} with ${count(peak)} steps.`
            : `Steps per hour from ${hourLabel(startHour)}.`
        } Drag across to read an hour.`}
      >
        <View style={styles.bars}>
          {values.map((value, index) => (
            <HourBar
              key={index}
              index={index}
              height={value > 0 ? Math.max(0.07, value / peak) * PLOT_HEIGHT : 2}
              rest={index > nowIndex ? 0.35 : index === peakIndex ? 1 : 0.72}
              peak={index === peakIndex}
              empty={value <= 0}
              picked={picked}
            />
          ))}
        </View>

        <GoalLine bottom={`${(goal / ceiling) * 100}%`} label="Goal" />

        {width > 0 && drawn > 1 && (
          <Animated.View style={[styles.lineClip, clipStyle]} pointerEvents="none">
            <Animated.View style={unclipStyle}>
              <Svg width={width} height={PLOT_HEIGHT}>
                <Polyline
                  points={line}
                  fill="none"
                  stroke={RUNNING_LINE}
                  strokeOpacity={0.85}
                  strokeWidth={1.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </Animated.View>
          </Animated.View>
        )}

        <ScrubLine scrub={scrub} color={white(0.4)} />
        <ScrubDot scrub={scrub} index={picked} xs={dotXs} ys={dotYs} size={DOT} style={styles.dot} />
        <View pointerEvents="none" style={styles.readoutRoom}>
          <ScrubReadout scrub={scrub} text={readout} width={READOUT_WIDTH} right={width} style={styles.readoutText} />
        </View>
      </View>
    </GestureDetector>
  )
}

/**
 * One hour's bar: grows with the feed's scroll, settles to a new height when
 * the day changes, and dims or lights (with its glow) as a finger picks hours.
 * The picking is read on the UI thread, so the bars follow the finger with no
 * React render.
 */
function HourBar({
  index,
  height,
  rest,
  peak,
  empty,
  picked,
}: {
  index: number
  height: number
  /** Its opacity while no finger is on the plot. */
  rest: number
  /** The day's busiest hour: it glows while no finger is on the plot. */
  peak: boolean
  empty: boolean
  /** The hour under the finger, or -1. */
  picked: SharedValue<number>
}) {
  const reduced = useMotionReduced()
  const grow = useGrow(index, STAGGER)
  const shownHeight = useSharedValue(height)
  const shownOpacity = useSharedValue(rest)
  const glow = useSharedValue(peak && !empty ? 1 : 0)
  useEffect(() => {
    shownHeight.value = reduced ? height : withTiming(height, timing.settle)
  }, [height, reduced, shownHeight])
  // Keyed on the targets themselves, so a new day or hour (new `rest`, new peak) moves them too.
  useAnimatedReaction(
    () => {
      const now = picked.value
      return now < 0 ? rest : now === index ? 1 : rest * 0.5
    },
    (target, before) => {
      if (target === before) return
      shownOpacity.value = reduced ? target : withTiming(target, picked.value < 0 ? LIGHT_OUT : LIGHT_IN)
    },
    [index, rest, reduced],
  )
  useAnimatedReaction(
    () => {
      const now = picked.value
      return !empty && (now < 0 ? peak : now === index) ? 1 : 0
    },
    (target, before) => {
      if (target === before) return
      glow.value = reduced ? target : withTiming(target, picked.value < 0 ? LIGHT_OUT : LIGHT_IN)
    },
    [index, peak, empty, reduced],
  )
  const animated = useAnimatedStyle(() => ({
    height: shownHeight.value,
    opacity: shownOpacity.value,
    transform: [{ scaleY: Math.max(0.001, grow.value) }],
  }))
  const halo = useAnimatedStyle(() => ({ opacity: glow.value }))
  return (
    <Animated.View style={[styles.bar, animated]}>
      <Animated.View pointerEvents="none" style={[styles.barGlow, halo]} />
      {empty ? (
        <View style={[styles.barFace, styles.barNone]} />
      ) : (
        <LinearGradient colors={BAR_FACE} style={styles.barFace} />
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: READOUT_ROOM },
  bars: { ...absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  bar: { flex: 1, minWidth: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3, transformOrigin: "bottom" },
  barGlow: {
    ...absoluteFill,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    boxShadow: `0 0 12px ${wash(STEPS_COLOR, 55)}`,
  },
  barFace: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barNone: { backgroundColor: white(0.12) },
  lineClip: { ...absoluteFill, overflow: "hidden" },
  dot: { backgroundColor: RUNNING_LINE, borderWidth: 1.5, borderColor: STEPS_COLOR },
  readoutRoom: { position: "absolute", left: 0, right: 0, top: -READOUT_ROOM, height: READOUT_ROOM },
  readoutText: { fontSize: px(12) },
})
