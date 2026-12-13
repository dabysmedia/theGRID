/**
 * Scrubbing a chart with a finger: the native counterpart of the web app's
 * `useAxisLockedScrub` (src/components/charts/useAxisLockedScrub.tsx).
 *
 * A sideways drag, or a short hold and then a drag, scrubs; an up-or-down
 * drag is left to the feed, so the chart never traps a scroll. The finger's
 * position is tracked on the UI thread; React only hears about it when the
 * nearest point changes, with a tick each time.
 */
import { useCallback, useRef, useState } from "react"
import { runOnJS, useAnimatedReaction, useSharedValue, type SharedValue } from "react-native-reanimated"
import { useCompetingGestures, usePanGesture, type ComposedGesture } from "react-native-gesture-handler"

import { haptic } from "~/ui/haptics"

/** Ticks closer together than this are dropped, so a fast sweep does not buzz. */
const MIN_TICK_GAP_MS = 45

export type ChartScrub = {
  /** Attach to the plot with a GestureDetector. */
  gesture: ComposedGesture
  /** The finger's x inside the plot, clamped to [minX, maxX]. */
  x: SharedValue<number>
  /** 1 while a finger is scrubbing. */
  active: SharedValue<number>
  /** Index into `xs` of the point nearest the finger, or null when not scrubbing. */
  index: number | null
}

/**
 * @param xs   x of every point that can be picked, in the plot's own points.
 * @param minX Left edge the finger position is clamped to.
 * @param maxX Right edge the finger position is clamped to.
 */
export function useChartScrub(xs: number[], minX: number, maxX: number): ChartScrub {
  const x = useSharedValue(0)
  const active = useSharedValue(0)
  const [index, setIndex] = useState<number | null>(null)
  const lastTick = useRef(0)

  const report = useCallback((next: number) => {
    setIndex(next < 0 ? null : next)
    if (next < 0) return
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

  const move = (position: number) => {
    "worklet"
    x.value = Math.max(minX, Math.min(maxX, position))
    active.value = 1
  }
  const release = () => {
    "worklet"
    active.value = 0
  }

  // A drag that starts sideways scrubs; one that starts up or down fails and scrolls the feed.
  const drag = usePanGesture({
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
  })
  // Resting a finger on the plot picks the point under it; from there any drag scrubs.
  const hold = usePanGesture({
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
  })
  const gesture = useCompetingGestures(drag, hold)

  return { gesture, x, active, index }
}
