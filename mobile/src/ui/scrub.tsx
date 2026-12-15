/**
 * Scrubbing a chart with a finger, all on the UI thread: the line under the
 * finger, the point it picks and the words that read it out move with no
 * React render at all, so nothing can hold them back a frame (see
 * settledSync). React hears nothing while a finger scrubs; a chart reads `x`
 * in its own worklets.
 *
 * A sideways drag scrubs at once; resting a finger on the plot for a moment
 * scrubs from there in any direction; a drag that starts up or down is left to
 * the feed, so a chart never traps a scroll. (The heart area's useChartScrub is
 * the same gesture, for charts that render their readout in React.)
 */
import type { ReactNode } from "react"
import { StyleSheet, TextInput, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from "react-native"
import { useCompetingGestures, usePanGesture, type ComposedGesture } from "react-native-gesture-handler"
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"

import { colors } from "~/theme"
import { haptic } from "~/ui/haptics"
import { useMotionReduced } from "~/ui/motion"
import { holdSettledSync } from "~/ui/settledSync"
import { fontFamily } from "~/ui/Text"

/** The scrub line comes in quickly under the finger and leaves a beat slower. */
const LINE_IN = { duration: 120, easing: Easing.bezier(0.16, 1, 0.3, 1) }
const LINE_OUT = { duration: 180, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }
/** Ticks closer together than this are dropped, so a fast sweep does not buzz. */
const MIN_TICK_GAP_MS = 45

export type Scrub = {
  /** Attach to the plot with a GestureDetector (touchAction="pan-y"). */
  gesture: ComposedGesture
  /** The finger's x inside the plot, held within [left, right]. */
  x: SharedValue<number>
  /** 1 while a finger is scrubbing. */
  active: SharedValue<number>
  /** `active` eased in and out: the scrub line's and readout's opacity. */
  shown: SharedValue<number>
}

/**
 * @param left, right  The span of the plot the finger can pick from, in the plot's own points.
 * @param options.enabled  False while there is nothing to read (the gesture then leaves touches alone).
 */
export function useScrub(left: number, right: number, { enabled = true }: { enabled?: boolean } = {}): Scrub {
  const x = useSharedValue(left)
  const active = useSharedValue(0)
  const lastHold = useSharedValue(0)
  const reduced = useMotionReduced()
  const shown = useDerivedValue(
    () => (reduced ? active.value : withTiming(active.value, active.value ? LINE_IN : LINE_OUT)),
    [reduced],
  )

  const move = (position: number) => {
    "worklet"
    x.value = Math.max(left, Math.min(right, position))
    if (active.value !== 1) active.value = 1
    // A moving line must not wait on React (see settledSync).
    const now = Date.now()
    if (now - lastHold.value > 100) {
      lastHold.value = now
      runOnJS(holdSettledSync)()
    }
  }
  const release = () => {
    "worklet"
    active.value = 0
  }

  // A drag that starts sideways scrubs; one that starts up or down fails and scrolls the feed.
  const drag = usePanGesture({
    enabled,
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      "worklet"
      move(event.x)
    },
    onUpdate: (event) => {
      "worklet"
      move(event.x)
    },
    onDeactivate: release,
  })
  // Resting a finger on the plot picks the moment under it; from there any drag scrubs.
  const hold = usePanGesture({
    enabled,
    activateAfterLongPress: 160,
    onActivate: (event) => {
      "worklet"
      move(event.x)
    },
    onUpdate: (event) => {
      "worklet"
      move(event.x)
    },
    onDeactivate: release,
  })
  const gesture = useCompetingGestures(drag, hold)
  return { gesture, x, active, shown }
}

/**
 * A light tick each time `key` changes while scrubbing (a new stage, a new
 * hour), at most every 45ms. `key` is read on the UI thread.
 */
export function useScrubTicks(scrub: Scrub, key: SharedValue<number>) {
  const lastAt = useSharedValue(0)
  const { active } = scrub
  useAnimatedReaction(
    () => (active.value ? key.value : -1),
    (next, previous) => {
      if (next < 0 || previous == null || previous < 0 || next === previous) return
      const now = Date.now()
      if (now - lastAt.value < MIN_TICK_GAP_MS) return
      lastAt.value = now
      runOnJS(haptic)("select")
    },
  )
}

/**
 * The point nearest the finger, read on the UI thread: an index into `xs`
 * (the points' x in the plot, left to right), or -1 when there are none.
 * It changes only as the finger crosses from one point to the next, so it
 * also keys `useScrubTicks`.
 */
