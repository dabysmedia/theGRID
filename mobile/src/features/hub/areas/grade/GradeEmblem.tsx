/**
 * The grade as an instrument: the letter in the middle, the day's XP as the arc
 * around it. A full S ring turns slowly.
 */
import { useEffect, useId } from "react"
import { Dimensions, StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Path, LinearGradient, RadialGradient, Stop } from "react-native-svg"

import type { DailyGrade } from "@/lib/grid-progress"

import { ValueChange } from "~/features/hub/areas/grade/parts"
import { alpha, mutedFg, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/features/hub/areas/grade/Text"
import { kellySlab } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

const RADIUS = 50
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
export const EMBLEM_SIZE = Math.min(104, Math.round(Dimensions.get("window").width * 0.25))
const LETTER_SIZE = Math.round(EMBLEM_SIZE * 0.53)
const S_STOPS = [
  { offset: 0, color: "#f9ffb0", opacity: 1 },
  { offset: 0.45, color: "#e3ed19", opacity: 1 },
  { offset: 0.75, color: "#bfe342", opacity: 1 },
  { offset: 1, color: "#61d5ab", opacity: 1 },
]

// Batch the 72 graduations into two static paths.
function ticks(major: boolean) {
  const marks = []
  for (let i = 0; i < 72; i++) {
    if ((i % 6 === 0) !== major) continue
    const angle = (i * Math.PI) / 36
    const point = (r: number) => [60 + r * Math.cos(angle), 60 + r * Math.sin(angle)].map((n) => n.toFixed(2)).join(" ")
    marks.push("M" + point(major ? 59 : 57) + "L" + point(54))
  }
  return marks.join(" ")
}
const MAJOR = ticks(true)
const MINOR = ticks(false)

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
  const isS = grade === "S"
  const reduced = useMotionReduced()

  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withTiming(filled, { duration: reduced ? 0 : 1100, easing: Easing.bezier(0.22, 0.7, 0.18, 1) })
  }, [filled, reduced, progress])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - progress.value) }))

  // A full S ring turns once every twelve seconds.
  const spinning = isS && filled >= 0.999 && !reduced
  const turn = useSharedValue(0)
  useEffect(() => {
    if (!spinning) {
      cancelAnimation(turn)
      turn.value = 0
      return
    }
    turn.value = withRepeat(withTiming(1, { duration: 12000, easing: Easing.linear }), -1, false)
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
          <RadialGradient id={`glow${id}`} cx="60" cy="60" r="60" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#0c1013" />
            <Stop offset="0.6" stopColor="#0b0f11" />
            <Stop offset="0.77" stopColor={color} stopOpacity={0.09} />
            <Stop offset="0.85" stopColor={color} stopOpacity={0.19} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={60} cy={60} r={60} fill={`url(#glow${id})`} />
        <Path d={MINOR} stroke={color} strokeWidth={0.65} opacity={0.39} />
        <Path d={MAJOR} stroke={color} strokeWidth={1} opacity={0.75} />
        <Circle cx={60} cy={60} r={RADIUS} fill="none" stroke={white(0.09)} strokeWidth={5} />
      </Svg>

      {/* The XP arc, starting at twelve o'clock. */}
      <Animated.View style={[styles.layer, spin]}>
        <Svg width={EMBLEM_SIZE} height={EMBLEM_SIZE} viewBox="0 0 120 120">
          <Defs>
            <LinearGradient id={`arc${id}`} x1="0" y1="0" x2="1" y2="1">
              {/* Stops must be the gradient's direct children. */}
              {(isS ? S_STOPS : [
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
            strokeWidth={12}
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
            strokeWidth={8}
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
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={arc}
          />
        </Svg>
      </Animated.View>

      <View style={styles.letterWrap} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <ValueChange value={grade ?? "none"}>
          <T
            allowFontScaling={false}
            size={LETTER_SIZE}
            c={!grade ? mutedFg(0.4) : isS ? "#fcffd9" : color}
            style={[
              styles.letter,
              !grade
                ? null
                : isS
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
  letter: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: LETTER_SIZE, textAlign: "center" },
  letterS: { textShadowColor: "rgba(227, 237, 25, 0.3)", textShadowRadius: 15 },
})
