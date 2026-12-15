/**
 * Readiness at a glance: a dial with the score's arc, the score and its band,
 * HRV and resting heart rate, and under them the 0–100 scale in its five
 * bands with a marker where the score sits. Port of `ReadinessHeader` in
 * HubFeedDetails.tsx.
 */
import { Activity, Heart, HeartPulse } from "lucide-react-native"
import { useEffect, type ReactNode } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import Svg, { Circle } from "react-native-svg"

import { READINESS_BAND_ACCENT, READINESS_BAND_LABEL, readinessBand, type ReadinessBand } from "@/lib/readiness-score"

import { inset } from "~/features/hub/glass"
import { FeedAreaTitle } from "~/features/hub/feed/Feed"
import { colors, mutedFg, px, rem, sp, wash, white } from "~/theme"
import { useMotionReduced } from "~/ui/motion"
import { T } from "~/ui/Text"

import { HEART_COLOR, HRV_COLOR, lh } from "./parts"

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

/** The score scale, low to high: each band's share of 0–100. */
const READINESS_SCALE: Array<{ band: ReadinessBand; from: number; to: number }> = [
  { band: "very_low", from: 0, to: 30 },
  { band: "low", from: 30, to: 50 },
  { band: "balanced", from: 50, to: 70 },
  { band: "high", from: 70, to: 85 },
  { band: "peak", from: 85, to: 100 },
]

/** The dial and scale colour when there is no score. */
export const READINESS_NEUTRAL = "#64748b"

const RADIUS = 21
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
/** The web's `duration-700 ease-out` (Tailwind's ease-out curve). */
const SETTLE = { duration: 700, easing: Easing.bezier(0, 0, 0.2, 1) }
/** The web's `transition-opacity duration-500` on the scale's bands. */
const BAND_FADE = { duration: 500, easing: Easing.bezier(0.4, 0, 0.2, 1) }
const MARKER = sp(3)
const TRACK = sp(1.5)

export function ReadinessHeader({
  readiness,
  hrvMs,
  restingHeartRate,
  trailing,
}: {
  readiness: number | null
  hrvMs: number | null
  restingHeartRate: number | null
  /** The area's More toggle; given, the HRV / RHR chips move under the score to make room. */
  trailing?: ReactNode
}) {
  const { height } = useWindowDimensions()
  const score =
    readiness != null && Number.isFinite(readiness) ? Math.max(0, Math.min(100, Math.round(readiness))) : null
  const band = readinessBand(score)
  const accent = band ? READINESS_BAND_ACCENT[band] : READINESS_NEUTRAL
  const hrv = hrvMs != null && Number.isFinite(hrvMs) ? Math.round(hrvMs) : null
  const rhr = restingHeartRate != null && Number.isFinite(restingHeartRate) ? Math.round(restingHeartRate) : null

  // The web app's --hub-protocol-glyph on phones: clamp(3.25rem, 7.1svh, 4.5rem).
  const glyph = Math.max(rem(3.25), Math.min(height * 0.071, rem(4.5)))
  const disc = glyph * 0.62

  // The arc sweeps to the score and the marker slides to it, as on the web (700ms ease-out).
  const reduced = useMotionReduced()
  const fill = useSharedValue(0)
  useEffect(() => {
    fill.value = reduced ? (score ?? 0) : withTiming(score ?? 0, SETTLE)
  }, [score, reduced, fill])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - fill.value / 100) }))
  const marker = useAnimatedStyle(() => ({ left: `${fill.value}%` }))

  const chips = (
    <View style={trailing != null ? styles.chipsRow : styles.chipsColumn}>
      <View style={styles.chip}>
        <Activity size={sp(3)} color={HRV_COLOR} strokeWidth={2} />
        <T size={px(11)} w="semibold" tabular style={styles.chipText}>
          {hrv ?? "—"}
        </T>
        <T size={px(11)} c={colors.mutedForeground} style={styles.chipText}>
          ms
        </T>
      </View>
      <View style={styles.chip}>
        <Heart size={sp(3)} color={HEART_COLOR} strokeWidth={2} />
        <T size={px(11)} w="semibold" tabular style={styles.chipText}>
          {rhr ?? "—"}
        </T>
        <T size={px(11)} c={colors.mutedForeground} style={styles.chipText}>
          bpm
        </T>
      </View>
    </View>
  )

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <View
          style={[styles.dial, { width: glyph, height: glyph }]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={score != null ? `Readiness ${score} of 100` : "No readiness score yet"}
        >
          <Svg width={glyph} height={glyph} viewBox="0 0 48 48" style={styles.dialArc}>
            <Circle cx={24} cy={24} r={RADIUS} fill="none" stroke={white(0.08)} strokeWidth={3.5} />
            {score != null && (
              <AnimatedCircle
                cx={24}
                cy={24}
                r={RADIUS}
                fill="none"
                stroke={accent}
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                animatedProps={arc}
              />
            )}
          </Svg>
          <View
            style={[
              styles.disc,
              {
                width: disc,
                height: disc,
                backgroundColor: wash(accent, 13),
                boxShadow: `0 0 18px ${wash(accent, 22)}`,
              },
            ]}
          >
            <HeartPulse size={disc * 0.55} color={accent} strokeWidth={2} />
          </View>
        </View>

        <View style={styles.text}>
          <FeedAreaTitle color={accent}>Readiness</FeedAreaTitle>
          {/* The band sits beside the score; the vitals wrap under them on narrow phones. */}
          <View style={styles.scoreLine}>
            <View style={styles.score}>
              <T v="xl" w="semibold" tabular style={styles.scoreValue}>
                {score ?? "—"}
              </T>
              <T v="xs" c={colors.mutedForeground}>
                / 100
              </T>
            </View>
            {band && (
              <View style={[styles.band, { backgroundColor: wash(accent, 14) }]}>
                <T size={px(10)} w="semibold" c={accent} numberOfLines={1} style={styles.bandText}>
                  {READINESS_BAND_LABEL[band]}
                </T>
              </View>
            )}
            {trailing != null && chips}
          </View>
        </View>

        {trailing ?? chips}
      </View>

      {/* The scale: five bands, today's lit, a marker at the score. */}
      <View style={styles.scale} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={styles.track}>
          {READINESS_SCALE.map(({ band: key, from, to }) => (
            <Segment
              key={key}
              flex={to - from}
              color={READINESS_BAND_ACCENT[key]}
              glow={key === band ? `0 0 10px ${wash(accent, 55)}` : null}
            />
          ))}
          {score != null && (
            <Animated.View style={[styles.marker, { borderColor: accent, boxShadow: `0 0 8px ${accent}` }, marker]} />
          )}
        </View>
        <View style={styles.scaleLabels}>
          {READINESS_SCALE.map(({ band: key, from, to }) => (
            <T
              key={key}
              size={px(9)}
              w={key === band ? "semibold" : "regular"}
              c={key === band ? accent : mutedFg(0.6)}
              numberOfLines={1}
              style={[styles.scaleLabel, { flex: to - from }]}
            >
              {READINESS_BAND_LABEL[key]}
            </T>
          ))}
        </View>
      </View>
    </View>
  )
}

