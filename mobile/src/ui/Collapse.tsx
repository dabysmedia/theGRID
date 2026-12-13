import { useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated"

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
}: {
  open: boolean
  children: ReactNode
  lazy?: boolean
  duration?: number
  style?: StyleProp<ViewStyle>
}) {
  const height = useSharedValue(0)
  const measuredRef = useRef(0)
  const [mounted, setMounted] = useState(open || !lazy)
  if (open && !mounted) setMounted(true)

  const progress = useDerivedValue(
    () => withTiming(open ? 1 : 0, { duration, easing: ease, reduceMotion: ReduceMotion.System }),
    [open, duration],
  )
  const animated = useAnimatedStyle(() => ({
    height: height.value * progress.value,
    opacity: Math.min(1, progress.value * 1.5),
  }))

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height
    if (Math.abs(next - measuredRef.current) <= 0.5) return
    const first = measuredRef.current === 0
    measuredRef.current = next
    // The first measure, or one while shut, lands at once; open content glides.
    height.value = open && !first ? withTiming(next, timing.base) : next
  }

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
