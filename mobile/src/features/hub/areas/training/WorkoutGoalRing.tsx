/**
 * The Training header's instrument: sessions done against the week / rotation
 * goal, a tick once the goal is met. Port of `WeekWorkoutGoalRing` (size "md")
 * in the web app's src/components/WeekWorkoutGoalRing.tsx.
 *
 * Motion: the arc draws itself in (the web's `draw-ring`, 0.92s after 90ms).
 * When the count changes the web redraws the arc from empty; here it glides
 * on from where it was, and the count settles in (or gives way to the tick)
 * instead of swapping.
 */
import { Check } from "lucide-react-native"
import { useEffect, useId } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from "react-native-svg"

import { Settle } from "~/features/hub/areas/water/motion"
import { colors, mutedFg, rem, sp, tint } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Swap } from "~/ui/Swap"

import { T } from "./Text"

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

const VIEW_BOX = 76
const STROKE = 4.25
const RADIUS = (VIEW_BOX - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

export function WorkoutGoalRing({
  count,
  goal,
  color,
  size,
}: {
  count: number
  goal: number
  color: string
  /** Diameter of the box in points (the web's `--hub-protocol-glyph`). */
  size: number
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "")
  const capped = Math.min(Math.max(count, 0), goal)
  const met = count >= goal
  const pct = goal > 0 ? capped / goal : 0

  // The web arc draws itself in over 0.92s (`.hub-progress-ring-arc`).
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withDelay(
      90,
      withTiming(pct, { duration: 920, easing: Easing.bezier(0.22, 0.7, 0.18, 1), reduceMotion: ReduceMotion.System }),
      ReduceMotion.System,
    )
  }, [pct, progress])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - progress.value) }))

  const glow = size * 1.5
  const svgSize = size * 0.9

  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={met ? `Goal met: ${count} of ${goal} sessions` : `${capped} of ${goal} sessions`}
    >
      {/* The soft halo behind the ring (a blurred radial wash on the web). */}
      <Svg
        width={glow}
        height={glow}
        style={[styles.glow, { left: (size - glow) / 2, top: (size - glow) / 2 }]}
        pointerEvents="none"
      >
        <Defs>
          <RadialGradient id={`${uid}glow`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.21} />
            <Stop offset="0.45" stopColor={color} stopOpacity={0.07} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill={`url(#${uid}glow)`} />
      </Svg>

      <Svg width={svgSize} height={svgSize} viewBox={`0 0 ${VIEW_BOX} ${VIEW_BOX}`} style={styles.rotated}>
        <Defs>
          <LinearGradient id={`${uid}arc`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={tint(color, 48)} />
            <Stop offset="0.45" stopColor={color} />
            <Stop offset="1" stopColor={color} stopOpacity={0.85} />
          </LinearGradient>
        </Defs>
        <Circle
          cx={VIEW_BOX / 2}
          cy={VIEW_BOX / 2}
          r={RADIUS}
          fill="none"
          stroke={mutedFg(0.25)}
          strokeWidth={STROKE}
        />
        <AnimatedCircle
          cx={VIEW_BOX / 2}
          cy={VIEW_BOX / 2}
          r={RADIUS}
          fill="none"
          stroke={`url(#${uid}arc)`}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          animatedProps={arc}
          // Nothing done: no arc at all, rather than the round cap's dot.
          opacity={pct > 0 ? 1 : 0}
        />
      </Svg>

      <View style={styles.center} pointerEvents="none">
        <Swap swapKey={met}>
          {met ? (
            <Check size={sp(7)} color={color} strokeWidth={2.75} />
          ) : (
            <Settle value={`${capped}/${goal}`} rise={3}>
              <T size={rem(1.2)} w="bold" tabular c={colors.foreground} style={styles.count} maxFontSizeMultiplier={1}>
                {capped}/{goal}
              </T>
            </Settle>
          )}
        </Swap>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute" },
  rotated: { transform: [{ rotate: "-90deg" }] },
  center: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  count: { lineHeight: rem(1.2), letterSpacing: rem(1.2) * -0.025 },
})