/** One band of the scale: today's lights up, the rest dim, easing across as the score moves between bands. */
function Segment({ flex, color, glow }: { flex: number; color: string; glow: string | null }) {
  const reduced = useMotionReduced()
  const target = glow != null ? 0.95 : 0.22
  const opacity = useSharedValue(target)
  useEffect(() => {
    opacity.value = reduced ? target : withTiming(target, BAND_FADE)
  }, [target, reduced, opacity])
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return (
    <Animated.View style={[styles.segment, { flex, backgroundColor: color }, glow != null && { boxShadow: glow }, animated]} />
  )
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: sp(1), paddingVertical: sp(1) },
  row: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  dial: { alignItems: "center", justifyContent: "center" },
  dialArc: { position: "absolute", left: 0, top: 0, transform: [{ rotate: "-90deg" }] },
  disc: { borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0 },
  scoreLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: sp(2),
    rowGap: sp(1),
    marginTop: sp(1),
  },
  score: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  scoreValue: { lineHeight: rem(1.25), letterSpacing: rem(1.25) * -0.025 },
  band: { borderRadius: 9999, paddingHorizontal: sp(1.5), paddingVertical: 1 },
  bandText: { lineHeight: lh(px(10)) },
  chipsRow: { flexDirection: "row", gap: sp(1) },
  chipsColumn: { alignItems: "flex-end", gap: sp(1) },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.07),
    ...inset,
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
  },
  chipText: { lineHeight: lh(px(11)) },
  scale: { marginTop: sp(3) },
  track: { flexDirection: "row", height: TRACK, gap: 3 },
  segment: { borderRadius: 9999 },
  marker: {
    position: "absolute",
    top: (TRACK - MARKER) / 2,
    width: MARKER,
    height: MARKER,
    marginLeft: -MARKER / 2,
    borderRadius: 9999,
    borderWidth: 2,
    backgroundColor: colors.white,
  },
  scaleLabels: { flexDirection: "row", marginTop: sp(1) },
  scaleLabel: { textAlign: "center", lineHeight: lh(px(9)) },
})
