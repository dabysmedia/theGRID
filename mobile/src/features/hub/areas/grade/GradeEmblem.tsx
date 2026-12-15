/**
 * The grade as an instrument: the letter in the middle, the day's XP as the arc
 * around it. Port of `GradeEmblem` in HubGradeHero.tsx. An S wears the rainbow;
 * a full S ring turns, as on the web.
 */
import { useEffect, useId } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Stop } from "react-native-svg"

import type { DailyGrade } from "@/lib/grid-progress"

import { ValueChange } from "~/features/hub/areas/grade/parts"
import { alpha, colors, mutedFg, rem, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/features/hub/areas/grade/Text"
import { kellySlab } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

const RADIUS = 50
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
/** The dial's tick colour (oklch(0.6 0.02 250)). */
const TICK = "#7c8591"
export const EMBLEM_SIZE = rem(6.5)
/** The S ring's rainbow, corner to corner. */
const RAINBOW_STOPS = [
  { offset: 0, color: "#f43f5e", opacity: 1 },
  { offset: 0.25, color: "#facc15", opacity: 1 },
  { offset: 0.5, color: "#22c55e", opacity: 1 },
  { offset: 0.75, color: "#22d3ee", opacity: 1 },
  { offset: 1, color: "#d946ef", opacity: 1 },
]

export function GradeEmblem({
  grade,
  fraction,
  color,
}: {
  grade: DailyGrade | null
  /** XP earned over the day's maximum, 0–1. */
  fraction: number
  color: string
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const filled = Math.min(1, Math.max(0, fraction))
  const rainbow = grade === "S"
  const reduced = useMotionReduced()

  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withTiming(filled, { duration: reduced ? 0 : 1100, easing: Easing.bezier(0.22, 0.7, 0.18, 1) })
  }, [filled, reduced, progress])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - progress.value) }))

  // A full S ring turns once every four seconds.
  const spinning = rainbow && filled >= 0.999 && !reduced
  const turn = useSharedValue(0)
  useEffect(() => {
    if (!spinning) {
      cancelAnimation(turn)
      turn.value = 0
      return
    }
    turn.value = withRepeat(withTiming(1, { duration: 4000, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(turn)
  }, [spinning, turn])
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360 - 90}deg` }] }))

  return (
    <View
      style={styles.emblem}
      accessible
      accessibilityRole="image"
      accessibilityLabel={grade ? `Grade ${grade}` : "No grade yet"}
    >
      {/* Dial: the glow behind the letter, the ticks and the empty track. */}
      <Svg width={EMBLEM_SIZE} height={EMBLEM_SIZE} viewBox="0 0 120 120" style={styles.layer}>
        <Defs>
          <RadialGradient id={`glow${id}`} cx="60" cy="60" r="61.1" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={color} stopOpacity={0.26} />
            <Stop offset="0.7" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={60} cy={60} r={43.2} fill={`url(#glow${id})`} />
        {Array.from({ length: 40 }, (_, i) => {
          const major = i % 5 === 0
          return (
            <Line
              key={i}
              x1={60}
              y1={2}
              x2={60}
              y2={major ? 6.5 : 4.5}
              stroke={TICK}
              strokeWidth={major ? 1 : 0.6}
              opacity={major ? 0.5 : 0.25}
              transform={`rotate(${i * 9} 60 60)`}
            />
          )
        })}
        <Circle cx={60} cy={60} r={RADIUS} fill="none" stroke={white(0.07)} strokeWidth={7} />
      </Svg>

      {/* The XP arc, starting at twelve o'clock. */}
      <Animated.View style={[styles.layer, spin]}>
        <Svg width={EMBLEM_SIZE} height={EMBLEM_SIZE} viewBox="0 0 120 120">
          <Defs>
            <LinearGradient id={`arc${id}`} x1="0" y1="0" x2="1" y2="1">
              {/* Stops must be the gradient's direct children. */}
              {(rainbow ? RAINBOW_STOPS : [
                { offset: 0, color, opacity: 1 },
                { offset: 1, color, opacity: 0.55 },
              ]).map((stop) => (
                <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} stopOpacity={stop.opacity} />
              ))}
            </LinearGradient>
          </Defs>
          {/* The arc's glow: two wide, faint passes under it. */}
          <AnimatedCircle
            cx={60}
            cy={60}
            r={RADIUS}
            fill="none"
            stroke={color}
            strokeOpacity={0.09}
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={arc}
          />
          <AnimatedCircle
            cx={60}
            cy={60}
            r={RADIUS}
            fill="none"
            stroke={color}
            strokeOpacity={0.13}
            strokeWidth={10.5}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={arc}
          />
          <AnimatedCircle
            cx={60}
            cy={60}
            r={RADIUS}
            fill="none"
            stroke={`url(#arc${id})`}
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={arc}
          />
        </Svg>
      </Animated.View>

      <View style={styles.letterWrap} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <ValueChange value={grade ?? "none"}>
          <T
            size={rem(3.4)}
            c={!grade ? mutedFg(0.4) : rainbow ? colors.white : color}
            style={[
              styles.letter,
              !grade
                ? null
                : rainbow
                  ? styles.letterS
                  : { textShadowColor: alpha(color, 0.55), textShadowRadius: 22 },
            ]}
          >
            {grade ?? "–"}
          </T>
        </ValueChange>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  emblem: { width: EMBLEM_SIZE, height: EMBLEM_SIZE },
  layer: { position: "absolute", left: 0, top: 0, width: EMBLEM_SIZE, height: EMBLEM_SIZE },
  letterWrap: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  letter: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: rem(3.4), textAlign: "center" },
  letterS: { textShadowColor: "rgba(255, 255, 255, 0.45)", textShadowRadius: 16 },
})
