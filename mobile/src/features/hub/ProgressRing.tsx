import { useEffect, useId, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, useAnimatedProps, useSharedValue, withDelay, withTiming } from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, Stop } from "react-native-svg"

import { colors, mutedFg, sp } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

const RADIUS = 34
const TRACK_R = 38
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const STEEL = "#3f4650"

function formatRingValue(value: number): string {
  const rounded = Math.round(value * 10) / 10
  if (rounded >= 1000) return `${(rounded / 1000).toFixed(1)}k`
  return rounded.toFixed(1)
}

/**
 * One of the hub's three instrument rings (calories, steps, sleep): a shortcut
 * that glides to its area. Port of `ProgressRing` in the web app's WeeklyHero.
 */
export function ProgressRing({
  value,
  max,
  label,
  unit,
  color,
  icon,
  size,
  disabled = false,
  centerLabel,
  onPress,
  accessibilityLabel,
  index = 0,
}: {
  value: number
  max: number
  label: string
  unit: string
  color: string
  icon: ReactNode
  /** Diameter in points. */
  size: number
  /** Muted ring; the centre shows `centerLabel` (vacation). */
  disabled?: boolean
  centerLabel?: string
  onPress?: () => void
  accessibilityLabel?: string
  /** Stagger position, 0–2. */
  index?: number
}) {
  const gradientId = "ring" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const pct = disabled ? 0 : max > 0 ? Math.min(value / max, 1) : 0
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withDelay(120 + index * 90, withTiming(pct, { duration: 900, easing: Easing.bezier(0.16, 1, 0.3, 1) }))
  }, [pct, index, progress])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - progress.value) }))

  const goalLabel = max >= 1000 ? `${(max / 1000).toFixed(max % 1000 === 0 ? 0 : 1)}k` : String(max)
  const display = disabled && centerLabel != null ? centerLabel : formatRingValue(value)

  const body = (
    <>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox="0 0 88 88" style={styles.rotated}>
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={1} />
              <Stop offset="0.55" stopColor={color} stopOpacity={0.85} />
              <Stop offset="1" stopColor={color} stopOpacity={0.55} />
            </LinearGradient>
          </Defs>
          {/* Outer steel bezel and track */}
          <Circle cx={44} cy={44} r={TRACK_R + 2} fill="none" stroke={STEEL} strokeWidth={0.6} opacity={disabled ? 0.12 : 0.32} />
          <Circle cx={44} cy={44} r={TRACK_R} fill="none" stroke="#343a42" strokeWidth={2.5} opacity={disabled ? 0.12 : 0.26} />
          <Circle cx={44} cy={44} r={RADIUS} fill="none" stroke={colors.muted} strokeWidth={5} opacity={0.6} />
          {/* Soft glow under the arc */}
          {!disabled && (
            <AnimatedCircle
              cx={44}
              cy={44}
              r={RADIUS}
              fill="none"
              stroke={color}
              strokeOpacity={0.16}
              strokeWidth={10}
              strokeDasharray={CIRCUMFERENCE}
              animatedProps={arc}
            />
          )}
          <AnimatedCircle
            cx={44}
            cy={44}
            r={RADIUS}
            fill="none"
            stroke={disabled ? "rgba(70, 76, 84, 0.35)" : `url(#${gradientId})`}
            strokeWidth={5}
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={arc}
          />
          {!disabled &&
            Array.from({ length: 12 }, (_, i) => {
              const major = i % 3 === 0
              return (
                <Line
                  key={i}
                  x1={44}
                  y1={major ? 2.5 : 4}
                  x2={44}
                  y2={major ? 7 : 6}
                  stroke="#4a515b"
                  strokeWidth={major ? 1 : 0.55}
                  opacity={major ? 0.42 : 0.22}
                  transform={`rotate(${i * 30} 44 44)`}
                />
              )
            })}
        </Svg>
        <View style={styles.center} pointerEvents="none">
          <View style={disabled ? styles.dim : null}>{icon}</View>
          <T v="hudStat" c={disabled ? mutedFg(0.5) : colors.foreground} style={styles.value}>
            {display}
          </T>
        </View>
      </View>
      <View style={styles.labels}>
        <T v="hudLabel" c={disabled ? mutedFg(0.55) : undefined}>
          {label}
        </T>
        <T v="hudCaption" c={disabled ? mutedFg(0.4) : undefined}>
          {disabled ? "Vacation" : `/ ${goalLabel} ${unit}`}
        </T>
      </View>
    </>
  )

  if (onPress && !disabled) {
    return (
      <Press onPress={onPress} accessibilityLabel={accessibilityLabel ?? `Go to ${label.toLowerCase()}`} style={styles.ring} pressedScale={0.96}>
        {body}
      </Press>
    )
  }
  return <View style={styles.ring}>{body}</View>
}

const styles = StyleSheet.create({
  ring: { alignItems: "center", gap: sp(1.5), paddingHorizontal: sp(1), paddingVertical: sp(0.5) },
  rotated: { transform: [{ rotate: "-90deg" }] },
  center: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  value: { marginTop: sp(0.5) },
  dim: { opacity: 0.4 },
  labels: { alignItems: "center" },
})
