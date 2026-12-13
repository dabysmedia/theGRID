/**
 * The Sleep full view's entrance motion: each part plays once when it mounts,
 * on its own delay (the web's `.sleep-focus-reveal`), and a placeholder that
 * breathes while the night loads.
 */
import { useEffect, type ReactNode } from "react"
import type { StyleProp, ViewStyle } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
} from "react-native-reanimated"

import { useMotionReduced } from "~/ui/motion"

/** The web app's cubic-bezier(0.22, 0.7, 0.18, 1): quick out, long settle. */
export const EASE_OUT = Easing.bezier(0.22, 0.7, 0.18, 1)
const EASE_STANDARD = Easing.bezier(0.4, 0, 0.2, 1)

/** 0 → 1 once after mount (straight to 1 when the system asks for less motion). */
export function useEntry({
  delay = 0,
  duration,
  easing = EASE_OUT,
}: {
  delay?: number
  duration: number
  easing?: EasingFunction | EasingFunctionFactory
}): SharedValue<number> {
  const reduced = useMotionReduced()
  const t = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    t.value = reduced ? 1 : withDelay(delay, withTiming(1, { duration, easing }))
    // Plays once on mount; later changes to the timing are ignored on purpose.
  }, [])
  return t
}

/** Fades in while rising 12pt (`.sleep-focus-reveal`). `delay` is in milliseconds, as on the web. */
export function Reveal({
  delay = 0,
  children,
  style,
}: {
  delay?: number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const t = useEntry({ delay, duration: 900, easing: EASE_STANDARD })
  const animated = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ translateY: (1 - t.value) * 12 }, { scale: 0.99 + t.value * 0.01 }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** A placeholder block that breathes while data loads (Tailwind's `animate-pulse`). */
export function Pulse({ style }: { style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced()
  const t = useSharedValue(1)
  useEffect(() => {
    if (reduced) {
      // Stops a breath already under way, at full strength.
      t.value = 1
      return
    }
    t.value = withRepeat(
      withSequence(
        withTiming(0.5, { duration: 1000, easing: EASE_STANDARD }),
        withTiming(1, { duration: 1000, easing: EASE_STANDARD }),
      ),
      -1,
    )
  }, [reduced, t])
  const animated = useAnimatedStyle(() => ({ opacity: t.value }))
  return <Animated.View style={[style, animated]} />
}
