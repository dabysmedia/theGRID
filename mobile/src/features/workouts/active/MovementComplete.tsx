/**
 * The overview a movement shows once its last set is logged (src/components/workouts/MovementCompleteOverview.tsx):
 * how it went against last time, the recent trend, and what to do with it next session. The lifter leaves it
 * with "Continue", or goes back in to edit the sets.
 *
 * Phone-only motion, where the web snaps: the set breakdown grows open and shut under its button.
 */
import { machineLabel } from "@/lib/workouts/machine-brands"
import {
  calculateNextSetRecommendation,
  formatCoachDetail,
  formatLoad,
  getComparableExerciseHistory,
  rirToRpe,
  summarizeMovementPerformance,
  type MovementSummary,
  type PoExercise,
  type PoSession,
} from "@/lib/workouts/progressive-overload"
import { progressionOverridesForStyle, TRAINING_STYLE_DEFINITIONS, type TrainingStyle } from "@/lib/workouts/training-style"
import { ArrowRight, Check, Pencil, Plus, TriangleAlert } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from "react-native-svg"

import type { SessionExercise, WorkoutSession } from "~/features/workouts/types"
import { alpha, colors, fg, mutedFg, px, radius, sp, ui, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { fontFamily, T } from "~/ui/Text"

import { MachineBrandChip } from "./MachineBrandMark"
import { loadProgressionPrefs } from "./storage"
import { cardSurface, ctaSurface, primary } from "./ui"

export type MovementCompleteProps = {
  exercise: SessionExercise
  sessions: WorkoutSession[]
  sessionId: string
  trainingStyle: TrainingStyle
  isLastMovement: boolean
  onContinue: () => void
  onEditSets: () => void
  onAddOptionalSet: (weight: number | null, reps: number | null) => void
}

const EMERALD_400 = "#34d399"
const EMERALD_500 = "#10b981"
const AMBER_400 = "#fbbf24"
const AMBER_500 = "#f59e0b"

type Tone = { border: string; background: string; text: string }
const TONE_GOOD: Tone = { border: alpha(EMERALD_500, 0.4), background: alpha(EMERALD_500, 0.1), text: EMERALD_400 }
const TONE_FLAT: Tone = { border: white(0.1), background: white(0.05), text: colors.mutedForeground }
const TONE_WARN: Tone = { border: alpha(AMBER_500, 0.4), background: alpha(AMBER_500, 0.1), text: AMBER_400 }

const OUTCOMES: Record<MovementSummary["outcome"], { label: string; tone: Tone }> = {
  progressed: { label: "Progressed", tone: TONE_GOOD },
  held: { label: "Held steady", tone: TONE_FLAT },
  adjust: { label: "Adjust", tone: TONE_WARN },
}

function formatVol(vol: number): string {
  if (vol >= 1000) return `${(vol / 1000).toFixed(1)}k`
  return String(Math.round(vol))
}

export function MovementComplete({
  exercise,
  sessions,
  sessionId,
  trainingStyle,
  isLastMovement,
  onContinue,
  onEditSets,
  onAddOptionalSet,
}: MovementCompleteProps) {
  const [prefs] = useState(() => loadProgressionPrefs())
  const [showDetails, setShowDetails] = useState(false)
  const poExercise = exercise as PoExercise
  const poSessions = sessions as unknown as PoSession[]
  const overrides = progressionOverridesForStyle(trainingStyle, prefs.exercises[exercise.name.trim().toLowerCase()])

  const summary = summarizeMovementPerformance({
    exercise: poExercise,
    sessions: poSessions,
    overrides,
    excludeSessionId: sessionId,
  })
  // The live engine still offers an optional extra set when every safety gate passes.
  const live = calculateNextSetRecommendation({
    exercise: poExercise,
    sessions: poSessions,
    overrides,
    excludeSessionId: sessionId,
  })
  const optionalSet = live.action === "optional_set" ? live.apply : null

  const outcome = OUTCOMES[summary.outcome]
  const effortScale = prefs.effortScale
  const medianEffortText =
    summary.medianRir != null
      ? effortScale === "rpe"
        ? `~RPE ${rirToRpe(summary.medianRir)}`
        : `~${summary.medianRir} RIR`
      : null

  const usesLoad = summary.bestSet?.weight != null && summary.bestSet.weight > 0
  const previous = getComparableExerciseHistory(poSessions, exercise.name, {
    excludeSessionId: sessionId,
    limit: 5,
    machineId: exercise.machineId ?? null,
  })
    .reverse()
    .map((entry) => ({
      label: entry.dateKey.slice(5).replace("-", "/"),
      value: usesLoad ? entry.topWeight : entry.totalReps,
    }))
    .filter((entry): entry is { label: string; value: number } => entry.value != null)
  const currentValue = usesLoad ? summary.bestSet?.weight : summary.totalReps
  const points = currentValue != null ? [...previous, { label: "Current", value: currentValue }].slice(-6) : previous.slice(-6)
  const first = points[0]?.value ?? null
  const last = points[points.length - 1]?.value ?? null
  const difference = first != null && last != null ? last - first : null
  const unit = usesLoad ? "lb" : "reps"
  const metric = usesLoad ? "Top working weight" : "Total reps"
  const machineName = machineLabel(exercise.machineId, exercise.machineName)
  const onScope = machineName ? ` on ${machineName}` : ""
  const direction =
    difference == null || points.length < 2
      ? "sparse"
      : Math.abs(difference) < (usesLoad ? 0.5 : 1)
        ? "flat"
        : difference > 0
          ? "up"
          : "down"
  const trendText =
    direction === "sparse"
      ? `One logged session${onScope} is not enough to show a ${metric.toLowerCase()} trend.`
      : direction === "flat"
        ? `${metric} is flat across the last ${points.length} logged sessions${onScope}.`
        : `${metric} is ${direction} ${Math.abs(difference ?? 0)} ${unit} across the last ${points.length} logged sessions${onScope}.`

  const stats = [
    { label: "Sets", value: String(summary.completedSets) },
    { label: "Total reps", value: String(summary.totalReps) },
    { label: "Volume", value: summary.volumeLb > 0 ? `${formatVol(summary.volumeLb)} lb` : "—" },
    { label: "Effort", value: medianEffortText ?? "Not rated" },
  ]

  return (
    <View style={styles.root}>
      <View style={styles.headSection}>
        <View style={styles.head}>
          <View style={styles.badge}>
            <Check size={sp(5.5)} color={colors.primary} strokeWidth={2} />
          </View>
          <View style={styles.headText}>
            <T v="base" w="semibold" accessibilityRole="header">
              Movement complete
            </T>
            <T v="xs" c={mutedFg(0.65)} numberOfLines={1}>
              {exercise.name}
            </T>
            {exercise.machineId ? (
              <View style={styles.machine}>
                <MachineBrandChip machineId={exercise.machineId} machineName={exercise.machineName} />
              </View>
            ) : null}
          </View>
          <Pill tone={outcome.tone} label={outcome.label} />
        </View>
        <View style={styles.stats}>
          {stats.map((stat, index) => (
            <View key={stat.label} style={[styles.stat, index > 0 ? styles.statDivider : null]}>
              <T v="sm" w="semibold" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {stat.value}
              </T>
              <T size={px(10)} w="medium" c={colors.mutedForeground} numberOfLines={1}>
                {stat.label}
              </T>
            </View>
          ))}
        </View>
        <View style={styles.tags}>
          <View style={styles.styleTag}>
            <T size={px(10)} w="semibold" c={colors.mutedForeground}>
              {TRAINING_STYLE_DEFINITIONS[trainingStyle].label}
            </T>
          </View>
          {summary.bestSet ? (
            <T size={px(10)} c={mutedFg(0.6)}>
              Best:{" "}
              {summary.bestSet.weight != null && summary.bestSet.weight > 0
                ? `${formatLoad(summary.bestSet.weight)} lb × ${summary.bestSet.reps}`
                : `${summary.bestSet.reps} reps`}
            </T>
          ) : null}
          {summary.newBest ? (
            <View style={styles.newBest}>
              <T size={px(10)} w="semibold" c={EMERALD_400}>
                {summary.newBest.text}
              </T>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.trendSection}>
        <View style={styles.trendHead}>
          <View style={styles.shrink}>
            <T v="xs" w="medium" c={colors.mutedForeground} accessibilityRole="header">
              Recent trend
            </T>
            <T v="xs" w="semibold" c={fg(0.9)}>
              {metric}
            </T>
            {machineName ? (
              <T size={px(10)} c={mutedFg(0.55)}>
                on {machineName}
              </T>
            ) : null}
          </View>
          <T
            size={px(11)}
            w="medium"
            c={direction === "up" ? EMERALD_400 : direction === "down" ? AMBER_400 : mutedFg(0.55)}
          >
            Last {points.length} logged session{points.length === 1 ? "" : "s"}
          </T>
        </View>
        <TrendChart points={points} summary={trendText} />
        {points.length > 1 ? (
          <T size={px(10)} c={mutedFg(0.6)} style={styles.trendNote}>
            {trendText} Logged results can vary by reps and effort.
          </T>
        ) : null}
      </View>

      <View style={styles.next} accessibilityLabel="Next time on this exercise">
        <T v="xs" w="semibold" c={colors.primary}>
          Next time
        </T>
        <T v="sm" w="semibold" style={styles.nextLine}>
          {summary.nextSession.headline}
        </T>
        <T size={px(11)} c={mutedFg(0.7)} style={styles.nextDetail}>
          {formatCoachDetail(summary.nextSession, effortScale)}
          {summary.nextSession.goal ? ` · ${summary.nextSession.goal}` : ""}
        </T>
      </View>

      {summary.flags.pain || summary.flags.technique ? (
        <View style={styles.flag}>
          <TriangleAlert size={sp(3.5)} color={AMBER_400} strokeWidth={2} />
          <T size={px(11)} w="medium" c={AMBER_400} style={styles.shrink}>
            {summary.flags.pain ? "Pain was flagged in this movement." : "Technique was flagged in this movement."}
          </T>
        </View>
      ) : null}

      {optionalSet ? (
        <Press onPress={() => onAddOptionalSet(optionalSet.weight, optionalSet.reps)} style={[cardSurface, styles.optional]}>
          <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
          <T v="xs" w="semibold" c={colors.primary} style={styles.optionalText}>
            Optional: one more set — you had reps left on that last one
          </T>
        </Press>
      ) : null}

      {/* One block with the list, so the closed list adds no gap. */}
      <View>
        <Press
          onPress={() => setShowDetails((value) => !value)}
          style={[cardSurface, styles.breakdown]}
          accessibilityState={{ expanded: showDetails }}
        >
          <T v="xs" w="semibold" c={colors.mutedForeground}>
            Set breakdown
          </T>
          <T v="xs" tabular c={mutedFg(0.7)}>
            {summary.setComparisons.length} {summary.setComparisons.length === 1 ? "set" : "sets"} ·{" "}
            {showDetails ? "Hide" : "View"}
          </T>
        </Press>

        <Collapse open={showDetails} lazy duration={BREAKDOWN_MS}>
          <View style={styles.sets}>
            {summary.setComparisons.map((set) => (
              <View key={set.setNumber} style={[cardSurface, styles.setRow]}>
                <View style={styles.headText}>
                  <T v="xs" w="semibold">
                    Set {set.setNumber}
                  </T>
                  <T size={px(11)} tabular c={colors.mutedForeground}>
                    {set.currentWeight != null && set.currentWeight > 0 ? `${formatLoad(set.currentWeight)} lb × ` : ""}
                    {set.currentReps} reps
                    {set.previousReps != null
                      ? ` · last ${set.previousWeight != null ? `${formatLoad(set.previousWeight)} lb × ` : ""}${set.previousReps}`
                      : " · first baseline"}
                  </T>
                </View>
                <Pill
                  tone={set.outcome === "progressed" ? TONE_GOOD : set.outcome === "adjust" ? TONE_WARN : TONE_FLAT}
                  label={set.label}
                />
              </View>
            ))}
          </View>
        </Collapse>
      </View>

      <View style={styles.actions}>
        <Press onPress={onEditSets} style={styles.edit}>
          <Pencil size={sp(3.5)} color={colors.foreground} strokeWidth={2} />
          <T v="xs" w="medium">
            Edit sets
          </T>
        </Press>
        <Press onPress={onContinue} feedback="medium" style={[styles.continue, ctaSurface]}>
          <T v="xs" w="semibold" c={colors.primary} numberOfLines={1} style={styles.shrink}>
            {isLastMovement ? "Finish movement" : "Continue to next exercise"}
          </T>
          <ArrowRight size={sp(3.5)} color={colors.primary} strokeWidth={2} />
        </Press>
      </View>
    </View>
  )
}

function Pill({ tone, label }: { tone: Tone; label: string }) {
  return (
    <View style={[styles.pill, { borderColor: tone.border, backgroundColor: tone.background }]}>
      <T size={px(11)} w="semibold" tabular c={tone.text}>
        {label}
      </T>
    </View>
  )
}

function TrendChart({ points, summary }: { points: Array<{ label: string; value: number }>; summary: string }) {
  if (points.length < 2) {
    return (
      <View style={styles.trendEmpty}>
        <T size={px(11)} c={colors.mutedForeground} style={styles.centerText}>
          {summary}
        </T>
      </View>
    )
  }
  const values = points.map((point) => point.value)
  const min = Math.min(...values)
  const span = Math.max(...values) - min || 1
  const left = 12
  const right = 288
  const top = 18
  const bottom = 66
  const coords = points.map((point, index) => ({
    ...point,
    x: left + (index / Math.max(1, points.length - 1)) * (right - left),
    y: bottom - ((point.value - min) / span) * (bottom - top),
  }))
  return (
    <View style={styles.chart} accessibilityRole="image" accessibilityLabel={summary}>
      <Svg width="100%" height="100%" viewBox="0 0 300 94">
        <Line x1={left} y1={bottom} x2={right} y2={bottom} stroke={colors.primary} strokeOpacity={0.12} />
        <Polyline
          points={coords.map((point) => `${point.x},${point.y}`).join(" ")}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((point, index) => (
          <G key={`${point.label}-${index}`}>
            <Circle cx={point.x} cy={point.y} r={3.5} fill={colors.primary} />
            <SvgText
              x={point.x}
              y={Math.max(10, point.y - 7)}
              textAnchor="middle"
              fill={colors.primary}
              fontSize={ui(8)}
              fontFamily={fontFamily.bold}
            >
              {point.value}
            </SvgText>
            <SvgText
              x={point.x}
              y={86}
              textAnchor="middle"
              fill={colors.primary}
              fillOpacity={0.48}
              fontSize={ui(8)}
              fontFamily={fontFamily.regular}
            >
              {point.label}
            </SvgText>
          </G>
        ))}
      </Svg>
    </View>
  )
}

const BREAKDOWN_MS = 340

const styles = StyleSheet.create({
  root: { gap: sp(2.5), paddingVertical: sp(2) },
  shrink: { flexShrink: 1 },
  centerText: { textAlign: "center" },
  headSection: { borderBottomWidth: 1, borderBottomColor: white(0.1), paddingHorizontal: sp(1), paddingBottom: sp(3) },
  head: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  badge: {
    width: sp(11),
    height: sp(11),
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: primary(0.3),
    backgroundColor: primary(0.15),
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1, minWidth: 0 },
  machine: { marginTop: sp(1) },
  pill: { borderRadius: radius.full, borderWidth: 1, paddingHorizontal: sp(2.5), paddingVertical: sp(1) },
  stats: { marginTop: sp(3), flexDirection: "row" },
  stat: { flex: 1, minWidth: 0, alignItems: "center", paddingHorizontal: sp(1.5), paddingVertical: sp(1) },
  statDivider: { borderLeftWidth: 1, borderLeftColor: white(0.1) },
  tags: { marginTop: sp(2), flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: sp(1.5) },
  styleTag: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.05),
    paddingHorizontal: sp(2),
    paddingVertical: sp(0.5),
  },
  newBest: {
    borderRadius: radius.md,
    backgroundColor: alpha(EMERALD_500, 0.1),
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
  },
  trendSection: { borderBottomWidth: 1, borderBottomColor: white(0.1), paddingBottom: sp(2) },
  trendHead: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(3), paddingHorizontal: sp(1) },
  trendEmpty: {
    height: sp(20),
    alignItems: "center",
    justifyContent: "center",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingHorizontal: sp(3),
  },
  chart: { height: sp(24), width: "100%" },
  trendNote: { paddingHorizontal: sp(1), lineHeight: px(10) * 1.625 },
  next: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: primary(0.2),
    backgroundColor: primary(0.06),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  nextLine: { marginTop: sp(0.5) },
  nextDetail: { marginTop: sp(0.5), lineHeight: px(11) * 1.375 },
  flag: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderBottomWidth: 1,
    borderBottomColor: alpha(AMBER_500, 0.2),
    paddingHorizontal: sp(1),
    paddingBottom: sp(2.5),
  },
  optional: {
    marginTop: sp(2),
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderStyle: "dashed",
    borderColor: primary(0.3),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  optionalText: { flexShrink: 1, textAlign: "center" },
  breakdown: {
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(3),
  },
  sets: { gap: sp(1.5), paddingTop: sp(2.5) },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  actions: { marginTop: sp(0.5), flexDirection: "row", alignItems: "stretch", gap: sp(2) },
  edit: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(3),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  continue: {
    flex: 1,
    minWidth: 0,
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(3),
    borderRadius: radius.lg,
  },
})