export function useScrubIndex(scrub: Scrub, xs: number[]): SharedValue<number> {
  const { x } = scrub
  return useDerivedValue(() => {
    const count = xs.length
    if (count === 0) return -1
    // Left to right: find the nearest by halving.
    let lo = 0
    let hi = count - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (xs[mid] < x.value) lo = mid
      else hi = mid
    }
    return Math.abs(xs[lo] - x.value) <= Math.abs(xs[hi] - x.value) ? lo : hi
  })
}

/**
 * A dot on the picked point, at (xs[i], ys[i]) for `index` i, shown while a
 * finger scrubs. Hidden when `index` falls outside the lists (an hour still to
 * come). Give it its look (colour, rim, glow) with `style`.
 */
export function ScrubDot({
  scrub,
  index,
  xs,
  ys,
  size,
  style,
}: {
  scrub: Scrub
  index: SharedValue<number>
  xs: number[]
  ys: number[]
  size: number
  style?: StyleProp<ViewStyle>
}) {
  const { shown } = scrub
  const half = size / 2
  const place = useAnimatedStyle(() => {
    const i = index.value
    if (i < 0 || i >= xs.length || i >= ys.length) return { opacity: 0 }
    return { opacity: shown.value, transform: [{ translateX: xs[i] - half }, { translateY: ys[i] - half }] }
  })
  return <Animated.View pointerEvents="none" style={[styles.dot, { width: size, height: size }, style, place]} />
}

const AnimatedInput = Animated.createAnimatedComponent(TextInput)

/**
 * A line of text the UI thread rewrites (a scrub readout), so it keeps up with
 * the finger without a React render. Read-only and out of the way of touches;
 * `initial` is what it shows before the first rewrite.
 */
export function LiveText({
  text,
  initial,
  color,
  style,
}: {
  text: SharedValue<string>
  initial: string
  color?: SharedValue<string>
  style?: StyleProp<TextStyle>
}) {
  const props = useAnimatedProps(() => ({ text: text.value, defaultValue: text.value }) as unknown as TextInputProps)
  const tint = useAnimatedStyle(() => (color ? { color: color.value } : {}))
  return (
    <AnimatedInput
      editable={false}
      pointerEvents="none"
      caretHidden
      scrollEnabled={false}
      underlineColorAndroid="transparent"
      importantForAccessibility="no"
      accessibilityElementsHidden
      defaultValue={initial}
      animatedProps={props}
      style={[styles.live, style, tint]}
    />
  )
}

/** A scrub line's look: a 1pt hairline the height of the plot, moved by `x`. */
export function ScrubLine({ scrub, color, top = 0, bottom = 0 }: { scrub: Scrub; color: string; top?: number; bottom?: number }) {
  const { x, shown } = scrub
  const style = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateX: x.value - 0.5 }] }))
  return <Animated.View pointerEvents="none" style={[styles.line, { top, bottom, backgroundColor: color }, style]} />
}

/**
 * The readout over a plot: a line of text centred over the finger, kept inside
 * [0, right]. Lay it in a row above the plot, as wide as the plot.
 */
export function ScrubReadout({
  scrub,
  text,
  color,
  width,
  right,
  style,
}: {
  scrub: Scrub
  text: SharedValue<string>
  color?: SharedValue<string>
  /** The readout's own width: room for its longest line. */
  width: number
  /** The plot's right edge, which the readout keeps inside. */
  right: number
  style?: StyleProp<TextStyle>
}) {
  const { x, shown } = scrub
  const follow = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: Math.max(0, Math.min(right - width, x.value - width / 2)) }],
  }))
  return (
    <Animated.View pointerEvents="none" style={[styles.readout, { width }, follow]}>
      <LiveText text={text} color={color} initial="" style={[styles.readoutText, style]} />
    </Animated.View>
  )
}

/** Fades its children out while a finger scrubs (what the readout takes the place of). */
export function HideWhileScrubbing({ scrub, children, style }: { scrub: Scrub; children: ReactNode; style?: StyleProp<TextStyle> }) {
  const { shown } = scrub
  const fade = useAnimatedStyle(() => ({ opacity: 1 - shown.value }))
  return <Animated.View style={[style, fade]}>{children}</Animated.View>
}

/** Shows its children only while a finger scrubs. */
export function ShowWhileScrubbing({ scrub, children, style }: { scrub: Scrub; children: ReactNode; style?: StyleProp<TextStyle> }) {
  const { shown } = scrub
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Animated.View pointerEvents="none" style={[style, fade]}>
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  live: {
    padding: 0,
    margin: 0,
    fontFamily: fontFamily.semibold,
    color: colors.foreground,
    fontVariant: ["tabular-nums"],
  },
  line: { position: "absolute", left: 0, width: 1 },
  dot: { position: "absolute", left: 0, top: 0, borderRadius: 9999 },
  readout: { position: "absolute", left: 0, top: 0, bottom: 0, justifyContent: "center" },
  readoutText: { textAlign: "center" },
})
