import { useEffect, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated"

import { motion } from "~/theme"
import { ease, timing } from "~/ui/motion"

/**
 * Grows and shrinks its content in place (the web app's `HubCollapse`).
 * The content stays mounted while shut, so opening again never respawns it;
 * pass `lazy` to hold off mounting until the first open. While open, content
 * that changes height (a list gaining a row, a month with an extra week)
 * glides to its new size instead of jumping.
 */
export function Collapse({
  open,
  children,
  lazy = false,
  duration = motion.section,
  style,
  hold,
}: {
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
  hold?: { shut: SharedValue<number>; height: SharedValue<number> } | null
}) {
  const height = useSharedValue(0)
  const measuredRef = useRef(0)
  const [mounted, setMounted] = useState(open || !lazy)
  if (open && !mounted) setMounted(true)

  const progress = useDerivedValue(
    () => withTiming(open ? 1 : 0, { duration, easing: ease, reduceMotion: ReduceMotion.System }),
    [open, duration],
  )
  const shut = hold?.shut
  const animated = useAnimatedStyle(() => {
    const shown = shut && shut.value ? 0 : progress.value
    return { height: height.value * shown, opacity: Math.min(1, shown * 1.5) }
  })

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height
    if (Math.abs(next - measuredRef.current) <= 0.5) return
    const previous = measuredRef.current
    const first = previous === 0
    measuredRef.current = next
    if (hold) hold.height.value += next - previous
    // The first measure, or one while shut, lands at once; open content glides.
    height.value = open && !first ? withTiming(next, timing.base) : next
  }

  // Gone, its height no longer counts toward the area's.
  useEffect(
    () => () => {
      if (hold) hold.height.value -= measuredRef.current
    },
    [hold],
  )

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

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  measure: { position: "absolute", left: 0, right: 0, top: 0 },
})
