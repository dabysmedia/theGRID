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
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import { GestureDetector, usePanGesture, type PanGestureConfig } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import Svg, { Polyline } from "react-native-svg"

import { GoalLine, hourLabel, useGrow } from "~/features/hub/feed/marks"
import { sp, tint, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease, easeOut, timing, useMotionReduced } from "~/ui/motion"

import { count } from "./format"
import { RUNNING_LINE, STEPS_COLOR } from "./palette"

const HOURS = 24
const PLOT_HEIGHT = sp(24)
const STAGGER = { step: 0.028, span: 0.65 }
const BAR_FACE = [tint(STEPS_COLOR, 70), STEPS_COLOR] as const
const DOT = 7
/** The cursor and the bars' dimming: in quickly under the finger, out a beat slower. */
const CURSOR_IN = { duration: 120, easing: easeOut }
const CURSOR_OUT = { duration: 160, easing: ease }
/** The cursor stepping from one hour to the next. */
const CURSOR_STEP = { duration: 70, easing: easeOut }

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
  // Read by the gesture's handlers, which are set up once and must not be rebuilt under the finger.
  const reduced = useMotionReduced()
  const reducedRef = useRef(reduced)
  useEffect(() => {
    reducedRef.current = reduced
  }, [reduced])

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
      cursorX.value = picked.current == null || reducedRef.current ? centre : withTiming(centre, CURSOR_STEP)
      picked.current = hour
      haptic("select")
      onSelect(hour)
    },
    [cursorX, onSelect],
  )

  const release = useCallback(() => {
    if (picked.current == null) return
    picked.current = null
    cursorOn.value = reducedRef.current ? 0 : withTiming(0, CURSOR_OUT)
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
        cursorOn.value = reducedRef.current ? 1 : withTiming(1, CURSOR_IN)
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

  // The running total's dot rides the line with the cursor, fading in and out rather than popping.
  const showDot = selected != null && selected < drawn && width > 0
  const dotLeft = showDot ? x(selected) - DOT / 2 : 0
  const dotTop = showDot ? y(totals[selected] ?? 0) - DOT / 2 : 0
  const dotX = useSharedValue(0)
  const dotY = useSharedValue(0)
  const dotOn = useSharedValue(0)
  const dotShown = useRef(false)
  useEffect(() => {
    if (showDot) {
      const glide = dotShown.current && !reduced
      dotX.value = glide ? withTiming(dotLeft, CURSOR_STEP) : dotLeft
      dotY.value = glide ? withTiming(dotTop, CURSOR_STEP) : dotTop
    }
    dotOn.value = reduced ? (showDot ? 1 : 0) : withTiming(showDot ? 1 : 0, showDot ? CURSOR_IN : CURSOR_OUT)
    dotShown.current = showDot
  }, [showDot, dotLeft, dotTop, reduced, dotX, dotY, dotOn])
  const dotStyle = useAnimatedStyle(() => ({
    opacity: dotOn.value,
    transform: [{ translateX: dotX.value }, { translateY: dotY.value }],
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
              <HourBar
                key={index}
                index={index}
                height={value > 0 ? Math.max(0.07, value / peak) * PLOT_HEIGHT : 2}
                opacity={opacity}
                lit={lit && value > 0}
                empty={value <= 0}
                scrubbing={selected != null}
              />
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
        <Animated.View pointerEvents="none" style={[styles.dot, dotStyle]} />
      </View>
    </GestureDetector>
  )
}

/**
 * One hour's bar: grows with the feed's scroll, settles to a new height when
 * the day changes, and dims or lights (with its glow) as a finger picks hours.
 */
function HourBar({
  index,
  height,
  opacity,
  lit,
  empty,
  scrubbing,
}: {
  index: number
  height: number
  opacity: number
  lit: boolean
  empty: boolean
  scrubbing: boolean
}) {
  const reduced = useMotionReduced()
  const grow = useGrow(index, STAGGER)
  const shownHeight = useSharedValue(height)
  const shownOpacity = useSharedValue(opacity)
  const glow = useSharedValue(lit ? 1 : 0)
  useEffect(() => {
    shownHeight.value = reduced ? height : withTiming(height, timing.settle)
  }, [height, reduced, shownHeight])
  useEffect(() => {
    const fade = scrubbing ? CURSOR_IN : CURSOR_OUT
    shownOpacity.value = reduced ? opacity : withTiming(opacity, fade)
    glow.value = reduced ? (lit ? 1 : 0) : withTiming(lit ? 1 : 0, fade)
  }, [opacity, lit, scrubbing, reduced, shownOpacity, glow])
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
  plot: { height: PLOT_HEIGHT, marginTop: sp(5) },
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
    left: 0,
    top: 0,
    width: DOT,
    height: DOT,
    borderRadius: 9999,
    backgroundColor: RUNNING_LINE,
    borderWidth: 1.5,
    borderColor: STEPS_COLOR,
  },
})
