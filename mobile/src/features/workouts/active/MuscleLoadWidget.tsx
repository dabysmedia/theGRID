/**
 * The session's muscle load, shown under the exercise list (src/components/workouts/SessionMuscleLoadWidget.tsx):
 * two small body figures tinted by the working sets logged so far, a tile per muscle with completed / planned
 * sets, and a detail list behind the chevron. Muscles of the movement on screen come first and are outlined.
 *
 * Motion follows the web: the detail grows open (`HubCollapse`, 280ms), the chevron turns over (200ms) and the
 * bars grow to each new count (`transition-[width] duration-500 ease-out`). Phone-only, where the web snaps:
 * tiles glide into their new order when the movement changes, and the outline of the movement on screen fades.
 */
import { bodyHighlighterViewBox, bodySegmentsForView } from "@/lib/anatomy-health/body-highlighter"
import { weeklySetsToLoadTier, type LoadTier } from "@/lib/anatomy-health/load-colors"
import {
  aggregateLiveMuscleStats,
  formatSetCount,
  formatVolumeLb,
  liveStatsToSegmentScores,
  muscleNamesToSegmentKeys,
} from "@/lib/workouts/muscle-volume"
import { LinearGradient } from "expo-linear-gradient"
import { ChevronDown } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"
import Svg, { Path } from "react-native-svg"

