/**
 * Scrubbing a chart with a finger: the native counterpart of the web app's
 * `useAxisLockedScrub` (src/components/charts/useAxisLockedScrub.tsx).
 *
 * A sideways drag, or a short hold and then a drag, scrubs; an up-or-down
 * drag is left to the feed, so the chart never traps a scroll. The finger's
 * position is tracked on the UI thread; React only hears about it when the
 * nearest point changes, with a tick each time.
 *
 * With `onTap`, a quick tap (no drag) picks the point under it too. That tap
 * belongs to the chart: a card around it that opens on a tap does not hear it.
 * Without it, a tap passes through to whatever holds the chart.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import {
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
  type ComposedGesture,
  type PanGestureConfig,
  type TapGestureConfig,
} from "react-native-gesture-handler"

import { haptic } from "~/ui/haptics"
import { useMotionReduced } from "~/ui/motion"

/** Ticks closer together than this are dropped, so a fast sweep does not buzz. */
const MIN_TICK_GAP_MS = 45
/** The scrub line comes in quickly under the finger and leaves a beat slower. */
const LINE_IN = { duration: 120, easing: Easing.bezier(0.16, 1, 0.3, 1) }
const LINE_OUT = { duration: 160, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }

export type ChartScrub = {
  /** Attach to the plot with a GestureDetector. */
  gesture: ComposedGesture
  /** The finger's x inside the plot, clamped to [minX, maxX]. */
  x: SharedValue<number>
  /** 1 while a finger is scrubbing. */
  active: SharedValue<number>
  /** `active` eased in and out: drive the scrub line's opacity with this. */
  shown: SharedValue<number>
  /** Index into `xs` of the point nearest the finger, or null when not scrubbing. */
  index: number | null
}

/** Index into `xs` of the x nearest `position`, or -1 when there are none. */
function nearest(xs: number[], position: number): number {
  let best = -1
  let bestDistance = Infinity
  for (let i = 0; i < xs.length; i++) {
    const distance = Math.abs(xs[i] - position)
    if (distance < bestDistance) {
      best = i
      bestDistance = distance
    }
  }
  return best
}

/**
 * @param xs   x of every point that can be picked, in the plot's own points.
 * @param minX Left edge the finger position is clamped to.
 * @param maxX Right edge the finger position is clamped to.
 * @param options.onPick Each point a finger lands on while scrubbing, in order (to keep the last one picked).
 * @param options.onTap  A quick tap's point; with it the chart takes its taps (see above).
 */
export function useChartScrub(
  xs: number[],
  minX: number,
  maxX: number,
  { onPick, onTap }: { onPick?: (index: number) => void; onTap?: (index: number) => void } = {},
): ChartScrub {
  const x = useSharedValue(0)
  const active = useSharedValue(0)
  const [index, setIndex] = useState<number | null>(null)
  const lastTick = useRef(0)
  // Read by callbacks the gestures keep, so a new render never reconfigures them under the finger.
  const latest = useRef({ xs, onPick, onTap })
  useEffect(() => {
    latest.current = { xs, onPick, onTap }
  })
  const reduced = useMotionReduced()
  const shown = useDerivedValue(
    () => (reduced ? active.value : withTiming(active.value, active.value ? LINE_IN : LINE_OUT)),
    [reduced],
  )

  const report = useCallback((next: number) => {
    setIndex(next < 0 ? null : next)
    if (next < 0) return
    latest.current.onPick?.(next)
    const now = Date.now()
    if (now - lastTick.current < MIN_TICK_GAP_MS) return
    lastTick.current = now
    haptic("select")
  }, [])

  useAnimatedReaction(
    () => {
      if (!active.value) return -1
      let best = -1
      let bestDistance = Infinity
      for (let i = 0; i < xs.length; i++) {
        const distance = Math.abs(xs[i] - x.value)
        if (distance < bestDistance) {
          best = i
          bestDistance = distance
        }
      }
      return best
    },
    (next, previous) => {
      if (next !== previous) runOnJS(report)(next)
    },
    [xs],
  )

  // A tap that never became a drag or a hold picks the point under it.
  const tapAt = useCallback((position: number) => {
    const { xs: points, onTap: tapped } = latest.current
    const picked = nearest(points, position)
    if (picked < 0 || !tapped) return
    haptic("select")
    tapped(picked)
  }, [])
  const tappable = onTap != null

  // The configs are kept while the plot's span stays the same: the chart re-renders
  // each time the finger reaches a new point, and a new config would set the
  // gestures up again under the finger.
  const configs = useMemo(() => {
    const move = (position: number) => {
      "worklet"
      x.value = Math.max(minX, Math.min(maxX, position))
      if (active.value !== 1) active.value = 1
    }
    const release = () => {
      "worklet"
      active.value = 0
    }
    // A drag that starts sideways scrubs; one that starts up or down fails and scrolls the feed.
    const drag: PanGestureConfig = {
      activeOffsetX: [-8, 8],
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
    }
    // Resting a finger on the plot picks the point under it; from there any drag scrubs.
    const hold: PanGestureConfig = {
      activateAfterLongPress: 180,
      onActivate: (event) => {
        "worklet"
        move(event.x)
      },
      onUpdate: (event) => {
        "worklet"
        move(event.x)
      },
      onDeactivate: release,
    }
    const tap: TapGestureConfig = {
      enabled: tappable,
      onActivate: (event) => {
        "worklet"
        runOnJS(tapAt)(event.x)
      },
    }
    return { drag, hold, tap }
  }, [minX, maxX, x, active, tappable, tapAt])
  const drag = usePanGesture(configs.drag)
  const hold = usePanGesture(configs.hold)
  const tap = useTapGesture(configs.tap)
  const gesture = useCompetingGestures(tap, drag, hold)

  return { gesture, x, active, shown, index }
}
