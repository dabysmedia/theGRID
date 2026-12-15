import type { ReactNode } from "react"
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

import { motion } from "~/theme"
import { haptic } from "~/ui/haptics"
import { useTimedValue } from "~/ui/motion"

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

const DIM = { duration: motion.fast }

type Props = Omit<PressableProps, "style" | "children"> & {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  /** Feedback on press; `false` for none. Default: a selection tick. */
  feedback?: "select" | "light" | "medium" | false
  /** How far the surface sinks when pressed (the web app's `.ui-press` is 0.985). */
  pressedScale?: number
  /** Dim while pressed, for surfaces with no fill of their own. */
  pressedOpacity?: number
}

/**
 * Every tappable surface: sinks slightly under the finger and ticks, like the
 * web app's `.ui-press`. Always give it an `accessibilityLabel` when its content
 * is not text, and keep the touch target at least 44pt (use `hitSlop` if smaller).
 */
export function Press({
  children,
  style,
  feedback = "select",
  pressedScale = 0.975,
  pressedOpacity = 1,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}: Props) {
  const pressed = useSharedValue(0)
  // Disabling dims the surface gently rather than in one step (a Save that turns into "Saving…").
  const dim = useTimedValue(disabled ? 0.5 : 1, DIM)
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - pressed.value * (1 - pressedScale) }],
    opacity: dim.value * (1 - pressed.value * (1 - pressedOpacity)),
  }))
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        pressed.value = withTiming(1, { duration: motion.press })
        onPressIn?.(event)
      }}
      onPressOut={(event) => {
        pressed.value = withTiming(0, { duration: motion.fast })
        onPressOut?.(event)
      }}
      onPress={(event) => {
        if (feedback) haptic(feedback)
        onPress?.(event)
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  )
}
