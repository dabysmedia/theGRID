/**
 * The body, front and back, with each muscle coloured by how many sets it
 * carried in the training period. Port of
 * src/components/workouts/WorkoutMuscleMap.tsx (the static, `load` variant of
 * BodySilhouetteSvg) and the load legend of InjuryLegend.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { useMemo, useState } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import Svg, { Path } from "react-native-svg"

import { bodyHighlighterViewBox, bodySegmentsForView } from "@/lib/anatomy-health/body-highlighter"
import { loadLegendTiers, weeklySetsToLoadTier, type LoadTier } from "@/lib/anatomy-health/load-colors"

import { colors, mutedFg, px, rem, sp, white } from "~/theme"
import { T } from "~/ui/Text"

import { lh } from "./parts"

// The web's oklch tokens (anatomy-health.css, load-colors.ts) as sRGB.
const TIER_PAINT: Record<LoadTier, { fill: string; stroke: string }> = {
  none: { fill: "rgba(252, 252, 252, 0.52)", stroke: "rgba(255, 255, 255, 0.22)" },
  yellow: { fill: "rgba(172, 172, 0, 0.74)", stroke: "rgba(203, 204, 59, 0.88)" },
  blue: { fill: "rgba(0, 143, 219, 0.78)", stroke: "rgba(57, 181, 255, 0.9)" },
  green: { fill: "rgba(109, 171, 0, 0.84)", stroke: "rgba(142, 207, 0, 0.94)" },
}
const TIERS: LoadTier[] = ["none", "yellow", "blue", "green"]
const SEGMENT_GAP = "rgba(2, 5, 8, 0.98)"
const CHASSIS_GRADIENT = ["rgba(16, 20, 25, 0.55)", "rgba(10, 14, 17, 0.65)"] as const
/** The drawing box of one figure (the back view starts 724 units in). */
const VIEW_WIDTH = 724
const VIEW_HEIGHT = 1448

function BodyFigure({
  view,
  segmentScores,
  width,
  height,
}: {
  view: "front" | "back"
  segmentScores: Record<string, number> | null
  width: number
  height: number
}) {
  // Every segment's outline joined into one path per tier: five paths a figure instead of a hundred and fifty.
  const paths = useMemo(() => {
    const byTier: Record<LoadTier, string[]> = { none: [], yellow: [], blue: [], green: [] }
    for (const segment of bodySegmentsForView(view)) {
      const tier = weeklySetsToLoadTier(segmentScores?.[segment.interactionKey] ?? 0)
      for (const piece of segment.paths) byTier[tier].push(piece.d)
    }
    return {
      gaps: TIERS.flatMap((tier) => byTier[tier]).join(" "),
      tiers: TIERS.map((tier) => ({ tier, d: byTier[tier].join(" ") })).filter((group) => group.d),
    }
  }, [view, segmentScores])
  // Strokes are a fixed width on screen however the figure is scaled.
  const unit = 1 / Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT)

  return (
    <Svg width={width} height={height} viewBox={bodyHighlighterViewBox(view)} preserveAspectRatio="xMidYMid meet">
      <Path d={paths.gaps} fill="none" stroke={SEGMENT_GAP} strokeWidth={3 * unit} strokeLinejoin="round" strokeLinecap="round" />
      {paths.tiers.map(({ tier, d }) => (
        <Path
          key={tier}
          d={d}
          fill={TIER_PAINT[tier].fill}
          stroke={TIER_PAINT[tier].stroke}
          strokeWidth={0.9 * unit}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </Svg>
  )
}

function BodyViewPanel({
  view,
  label,
  segmentScores,
  divided,
}: {
  view: "front" | "back"
  label: string
  segmentScores: Record<string, number> | null
  divided?: boolean
}) {
  const { height: windowHeight } = useWindowDimensions()
  const [room, setRoom] = useState(0)
  // The web's `w-full h-auto max-h-[min(36vh,280px)]` on a 1:2 figure.
  const height = Math.min(room * 2, windowHeight * 0.36, 280)
  const width = height / 2

  return (
    <View style={[styles.panel, divided && styles.panelDivided]}>
      <T size={px(9)} w="medium" c={colors.mutedForeground} style={styles.panelLabel}>
        {label}
      </T>
      <View
        style={styles.figure}
        onLayout={(event) => setRoom(event.nativeEvent.layout.width - sp(1.5) * 2)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Body diagram, ${view} view, training load.`}
      >
        {room > 0 && <BodyFigure view={view} segmentScores={segmentScores} width={width} height={height} />}
      </View>
    </View>
  )
}

export function MuscleLoadMap({ segmentScores }: { segmentScores: Record<string, number> | null }) {
  return (
    <View style={styles.chassis}>
      <LinearGradient colors={CHASSIS_GRADIENT} style={StyleSheet.absoluteFill} />
      <View style={styles.panels}>
        <BodyViewPanel view="front" label="Front" segmentScores={segmentScores} />
        <BodyViewPanel view="back" label="Back" segmentScores={segmentScores} divided />
      </View>
      <View style={styles.legendBlock}>
        <T size={px(9)} w="medium" c={colors.mutedForeground} style={styles.legendTitle}>
          Load
        </T>
        <View style={styles.legend} accessibilityLabel="Body map legend">
          {loadLegendTiers().map((row) => (
            <View key={row.tier} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: TIER_PAINT[row.tier].fill }]} />
              <T size={px(9)} w="medium" c={colors.mutedForeground} style={styles.legendLabel}>
                {row.label.toUpperCase()}
                <T size={px(9)} c={mutedFg(0.7)} tabular style={styles.legendSub}>
                  {"  "}
                  {row.sublabel}
                </T>
              </T>
            </View>
          ))}
        </View>
      </View>
    </View>
  )
}

const CAPS_TRACKING = px(9) * 0.05

const styles = StyleSheet.create({
  chassis: {
    overflow: "hidden",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: "rgba(0, 0, 0, 0.1)",
    boxShadow: "0 18px 44px -18px rgba(0, 0, 0, 0.48)",
  },
  panels: { flexDirection: "row", padding: sp(3) },
  panel: { flex: 1, minWidth: 0 },
  panelDivided: { borderLeftWidth: 1, borderLeftColor: white(0.02) },
  panelLabel: {
    marginBottom: sp(1.5),
    textAlign: "center",
    textTransform: "uppercase",
    letterSpacing: CAPS_TRACKING,
    lineHeight: lh(px(9)),
  },
  figure: {
    flex: 1,
    minHeight: 180,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(2),
  },
  legendBlock: { borderTopWidth: 1, borderTopColor: white(0.02), paddingHorizontal: sp(3), paddingVertical: sp(2) },
  legendTitle: {
    marginBottom: sp(1.5),
    textTransform: "uppercase",
    letterSpacing: CAPS_TRACKING,
    lineHeight: lh(px(9)),
  },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(3), rowGap: sp(1) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  swatch: { width: sp(2.5), height: sp(2.5), borderRadius: rem(0.125), borderWidth: 1, borderColor: white(0.04) },
  legendLabel: { letterSpacing: CAPS_TRACKING, lineHeight: lh(px(9)) },
  legendSub: { letterSpacing: CAPS_TRACKING },
})
