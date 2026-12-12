import { useState, type ReactNode } from "react"
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"

import { motion } from "~/theme"

/**
 * Grows and shrinks its content in place (the web app's `HubCollapse`).
 * The content stays mounted while shut, so opening again never respawns it;
 * pass `lazy` to hold off mounting until the first open.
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
  const [height, setHeight] = useState(0)
  const [mounted, setMounted] = useState(open || !lazy)
  if (open && !mounted) setMounted(true)

  const progress = useDerivedValue(
    () => withTiming(open ? 1 : 0, { duration, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }),
    [open, duration],
  )
  const animated = useAnimatedStyle(() => ({
    height: height * progress.value,
    opacity: Math.min(1, progress.value * 1.5),
  }))

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.height
    if (Math.abs(next - height) > 0.5) setHeight(next)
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