import type { MuscleTag, SessionExercise } from "~/features/workouts/types"
import { colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { enter, exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { fontFamily, T } from "~/ui/Text"

import { FillWidth, Turn, useTint, type Tint } from "../motion"
import { primary } from "./ui"

export type MuscleLoadWidgetProps = {
  exercises: SessionExercise[]
  currentPrimaryMuscles?: MuscleTag[]
  currentSecondaryMuscles?: MuscleTag[]
  style?: StyleProp<ViewStyle>
}

/** The load tints of the body map (the web's anatomy-health.css, as the hub's muscle map draws them). */
const TIER_PAINT: Record<LoadTier, { fill: string; stroke: string }> = {
  none: { fill: "rgba(252, 252, 252, 0.52)", stroke: "rgba(255, 255, 255, 0.22)" },
  yellow: { fill: "rgba(172, 172, 0, 0.74)", stroke: "rgba(203, 204, 59, 0.88)" },
  blue: { fill: "rgba(0, 143, 219, 0.78)", stroke: "rgba(57, 181, 255, 0.9)" },
  green: { fill: "rgba(109, 171, 0, 0.84)", stroke: "rgba(142, 207, 0, 0.94)" },
}
const TIERS: LoadTier[] = ["none", "yellow", "blue", "green"]
const SEGMENT_GAP = "rgba(2, 5, 8, 0.98)"
const FIGURE_WIDTH = rem(2.35)
const FIGURE_HEIGHT = rem(4.6)
/** The drawing box of one figure. */
const VIEW_WIDTH = 724
const VIEW_HEIGHT = 1448

function muscleKey(name: string): string {
  return name.trim().toLowerCase()
}

function swatchOf(hex: string | undefined): string {
  const c = hex?.trim()
  return c && /^#[0-9A-Fa-f]{6}$/.test(c) ? c : colors.primary
}

function MiniBody({
  view,
  segmentScores,
  highlightKeys,
}: {
  view: "front" | "back"
  segmentScores: Record<string, number> | null
  highlightKeys: Set<string>
}) {
  // One path per tier, and one for the muscles of the movement on screen, outlined on top.
  const byTier: Record<LoadTier, string[]> = { none: [], yellow: [], blue: [], green: [] }
  const highlighted: string[] = []
  for (const segment of bodySegmentsForView(view)) {
    const tier = weeklySetsToLoadTier(segmentScores?.[segment.interactionKey] ?? 0)
    for (const piece of segment.paths) {
      byTier[tier].push(piece.d)
      if (highlightKeys.has(segment.interactionKey)) highlighted.push(piece.d)
    }
  }
  const unit = 1 / Math.min(FIGURE_WIDTH / VIEW_WIDTH, FIGURE_HEIGHT / VIEW_HEIGHT)
  return (
    <View style={styles.figure}>
      <Svg width="100%" height="100%" viewBox={bodyHighlighterViewBox(view)} preserveAspectRatio="xMidYMid meet">
        <Path
          d={TIERS.flatMap((tier) => byTier[tier]).join(" ")}
          fill="none"
          stroke={SEGMENT_GAP}
          strokeWidth={2 * unit}
          strokeLinejoin="round"
        />
        {TIERS.map((tier) =>
          byTier[tier].length > 0 ? (
            <Path
              key={tier}
              d={byTier[tier].join(" ")}
              fill={TIER_PAINT[tier].fill}
              stroke={TIER_PAINT[tier].stroke}
              strokeWidth={0.5 * unit}
              strokeLinejoin="round"
            />
          ) : null,
        )}
        {highlighted.length > 0 ? (
          <Path d={highlighted.join(" ")} fill="none" stroke={colors.primary} strokeWidth={1 * unit} strokeLinejoin="round" />
        ) : null}
      </Svg>
    </View>
  )
}

export function MuscleLoadWidget({ exercises, currentPrimaryMuscles, currentSecondaryMuscles, style }: MuscleLoadWidgetProps) {
  const [expanded, setExpanded] = useState(false)
  const stats = aggregateLiveMuscleStats(exercises)

  const currentNames = new Set<string>()
  for (const tag of [...(currentPrimaryMuscles ?? []), ...(currentSecondaryMuscles ?? [])]) {
    if (tag.name.trim().length > 0) currentNames.add(muscleKey(tag.name))
  }
  const isCurrent = (muscle: string) => currentNames.has(muscleKey(muscle))
  const rows =
    currentNames.size === 0
      ? stats
      : [...stats.filter((row) => isCurrent(row.muscle)), ...stats.filter((row) => !isCurrent(row.muscle))]
  const highlightKeys = new Set(muscleNamesToSegmentKeys(currentNames))
  const scores = liveStatsToSegmentScores(stats)
  const segmentScores = Object.keys(scores).length > 0 ? scores : null
  const rawCompletedSets = exercises.reduce(
    (sum, ex) => sum + ex.sets.filter((set) => set.completed && (set.type ?? "working") !== "warmup").length,
    0,
  )
  const barMax = Math.max(
    stats.reduce((max, row) => Math.max(max, row.plannedSets), 0),
    1,
  )

  if (rows.length === 0) return null

  const summary =
    rawCompletedSets <= 0
      ? "No working sets completed yet"
      : `${rawCompletedSets} working set${rawCompletedSets === 1 ? "" : "s"} across ${rows.length} muscle${rows.length === 1 ? "" : "s"}`

  return (
    <View style={[styles.root, style]}>
      <View style={styles.top}>
        <View style={styles.bodies}>
          <LinearGradient colors={[white(0.04), "rgba(0, 0, 0, 0.3)"]} style={styles.cover} />
          <T style={styles.bodiesLabel}>Load</T>
          <MiniBody view="front" segmentScores={segmentScores} highlightKeys={highlightKeys} />
          <MiniBody view="back" segmentScores={segmentScores} highlightKeys={highlightKeys} />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tiles}
          contentContainerStyle={styles.tilesContent}
          accessibilityLabel={summary}
        >
          <LayoutAnimationConfig skipEntering>
            {rows.map((row) => {
              const ratio =
                row.plannedSets > 0 ? Math.min(1, row.completedSets / row.plannedSets) : row.completedSets > 0 ? 1 : 0
              return (
                <Tile key={row.muscle} current={isCurrent(row.muscle)}>
                  <T size={px(10)} w="semibold" c={fg(0.88)} numberOfLines={1} style={styles.tileName}>
                    {row.muscle}
                  </T>
                  <T size={ui(15)} w="bold" tabular style={styles.tileCount}>
                    {formatSetCount(row.completedSets)}
                    <T size={px(10)} w="medium" c={mutedFg(0.55)}>
                      {" "}
                      / {formatSetCount(row.plannedSets)}
                    </T>
                  </T>
                  <View style={styles.tileBar}>
                    <FillWidth
                      fraction={Math.round(ratio * 100) / 100}
                      style={[styles.tileBarFill, { backgroundColor: swatchOf(row.color) }]}
                    />
                  </View>
                </Tile>
              )
            })}
          </LayoutAnimationConfig>
        </ScrollView>

        <Press
          onPress={() => setExpanded((open) => !open)}
          style={styles.toggle}
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? "Hide muscle set details" : "Show muscle set details"}
        >
          <Turn open={expanded} duration={200}>
            <ChevronDown size={sp(4)} color={mutedFg(0.6)} strokeWidth={2} />
          </Turn>
        </Press>
      </View>

      <Collapse open={expanded} lazy duration={280}>
        <View style={styles.detail}>
          {rows.map((row) => {
            const fillPct = Math.min(100, (row.completedSets / barMax) * 100)
            const planPct = Math.min(100, (row.plannedSets / barMax) * 100)
            return (
              <View key={row.muscle} style={styles.detailRow}>
                <View style={styles.detailHead}>
                  <T
                    size={px(11)}
                    w="semibold"
                    c={isCurrent(row.muscle) ? primary(0.9) : fg(0.85)}
                    numberOfLines={1}
                    style={styles.shrink}
                  >
                    {row.muscle}
                  </T>
                  <T size={px(10)} tabular c={mutedFg(0.6)}>
                    {formatSetCount(row.completedSets)} / {formatSetCount(row.plannedSets)}
                    {row.volumeLb > 0 ? ` · ${formatVolumeLb(row.volumeLb)}` : ""}
                  </T>
                </View>
                <View style={styles.detailBar}>
                  <View style={[styles.detailPlan, { width: `${planPct}%` }]} />
                  <FillWidth fraction={fillPct / 100} style={[styles.detailFill, { backgroundColor: swatchOf(row.color) }]} />
                </View>
              </View>
            )
          })}
          <T style={styles.footnote}>Working sets · secondaries at 40%</T>
        </View>
      </Collapse>
    </View>
  )
}

