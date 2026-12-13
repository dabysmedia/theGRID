/**
 * Horizontal chart scrub: drag sideways across a plot to read a point, lift to
 * clear. The native counterpart of the web app's `useAxisLockedScrub`. The
 * plot only claims the touch once it moves sideways, so a vertical drag that
 * starts on a chart still scrolls the feed.
 */
import { useEffect, useRef, useState } from "react"
import { PanResponder, type GestureResponderHandlers, type LayoutChangeEvent } from "react-native"

import { haptic } from "~/ui/haptics"

const CLAIM_DISTANCE = 6

export function useScrub({ onScrub, onClear }: { onScrub: (ratio: number) => void; onClear: () => void }): {
  /** Spread on a childless view laid over the plot. */
  hit: GestureResponderHandlers & { onLayout: (event: LayoutChangeEvent) => void }
} {
  const latest = useRef({ onScrub, onClear })
  useEffect(() => {
    latest.current = { onScrub, onClear }
  })

  const [hit] = useState(() => {
    let width = 0
    let left = 0
    const ratioAt = (pageX: number) => (width > 0 ? Math.max(0, Math.min(1, (pageX - left) / width)) : 0)
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > CLAIM_DISTANCE && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderGrant: (event) => {
        // The hit view has no children, so locationX is measured from its left edge.
        left = event.nativeEvent.pageX - event.nativeEvent.locationX
        haptic("select")
        latest.current.onScrub(ratioAt(event.nativeEvent.pageX))
      },
      onPanResponderMove: (event) => latest.current.onScrub(ratioAt(event.nativeEvent.pageX)),
      onPanResponderRelease: () => latest.current.onClear(),
      onPanResponderTerminate: () => latest.current.onClear(),
      // Once scrubbing, the feed must not take the gesture back.
      onPanResponderTerminationRequest: () => false,
    })
    return {
      ...responder.panHandlers,
      onLayout: (event: LayoutChangeEvent) => {
        width = event.nativeEvent.layout.width
      },
    }
  })

  return { hit }
}
