/**
 * Grade chips: the "GRADE A" badge on a member's card, the letter-only chip
 * (calendar corners, leaderboard, next-grade row) and the count chip of a
 * month's spread. Port of DailyGradeBadge.tsx; an S wears the running rainbow
 * border of `.grade-badge-s` in globals.css.
 */
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"

import type { DailyGrade } from "@/lib/grid-progress"

import { S_RAINBOW, round, tw } from "~/features/hub/areas/grade/palette"
import { alpha, colors, px, rem, sp } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/features/hub/areas/grade/Text"
import { kellySlab } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

type Tone = { border: string; fill: string; text: string }

const TONES: Record<Exclude<DailyGrade, "S">, Tone> = {
  A: { border: alpha(tw.emerald300, 0.4), fill: alpha(tw.emerald400, 0.15), text: tw.emerald200 },
  B: { border: alpha(tw.sky300, 0.4), fill: alpha(tw.sky400, 0.15), text: tw.sky200 },
  C: { border: alpha(tw.violet300, 0.4), fill: alpha(tw.violet400, 0.15), text: tw.violet200 },
  F: { border: alpha(tw.rose300, 0.4), fill: alpha(tw.rose400, 0.15), text: tw.rose200 },
}

/** The dark fill inside an S badge's rainbow border (slate-900 at 82%). */
const S_FILL = "rgba(15, 23, 42, 0.82)"
const S_GLOW = "0 0 12px rgba(217, 70, 239, 0.28)"

export function gradeTextColor(grade: DailyGrade): string {
  return grade === "S" ? colors.white : TONES[grade].text
}

/**
 * The surface every grade chip sits on: a tinted, bordered box for A to F, the
 * rainbow border for S. The rainbow is one gradient twice the chip's width that
 * slides past once every three seconds.
 */
function GradeSurface({
  grade,
  radius,
  style,
  contentStyle,
  children,
}: {
  grade: DailyGrade
  radius: number
  /** The chip itself: its size, opacity. */
  style?: StyleProp<ViewStyle>
  /** Inside the border: padding. */
  contentStyle?: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  if (grade !== "S") {
    const tone = TONES[grade]
    return (
      <View style={[styles.surface, { borderRadius: radius, borderColor: tone.border, backgroundColor: tone.fill }, style]}>
        <View style={[styles.content, contentStyle]}>{children}</View>
      </View>
    )
  }
  // The rainbow fills the chip; the dark fill sits one point inside it, so the
  // rainbow shows as the border (and faintly through the fill, as on the web).
  return (
    <View style={[styles.surface, styles.surfaceS, { borderRadius: radius }, style]}>
      <Rainbow />
      <View style={[styles.innerS, { borderRadius: Math.max(0, radius - 1) }]} />
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  )
}

function Rainbow() {
  const reduced = useMotionReduced()
  const [width, setWidth] = useState(0)
  const shift = useSharedValue(0)
  useEffect(() => {
    if (reduced || !width) return
    shift.value = 0
    shift.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(shift)
  }, [reduced, width, shift])
  // Two cycles side by side (each twice the chip's width): sliding one cycle is seamless.
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: -shift.value * width * 2 }] }))
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)
  return (
    <View style={styles.rainbowClip} onLayout={onLayout} pointerEvents="none">
      <Animated.View style={[styles.rainbowTrack, slide]}>
        <LinearGradient colors={S_RAINBOW} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.rainbowHalf} />
        <LinearGradient colors={S_RAINBOW} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.rainbowHalf} />
      </Animated.View>
    </View>
  )
}

function Letter({ grade, size, color }: { grade: DailyGrade; size: number; color?: string }) {
  return (
    <T
      size={size}
      c={color ?? gradeTextColor(grade)}
      style={[styles.letter, { lineHeight: size }, grade === "S" ? styles.letterS : null]}
    >
      {grade}
    </T>
  )
}

/** "GRADE A": the day's grade on a member's card. */
export function DailyGradeBadge({ grade }: { grade: DailyGrade }) {
  return (
    <GradeSurface grade={grade} radius={round.lg} style={styles.daily} contentStyle={styles.dailyPad}>
      <View accessible accessibilityLabel={`Grade ${grade}`} style={styles.dailyRow}>
        <T size={px(9)} w="semibold" c={gradeTextColor(grade)} style={styles.dailyWord}>
          GRADE
        </T>
        <Letter grade={grade} size={rem(1)} />
      </View>
    </GradeSurface>
  )
}

/** Letter-only grade chip. `size` is its edge, `letter` the letter's size. */
export function GradeLetterBadge({
  grade,
  label,
  size = sp(5),
  radius = round.md,
  letter = px(11),
  style,
}: {
  grade: DailyGrade
  /** Accessible description, e.g. "Carlos: average day grade A". */
  label?: string
  size?: number
  radius?: number
  letter?: number
  style?: StyleProp<ViewStyle>
}) {
  return (
    <GradeSurface grade={grade} radius={radius} style={[{ width: size, height: size }, style]} contentStyle={styles.fixedContent}>
      <View accessible accessibilityLabel={label ?? `Grade ${grade}`} style={styles.center}>
        <Letter grade={grade} size={letter} />
      </View>
    </GradeSurface>
  )
}

/** Grade-styled chip showing how many days a member earned `grade`. */
export function GradeCountBadge({
  grade,
  count,
  period = "all-time",
  dim = false,
}: {
  grade: DailyGrade
  count: number
  /** Span the count covers, for screen readers. */
  period?: string
  dim?: boolean
}) {
  const days = count === 1 ? "day" : "days"
  return (
    <GradeSurface grade={grade} radius={round.lg} style={dim ? styles.dim : null} contentStyle={styles.count}>
      <View accessible accessibilityLabel={`${count} ${grade} ${days} ${period}`} style={styles.countRow}>
        <Letter grade={grade} size={rem(0.875)} />
        <T size={rem(0.75)} w="semibold" c={gradeTextColor(grade)} tabular style={{ lineHeight: rem(0.75) }}>
          {count.toLocaleString("en-US")}
        </T>
      </View>
    </GradeSurface>
  )
}

const styles = StyleSheet.create({
  surface: { borderWidth: 1, overflow: "hidden" },
  surfaceS: { borderWidth: 0, padding: 1, boxShadow: S_GLOW },
  // Sized by what it holds. Never `flexGrow` here: inside a scroll view Yoga
  // lets a growing child of an auto-sized chip take unlimited height (the
  // profile's grade badge ran off the bottom of the screen).
  content: { alignItems: "center", justifyContent: "center" },
  /** A chip with a set size: its content fills it, so the letter sits in the middle. */
  fixedContent: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  innerS: { ...absoluteFill, margin: 1, backgroundColor: S_FILL },
  rainbowClip: { ...absoluteFill, overflow: "hidden" },
  rainbowTrack: { position: "absolute", left: 0, top: 0, bottom: 0, width: "400%", flexDirection: "row" },
  rainbowHalf: { flex: 1 },
  letter: { fontFamily: kellySlab, letterSpacing: 0, textAlign: "center" },
  letterS: { textShadowColor: "rgba(255, 255, 255, 0.45)", textShadowRadius: 6 },
  center: { alignItems: "center", justifyContent: "center" },
  daily: { minWidth: sp(12) },
  dailyPad: { paddingHorizontal: sp(2), paddingVertical: sp(1) },
  dailyRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1) },
  dailyWord: { letterSpacing: px(9) * 0.025 },
  count: { paddingHorizontal: sp(2), paddingVertical: sp(0.5) },
  countRow: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  dim: { opacity: 0.45 },
})