/** One muscle's tile: glides to its place in the row, and its outline fades as its movement comes on screen. */
function Tile({ current, children }: { current: boolean; children: ReactNode }) {
  const tint = useTint(current, TILE_IDLE, TILE_CURRENT)
  return (
    <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth} style={[styles.tile, tint]}>
      {children}
    </Animated.View>
  )
}

const TILE_IDLE: Tint = { background: "rgba(0, 0, 0, 0.2)", border: white(0.06) }
const TILE_CURRENT: Tint = { background: primary(0.08), border: primary(0.35) }

const styles = StyleSheet.create({
  root: {
    overflow: "hidden",
    borderRadius: rem(1.25),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
  },
  top: { flexDirection: "row", alignItems: "stretch", gap: sp(1.5), padding: sp(1.5) },
  bodies: {
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.05),
    paddingHorizontal: sp(0.5),
    paddingTop: sp(3.5),
    paddingBottom: sp(0.5),
  },
  cover: { ...absoluteFill },
  bodiesLabel: {
    position: "absolute",
    left: 0,
    right: 0,
    top: sp(1),
    textAlign: "center",
    fontFamily: fontFamily.semibold,
    fontSize: px(8),
    lineHeight: px(8) * 1.4,
    letterSpacing: px(8) * 0.16,
    textTransform: "uppercase",
    color: primary(0.65),
  },
  figure: { width: FIGURE_WIDTH, height: FIGURE_HEIGHT },
  tiles: { flex: 1, minWidth: 0 },
  tilesContent: { gap: sp(1.5), alignItems: "stretch" },
  tile: {
    minWidth: rem(5.1),
    justifyContent: "space-between",
    borderRadius: radius.xl,
    borderWidth: 1,
    paddingHorizontal: sp(2),
    paddingVertical: sp(1.5),
  },
  tileName: { lineHeight: px(10) * 1.25 },
  tileCount: { marginTop: sp(0.5), lineHeight: ui(17) },
  tileBar: { marginTop: sp(1.5), height: sp(0.5), borderRadius: radius.full, backgroundColor: white(0.08), overflow: "hidden" },
  tileBarFill: { height: "100%", borderRadius: radius.full },
  toggle: {
    width: sp(8),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
  },
  detail: { gap: sp(1.5), borderTopWidth: 1, borderTopColor: white(0.06), paddingHorizontal: sp(3), paddingVertical: sp(2.5) },
  detailRow: { gap: sp(1) },
  detailHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  shrink: { flexShrink: 1 },
  detailBar: { height: sp(1.5), borderRadius: radius.full, backgroundColor: white(0.06), overflow: "hidden" },
  detailPlan: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: radius.full, backgroundColor: white(0.1) },
  detailFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: radius.full },
  footnote: {
    paddingTop: sp(1),
    textAlign: "center",
    fontFamily: fontFamily.regular,
    fontSize: px(9),
    lineHeight: px(9) * 1.5,
    letterSpacing: px(9) * 0.12,
    textTransform: "uppercase",
    color: mutedFg(0.4),
  },
})
