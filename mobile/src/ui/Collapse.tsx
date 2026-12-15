import { useEffect, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated"

import { motion } from "~/theme"
import { ease, timing, useTimedValue } from "~/ui/motion"

type Hold = { shut: SharedValue<number>; height: SharedValue<number> }

type CollapseProps = {
  open: boolean
  children: ReactNode
  lazy?: boolean
  duration?: number
  style?: StyleProp<ViewStyle>
  /**
   * For a feed area's full view (FeedMoreCollapse): the content's height is
   * added to `height` (an area may fold several pieces, which add up), and
   * while `shut` is 1 it is shut at once, with no glide.
   */
  hold?: Hold | null
}

/**
 * Grows and shrinks its content in place (the web app's `HubCollapse`).
 * The content stays mounted while shut, so opening again never respawns it;
 * pass `lazy` to hold off mounting until the first open. While open, content
 * that changes height (a list gaining a row, a month with an extra week)
 * glides to its new size instead of jumping.
 */
export function Collapse({ open, children, lazy = false, duration = motion.section, style, hold }: CollapseProps) {
  const mounted = useMountedOnOpen(open, lazy)
  const progress = useTimedValue(open ? 1 : 0, { duration, easing: ease, reduceMotion: ReduceMotion.System })
  const { height, onLayout } = useMeasuredHeight(open, hold, true)
  const shut = hold?.shut
  const animated = useAnimatedStyle(() => {
    const shown = shut && shut.value ? 0 : progress.value
    return { height: height.value * shown, opacity: Math.min(1, shown * 1.5) }
  })

  return (
    <Animated.View
      style={[styles.clip, animated, style]}
      pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      {/* Measured at its natural height regardless of the clip above. */}
      <View style={styles.measure} onLayout={onLayout}>
        {mounted ? children : null}
      </View>
    </Animated.View>
  )
}

/**
 * A Collapse whose content, once fully open, takes its own height, as if
 * there were no collapse around it: what grows inside it (a card opening its
 * month) is never cut off while the collapse catches up. For rows that fold
 * among rows that stay (the crew's cards past the first two): every row is
 * one of these, the ones that stay simply always open, so a row can trade
 * places with another (a member changing rank) and only its `open` changes,
 * instead of it being built again in another list.
 */
export function FitCollapse({ open, children, lazy = false, duration = motion.section, style, hold }: CollapseProps) {
  const mounted = useMountedOnOpen(open, lazy)
  const progress = useTimedValue(open ? 1 : 0, { duration, easing: ease, reduceMotion: ReduceMotion.System })
  // Open, the content is already at its own height: nothing to glide.
  const { height, onLayout } = useMeasuredHeight(open, hold, false)
  const shut = hold?.shut
  // Both sides switch in the same frame, on the UI thread: the content goes
  // into the flow just as the clip lets go of its height (and of the clip
  // itself, so an open row is laid out like a plain one), and back, so
  // nothing jumps either way.
  const animated = useAnimatedStyle(() => {
    const shown = shut && shut.value ? 0 : progress.value
    if (shown >= 1) return { height: "auto", opacity: 1, overflow: "visible" }
    return { height: height.value * shown, opacity: Math.min(1, shown * 1.5), overflow: "hidden" }
  })
  const inner = useAnimatedStyle(() => {
    const shown = shut && shut.value ? 0 : progress.value
    return { position: shown >= 1 ? "relative" : "absolute" }
  })

  return (
    <Animated.View
      style={[styles.clip, animated, style]}
      pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      <Animated.View style={[styles.measure, inner]} onLayout={onLayout}>
        {mounted ? children : null}
      </Animated.View>
    </Animated.View>
  )
}

/** Mounted from the start, or (lazy) from the first open; then for good. */
function useMountedOnOpen(open: boolean, lazy: boolean): boolean {
  const [mounted, setMounted] = useState(open || !lazy)
  if (open && !mounted) setMounted(true)
  return mounted
}

/**
 * The content's natural height, for the clip to open to, counted in the
 * area's hold while there is one. The hold can change (a row that stops
 * folding stops counting), so the height moves with it.
 */
function useMeasuredHeight(open: boolean, hold: Hold | null | undefined, glide: boolean) {
  const height = useSharedValue(0)
  const measuredRef = useRef(0)
  /** The hold the measured height is counted in. */
  const heldIn = useRef<Hold | null>(null)

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height
    if (Math.abs(next - measuredRef.current) <= 0.5) return
    const previous = measuredRef.current
    const first = previous === 0
    measuredRef.current = next
    if (heldIn.current) heldIn.current.height.value += next - previous
    // The first measure, or one while shut, lands at once; open content glides.
    height.value = open && !first && glide ? withTiming(next, timing.base) : next
  }

  useEffect(() => {
    const target = hold ?? null
    const previous = heldIn.current
    if (previous === target) return
    if (previous) previous.height.value -= measuredRef.current
    if (target) target.height.value += measuredRef.current
    heldIn.current = target
  }, [hold])
  // Gone, its height no longer counts toward the area's.
  useEffect(
    () => () => {
      if (heldIn.current) heldIn.current.height.value -= measuredRef.current
      heldIn.current = null
    },
    [],
  )

  return { height, onLayout }
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  measure: { position: "absolute", left: 0, right: 0, top: 0 },
})
