/**
 * The day's steps hour by hour: a bar per hour, the dashed goal line and the
 * running total drawn over them. Port of the chart inside `StepsDetail` in
 * src/components/hub/HubFeedDetails.tsx; the marks grow as the area scrolls in.
 *
 * Dragging sideways across the plot picks an hour (a tick as it changes) and
 * hands it to the card to read out. Only a sideways drag starts it and a
 * vertical one gives up at once, so the feed still scrolls from on top of the
 * chart: the native counterpart of the web's `useAxisLockedScrub`.
 */
import { LinearGradient } from "expo-linear-gradient"
import { useCallback, useMemo, useRef, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import { GestureDetector, usePanGesture, type PanGestureConfig } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import Svg, { Polyline } from "react-native-svg"

import { GoalLine, GrowY, hourLabel, useGrow } from "~/features/hub/feed/marks"
import { sp, tint, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"

import { count } from "./format"
import { RUNNING_LINE, STEPS_COLOR } from "./palette"

const HOURS = 24
const PLOT_HEIGHT = sp(24)
const STAGGER = { step: 0.028, span: 0.65 }
const BAR_FACE = [tint(STEPS_COLOR, 70), STEPS_COLOR] as const
const DOT = 7

export function HourlyChart({
  values,
  peak,
  peakIndex,
  nowIndex,
  goal,
  ceiling,
  unbucketed,
  startHour,
  selected,
  onSelect,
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
  /** The hour being read, while a finger is on the plot. */
  selected: number | null
  onSelect: (hour: number | null) => void
}) {
  const [width, setWidth] = useState(0)
  const widthRef = useRef(0)
  const picked = useRef<number | null>(null)
  const cursorX = useSharedValue(0)
  const cursorOn = useSharedValue(0)

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width
    widthRef.current = next
    if (Math.abs(next - width) > 0.5) setWidth(next)
  }

  const pick = useCallback(
    (x: number) => {
      const plot = widthRef.current
      if (plot <= 0) return
      const hour = Math.max(0, Math.min(HOURS - 1, Math.floor((x / plot) * HOURS)))
      if (hour === picked.current) return
      const centre = ((hour + 0.5) / HOURS) * plot
      // The first hour lands under the finger; after that the cursor steps between hours.
      cursorX.value = picked.current == null ? centre : withTiming(centre, { duration: 70 })
      picked.current = hour
      haptic("select")
      onSelect(hour)
    },
    [cursorX, onSelect],
  )

  const release = useCallback(() => {
    if (picked.current == null) return
    picked.current = null
    cursorOn.value = withTiming(0, { duration: 160 })
    onSelect(null)
  }, [cursorOn, onSelect])

  // One config for the life of the chart: the card re-renders on every hour
  // picked, and the gesture must not be reconfigured under the finger.
  const config = useMemo<PanGestureConfig>(
    () => ({
      // Sideways starts the scrub; a vertical drag fails it, and the feed scrolls.
      activeOffsetX: [-6, 6],
      failOffsetY: [-12, 12],
      runOnJS: true,
      onActivate: (event) => {
        cursorOn.value = withTiming(1, { duration: 120 })
        pick(event.x)
      },
      onUpdate: (event) => pick(event.x),
      onFinalize: release,
    }),
    [cursorOn, pick, release],
  )
  const scrub = usePanGesture(config)

  // The running total up to now, as points across the plot.
  const totals: number[] = []
  values.reduce((total, value) => {
    const next = total + value
    totals.push(next)
    return next
  }, unbucketed)
  const y = (total: number) => PLOT_HEIGHT - (total / ceiling) * PLOT_HEIGHT
  const x = (index: number) => ((index + 0.5) / HOURS) * width
  const line = totals
    .slice(0, nowIndex + 1)
    .map((total, index) => `${x(index).toFixed(2)},${y(total).toFixed(2)}`)
    .join(" ")
  const drawn = Math.min(nowIndex + 1, HOURS)

  // The line is wiped in from the left as the area arrives (the web's `feed-wipe-x`).
  const wipe = useGrow(0, STAGGER)
  const clipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - wipe.value) * width }] }))
  const unclipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - wipe.value) * width }] }))

  const cursorStyle = useAnimatedStyle(() => ({
    opacity: cursorOn.value,
    transform: [{ translateX: cursorX.value }],
  }))

  return (
    <GestureDetector gesture={scrub}>
      <View
        style={styles.plot}
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          peakIndex >= 0
            ? `Steps per hour from ${hourLabel(startHour)}. Busiest hour ${hourLabel(startHour + peakIndex)} with ${count(peak)} steps.`
            : `Steps per hour from ${hourLabel(startHour)}.`
        }
      >
        <View style={styles.bars}>
          {values.map((value, index) => {
            const rest = index > nowIndex ? 0.35 : index === peakIndex ? 1 : 0.72
            const opacity = selected == null ? rest : index === selected ? 1 : rest * 0.5
            const lit = selected == null ? index === peakIndex : index === selected
            return (
              <GrowY
                key={index}
                index={index}
                {...STAGGER}
                style={[
                  styles.bar,
                  { height: value > 0 ? Math.max(0.07, value / peak) * PLOT_HEIGHT : 2, opacity },
                  lit && value > 0 && styles.barLit,
                ]}
              >
                {value > 0 ? (
                  <LinearGradient colors={BAR_FACE} style={styles.barFace} />
                ) : (
                  <View style={[styles.barFace, styles.barNone]} />
                )}
              </GrowY>
            )
          })}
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

        <Animated.View style={[styles.cursor, cursorStyle]} pointerEvents="none" />
        {selected != null && selected < drawn && width > 0 && (
          <View
            pointerEvents="none"
            style={[styles.dot, { left: x(selected) - DOT / 2, top: y(totals[selected] ?? 0) - DOT / 2 }]}
          />
        )}
      </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: sp(5) },
  bars: { ...absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  bar: { flex: 1, minWidth: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barLit: { boxShadow: `0 0 12px ${wash(STEPS_COLOR, 55)}` },
  barFace: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barNone: { backgroundColor: white(0.12) },
  lineClip: { ...absoluteFill, overflow: "hidden" },
  cursor: {
    position: "absolute",
    top: -sp(1),
    bottom: 0,
    left: -0.5,
    width: 1,
    backgroundColor: white(0.4),
  },
  dot: {
    position: "absolute",
    width: DOT,
    height: DOT,
    borderRadius: 9999,
    backgroundColor: RUNNING_LINE,
    borderWidth: 1.5,
    borderColor: STEPS_COLOR,
  },
})
