/**
 * The header Water and Cardio share in the hub feed: the tracker's glyph, the
 * area title with its More toggle and "+" beside it, today's total against the
 * goal, a one-line status and a thin progress bar. Port of the in-feed branch
 * of `TrackerTile` and its contents in WaterTracker.tsx / CardioTracker.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Plus } from "lucide-react-native"
import { useEffect, useId, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import type { TrackerTone } from "~/features/hub/areas/water/palette"
import { FeedAreaTitle, FeedMoreToggle, type FeedMoreState } from "~/features/hub/feed/Feed"
import { alpha, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const GLOW = sp(24)

export function TrackerHeader({
  title,
  tone,
  glyph,
  more,
  onLog,
  logLabel,
  value,
  unit,
  caption,
  percent,
}: {
  title: string
  tone: TrackerTone
  /** The bottle or the bolt. */
  glyph: ReactNode
  /** The area's full view; omit when there is nothing more to show. */
  more?: FeedMoreState | null
  onLog: () => void
  /** Accessible name of the "+" ("Log water"). */
  logLabel: string
  /** Today's total, or a dash while loading. */
  value: string
  /** "/ 96 oz" */
  unit: string
  caption: string
  /** 0–100 of the goal. */
  percent: number
}) {
  const glowId = "trackerGlow" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const fill = useSharedValue(0)
  useEffect(() => {
    fill.value = withTiming(percent, { duration: 700, easing: Easing.out(Easing.cubic) })
  }, [percent, fill])
  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value}%` }))

  return (
    <View style={styles.row}>
      {/* A soft pool of the tracker's colour behind its glyph. */}
      <Svg width={GLOW} height={GLOW} style={styles.glow} pointerEvents="none">
        <Defs>
          <RadialGradient id={glowId} cx="0.4" cy="0.5" r="0.5" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={tone.color} stopOpacity={0.09} />
            <Stop offset="0.68" stopColor={tone.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
      </Svg>

      <View style={styles.glyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {glyph}
      </View>

      <View style={styles.text}>
        <View style={styles.titleRow}>
          <View style={styles.title}>
            <FeedAreaTitle color={tone.color}>{title}</FeedAreaTitle>
          </View>
          <View style={styles.controls}>
            {more ? <FeedMoreToggle {...more} color={tone.color} title={title} shape="pill" /> : null}
            <Press
              onPress={onLog}
              feedback="light"
              accessibilityLabel={logLabel}
              hitSlop={6}
              style={[styles.plus, { borderColor: alpha(tone.s200, 0.2), backgroundColor: alpha(tone.s400, 0.08) }]}
            >
              <Plus size={sp(4)} color={alpha(tone.s200, 0.85)} strokeWidth={2} />
            </Press>
          </View>
        </View>

        <View style={styles.valueLine}>
          <T size={rem(1.125)} w="bold" tabular style={styles.value}>
            {value}
          </T>
          <T size={px(10)} w="medium" c={mutedFg(0.65)} numberOfLines={1} style={styles.unit}>
            {unit}
          </T>
        </View>
        <T size={px(10)} c={mutedFg(0.45)} numberOfLines={1} style={styles.caption}>
          {caption}
        </T>
        <View
          style={styles.track}
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
        >
          <Animated.View style={[styles.fill, fillStyle]}>
            <LinearGradient
              colors={[tone.barFrom, tone.barTo]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  glow: { position: "absolute", left: 0, top: "50%", marginTop: -GLOW / 2 },
  glyph: { width: sp(10), height: rem(4), alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, paddingVertical: sp(2) },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(1) },
  title: { flexShrink: 1, minWidth: 0 },
  controls: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  plus: {
    width: sp(8),
    height: sp(8),
    borderRadius: 9999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  valueLine: { flexDirection: "row", alignItems: "baseline", gap: sp(1), marginTop: sp(1) },
  value: { lineHeight: rem(1.75), letterSpacing: rem(1.125) * -0.025 },
  unit: { flexShrink: 1, textTransform: "uppercase", letterSpacing: px(10) * 0.025 },
  caption: { marginTop: sp(0.5) },
  track: { marginTop: sp(1.5), height: sp(1), borderRadius: 9999, backgroundColor: white(0.07), overflow: "hidden" },
  fill: { height: "100%", borderRadius: 9999, overflow: "hidden" },
})
