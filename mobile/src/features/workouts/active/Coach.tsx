/**
 * The progressive overload coach under the set table (src/components/workouts/ProgressiveOverloadCoach.tsx):
 * how each logged set compares with last time, what to do next, and why. A live recommendation is written into
 * the next open set on its own. The live workout rates effort inside the set row, so the web's separate effort
 * dialog (shown only without `inlineEffort`) is not part of this port.
 *
 * Motion follows the web: the "why" dialog's two disclosures grow open in place (`Disclosure`, 340ms) with the
 * chevron turning over (`--motion-base`), and the dialog stays on screen while it closes. Phone-only, where the
 * web snaps: a new recommendation cross-fades into the old one's place, and each set's comparison chip fades in.
 */
import {
  COACH_STATUS_LABELS,
  REASON_CODE_LABELS,
  calculateNextSetRecommendation,
  compareCompletedSets,
  describeEffortTarget,
  formatCoachDetail,
  getComparableExerciseHistory,
  normalizeExerciseKey,
  type CoachRecommendation,
  type CoachStatus,
  type PoExercise,
  type PoSession,
} from "@/lib/workouts/progressive-overload"
import { progressionOverridesForStyle, TRAINING_STYLE_DEFINITIONS, type TrainingStyle } from "@/lib/workouts/training-style"
import { LinearGradient } from "expo-linear-gradient"
import { ChevronDown, CircleHelp, TrendingUp } from "lucide-react-native"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { apiSend } from "~/data/query"
import type { SessionExercise, WorkoutSession } from "~/features/workouts/types"
import { alpha, colors, fg, mutedFg, px, radius, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { Segmented } from "~/ui/Field"
import { ease, enter, exit, timing } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

import { Turn } from "../motion"
import { loadProgressionPrefs, saveExerciseOverride, saveProgressionPrefs } from "./storage"
import { AwDialog, cardSurface, ctaSurface, primary } from "./ui"

export type SetEffortPatch = {
  rir?: number | null
  rirSkipped?: boolean
  techniqueFlag?: boolean
  painFlag?: boolean
}

type CoachContext = {
  exercise: SessionExercise
  sessions: WorkoutSession[]
  sessionId: string
  trainingStyle: TrainingStyle
}

export type CoachProps = CoachContext & {
  setCount: number
  onApplyToNextSet: (weight: number | null, reps: number | null, auto?: boolean) => void
  onAddOptionalSet: (weight: number | null, reps: number | null) => void
  /** Open the "why" dialog, which the live workout draws over itself. */
  onOpenWhy: () => void
}

const EMERALD_400 = "#34d399"
const EMERALD_500 = "#10b981"
const AMBER_400 = "#fbbf24"
const AMBER_500 = "#f59e0b"
const ROSE_400 = "#fb7185"
const ROSE_500 = "#f43f5e"

type Tone = { border: string; background: string; text: string }
const STATUS_TONES: Record<CoachStatus, Tone> = {
  calibration: { border: alpha(AMBER_500, 0.4), background: alpha(AMBER_500, 0.1), text: AMBER_400 },
  push: { border: primary(0.4), background: primary(0.12), text: colors.primary },
  hold: { border: white(0.1), background: white(0.05), text: colors.mutedForeground },
  "back-off": { border: alpha(ROSE_500, 0.4), background: alpha(ROSE_500, 0.1), text: ROSE_400 },
  "on-track": { border: alpha(EMERALD_500, 0.4), background: alpha(EMERALD_500, 0.1), text: EMERALD_400 },
  "new-best": { border: primary(0.5), background: primary(0.15), text: colors.primary },
}

const REP_RANGE_PRESETS = [
  { repMin: 6, repMax: 10, label: "6–10" },
  { repMin: 8, repMax: 12, label: "8–12" },
  { repMin: 10, repMax: 15, label: "10–15" },
]

const MODE_CONTEXT: Record<TrainingStyle, string> = {
  science_based: "Science-Based balances load, reps, and effort across an adaptive number of sets.",
  classic: "Classic favors heavier, near-failure work with two working sets per exercise.",
  strength: "Strength 5×5 keeps the reps at five and moves the weight up once all five sets land.",
  general: "General fitness keeps three easier sets per exercise, well short of failure.",
}

/** Fire-and-forget audit event; recommendations must never block logging. */
function postRecommendationEvent(
  rec: CoachRecommendation,
  sessionId: string,
  exerciseName: string,
  status: "shown" | "applied",
) {
  apiSend("POST", "/api/progression-recommendations", {
    sessionId,
    targetExerciseKey: normalizeExerciseKey(exerciseName),
    sourceExerciseKey: rec.sourceExerciseKey,
    sourceSessionIds: rec.sourceSessionIds,
    recommendationType: rec.kind,
    suggestedLoadLb: rec.loadLb,
    suggestedRepMin: rec.repMin,
    suggestedRepMax: rec.repMax,
    targetRir: rec.targetRir,
    optionalSetCount: rec.action === "optional_set" ? 1 : 0,
    confidence: rec.confidence,
    reasonCodes: rec.reasonCodes,
    explanation: rec.explanation.join(" "),
    status,
  }).catch(() => {})
}

/** The recommendation for a movement as things stand, with the lifter's stored preferences applied. */
function useRecommendation({ exercise, sessions, sessionId, trainingStyle }: CoachContext) {
  const prefs = loadProgressionPrefs()
  const override = prefs.exercises[normalizeExerciseKey(exercise.name)]
  const rec = calculateNextSetRecommendation({
    exercise: exercise as PoExercise,
    sessions: sessions as unknown as PoSession[],
    overrides: progressionOverridesForStyle(trainingStyle, override),
    excludeSessionId: sessionId,
  })
  return { prefs, override, rec, disabled: !prefs.coachEnabled || override?.disabled === true }
}

export function Coach({
  exercise,
  sessions,
  sessionId,
  trainingStyle,
  setCount,
  onApplyToNextSet,
  onAddOptionalSet,
  onOpenWhy,
}: CoachProps) {
  const { prefs, rec, disabled } = useRecommendation({ exercise, sessions, sessionId, trainingStyle })
  const shownKey = useRef<string | null>(null)
  const autoAppliedKey = useRef<string | null>(null)

  /* Plug the suggested weight and reps into the next open set, with no Accept tap. Only live (post-set)
     recommendations do this: the session planner already wrote per-set targets before the first set. */
  useEffect(() => {
    if (disabled) return
    if (rec.kind !== "next-set") return
    const apply = rec.apply
    if (!apply || apply.addSet) return
    if (apply.weight == null && apply.reps == null) return
    const key = `${sessionId}:${exercise.id}:${apply.weight ?? "x"}:${apply.reps ?? "x"}:${rec.action}`
    if (autoAppliedKey.current === key) return
    autoAppliedKey.current = key
    onApplyToNextSet(apply.weight, apply.reps, true)
    postRecommendationEvent(rec, sessionId, exercise.name, "applied")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply once per recommendation fingerprint
  }, [disabled, rec.kind, rec.action, rec.apply?.weight, rec.apply?.reps, sessionId, exercise.id])

  // Audit "shown" once per movement per session.
  useEffect(() => {
    if (disabled) return
    const key = `${sessionId}:${exercise.id}`
    if (shownKey.current === key) return
    shownKey.current = key
    postRecommendationEvent(rec, sessionId, exercise.name, "shown")
    // eslint-disable-next-line react-hooks/exhaustive-deps -- audit once per movement
  }, [disabled, sessionId, exercise.id])

  if (disabled) return null

  const apply = rec.apply
  const contextLine = rec.basedOn || rec.sourceLabel || rec.goal
  const setComparisons = compareCompletedSets({
    exercise: exercise as PoExercise,
    sessions: sessions as unknown as PoSession[],
    excludeSessionId: sessionId,
  })
  const tone = STATUS_TONES[rec.status]

  return (
    <View style={styles.strip} accessibilityLabel="Progressive overload coach">
      <LinearGradient
        colors={["transparent", primary(0.35), "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.hairline}
      />
      <View style={styles.head}>
        <View style={styles.headTitle}>
          <TrendingUp size={sp(3.5)} color={primary(0.8)} strokeWidth={2} />
          <T v="xs" w="semibold" numberOfLines={1} accessibilityRole="header" style={styles.shrink}>
            {trainingStyle === "classic" ? "Classic overload" : "Progress & next step"}
          </T>
          <View style={[styles.status, { borderColor: tone.border, backgroundColor: tone.background }]}>
            <T size={px(10)} w="semibold" c={tone.text}>
              {COACH_STATUS_LABELS[rec.status]}
            </T>
          </View>
        </View>
        <Press onPress={onOpenWhy} style={styles.help} hitSlop={8} accessibilityLabel="Why this recommendation?">
          <CircleHelp size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
        </Press>
      </View>

      {setComparisons.length > 0 ? (
        <Animated.View entering={enter.fade} exiting={exit.fade} accessibilityLabel="Progress by set">
          <T size={px(11)} c={colors.mutedForeground} style={styles.compareLabel}>
            Compared with the same set last time
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.compareRow}>
            <LayoutAnimationConfig skipEntering>
              {setComparisons.map((comparison) => {
                const chip =
                  comparison.outcome === "progressed"
                    ? { border: alpha(EMERALD_500, 0.35), background: alpha(EMERALD_500, 0.1), text: EMERALD_400 }
                    : comparison.outcome === "adjust"
                      ? { border: alpha(AMBER_500, 0.35), background: alpha(AMBER_500, 0.1), text: AMBER_400 }
                      : { border: white(0.1), background: white(0.025), text: colors.mutedForeground }
                return (
                  <Animated.View
                    key={comparison.setNumber}
                    entering={enter.fade}
                    style={[styles.compareChip, { borderColor: chip.border, backgroundColor: chip.background }]}
                  >
                    <T size={px(11)} w="semibold" tabular c={chip.text}>
                      Set {comparison.setNumber}: {comparison.label}
                    </T>
                  </Animated.View>
                )
              })}
            </LayoutAnimationConfig>
          </ScrollView>
        </Animated.View>
      ) : null}

      <Swap swapKey={`${rec.kind}:${rec.headline}`}>
        {/* The strip's own spacing, kept inside the swap. */}
        <View style={styles.recommendationBlock}>
          <T v="xs" w="semibold" c={colors.primary}>
            {rec.kind === "next-set" ? "Do this next" : "Start here today"}
          </T>
          <View style={styles.recommendation}>
            <View style={styles.recommendationText}>
              <T v={setCount <= 3 ? "2xl" : "xl"} w="bold" style={setCount <= 3 ? styles.headline : styles.headlineSmall}>
                {rec.headline}
              </T>
              <T size={px(11)} c={colors.mutedForeground} style={styles.detail}>
                {formatCoachDetail(rec, prefs.effortScale)}
              </T>
            </View>
            {rec.delta ? (
              <View style={styles.delta}>
                <T v="xs" w="bold" tabular c={colors.primary}>
                  {rec.delta}
                </T>
              </View>
            ) : null}
          </View>

          {contextLine ? (
            <T size={px(11)} c={colors.mutedForeground} style={styles.why}>
              <T size={px(11)} w="semibold" c={fg(0.85)}>
                Why:{" "}
              </T>
              {contextLine}
            </T>
          ) : null}
        </View>
      </Swap>

      {apply?.addSet ? (
        <Press
          onPress={() => {
            onAddOptionalSet(apply.weight, apply.reps)
            postRecommendationEvent(rec, sessionId, exercise.name, "applied")
          }}
          style={[styles.applyButton, ctaSurface]}
        >
          <T v="xs" w="semibold" c={colors.primary}>
            {apply.label}
          </T>
        </Press>
      ) : apply ? (
        <View style={styles.ready}>
          <T size={px(11)} w="medium" c={colors.primary}>
            Ready to log: this target is already filled into your next set.
          </T>
        </View>
      ) : null}
    </View>
  )
}

/** "Why this recommendation?": the reasons, the data behind it, and this movement's settings. */
export function CoachWhy({
  open = true,
  exercise,
  sessions,
  sessionId,
  trainingStyle,
  onClose,
  onPrefsChange,
}: CoachContext & {
  /** False once the caller has dismissed it: it stays mounted a moment so the dialog can close. */
  open?: boolean
  onClose: () => void
  /** A stored preference changed: the live workout re-reads them. */
  onPrefsChange: () => void
}) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const [showHistory, setShowHistory] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const { prefs, override, rec } = useRecommendation({ exercise, sessions, sessionId, trainingStyle })

  const sourceName = rec.sourceExerciseKey || exercise.name
  // Same movement: only this machine's history, unless the estimate came from another machine.
  const machineScoped =
    normalizeExerciseKey(sourceName) === normalizeExerciseKey(exercise.name) &&
    !rec.reasonCodes.includes("MACHINE_TRANSFER_ESTIMATE")
  const history = getComparableExerciseHistory(sessions as unknown as PoSession[], sourceName, {
    excludeSessionId: sessionId,
    limit: 5,
    ...(machineScoped ? { machineId: exercise.machineId ?? null } : {}),
  })

  const activeRepPreset = REP_RANGE_PRESETS.find(
    (preset) => (override?.repMin ?? rec.repMin) === preset.repMin && (override?.repMax ?? rec.repMax) === preset.repMax,
  )
  const plainReasons = rec.reasonCodes
    .map((code) => REASON_CODE_LABELS[code])
    .filter((reason): reason is string => Boolean(reason))
    .slice(0, 2)
  const repTarget = rec.repMin === rec.repMax ? String(rec.repMin) : `${rec.repMin}–${rec.repMax}`
  const effortTarget =
    rec.targetRir === 0
      ? `Aim for ${repTarget} controlled reps. Going to failure is your call.`
      : `Aim for ${repTarget} reps a set. ${describeEffortTarget(rec.targetRir, prefs.effortScale)}.`
  const modeContext = MODE_CONTEXT[trainingStyle]
  const basis =
    rec.basedOn?.replace(/^Based on:\s*/i, "") ??
    rec.sourceLabel ??
    "Nothing comparable logged yet, so this is just a starting point."
  const title = `${COACH_STATUS_LABELS[rec.status]}: ${rec.headline}`

  return (
    <AwDialog open={mounted && open} onClose={onClose} label={title} closeButton maxWidth={sp(96)}>
      <ScrollView style={styles.whyScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.whyHeader}>
          <T v="base" w="semibold" accessibilityRole="header">
            {title}
          </T>
          <T v="sm" c={colors.mutedForeground}>
            {exercise.name} · {TRAINING_STYLE_DEFINITIONS[trainingStyle].label}
          </T>
        </View>

        <View style={styles.whyBody}>
          <View style={[cardSurface, styles.clip]}>
            <Reason
              term="Why"
              text={
                plainReasons.length > 0
                  ? plainReasons.join(". ")
                  : (rec.explanation[0] ?? "This best matches your current target.")
              }
            />
            <Reason term="Effort" text={effortTarget} />
            <Reason term="Based on" text={basis} last />
          </View>

          <T size={px(11)} c={colors.mutedForeground} style={styles.mode}>
            {modeContext}
          </T>

          {history.length > 0 ? (
            <View style={[cardSurface, styles.disclosure]}>
              <DisclosureHead open={showHistory} onPress={() => setShowHistory((value) => !value)}>
                <T v="xs" w="medium">
                  Recent workout data <T v="xs" c={mutedFg(0.6)}>({history.length})</T>
                </T>
              </DisclosureHead>
              <Collapse open={showHistory} duration={DISCLOSURE_MS}>
                <View style={styles.historyList}>
                  {history.map((entry) => (
                    <View key={entry.sessionId} style={styles.historyRow}>
                      <T size={px(11)} tabular c={mutedFg(0.7)}>
                        {entry.dateKey}
                      </T>
                      <T size={px(11)} tabular c={fg(0.85)} style={styles.historySets}>
                        {entry.sets
                          .slice(0, 4)
                          .map((set) => `${set.weight ?? "BW"}×${set.reps ?? 0}`)
                          .join(" · ")}
                        {entry.medianRir != null ? ` · ~${entry.medianRir} left` : ""}
                      </T>
                    </View>
                  ))}
                </View>
              </Collapse>
            </View>
          ) : null}

          <View style={[cardSurface, styles.disclosure]}>
            <DisclosureHead open={showSettings} onPress={() => setShowSettings((value) => !value)}>
              <T v="xs" w="medium">
                Customize recommendation
              </T>
              <T size={px(11)} c={mutedFg(0.7)} style={styles.disclosureHint}>
                Change this exercise’s rep range, effort target, or coach visibility.
              </T>
            </DisclosureHead>
            <Collapse open={showSettings} duration={DISCLOSURE_MS}>
              <View style={styles.settings}>
                <T v="xs" w="medium" c={colors.mutedForeground}>
                  Settings for this movement
                </T>
                <Setting label="Rep range">
                  <Segmented
                    value={activeRepPreset?.label ?? ""}
                    onChange={(label) => {
                      const preset = REP_RANGE_PRESETS.find((item) => item.label === label)
                      if (!preset) return
                      saveExerciseOverride(exercise.name, { repMin: preset.repMin, repMax: preset.repMax })
                      onPrefsChange()
                    }}
                    options={REP_RANGE_PRESETS.map((preset) => ({ value: preset.label, label: `${preset.label} reps` }))}
                  />
                </Setting>
                <Setting label="Effort target">
                  <Segmented
                    value={String(override?.targetRir ?? rec.targetRir)}
                    onChange={(rir) => {
                      saveExerciseOverride(exercise.name, { targetRir: Number(rir) })
                      onPrefsChange()
                    }}
                    options={(trainingStyle === "classic" ? [0, 1, 2, 3] : [1, 2, 3]).map((rir) => ({
                      value: String(rir),
                      label: `${rir} RIR${rir === 0 ? " · failure" : ""}`,
                    }))}
                  />
                </Setting>
                <Setting label="Effort scale">
                  <Segmented
                    value={prefs.effortScale}
                    onChange={(mode) => {
                      saveProgressionPrefs({ effortScale: mode })
                      onPrefsChange()
                    }}
                    options={[
                      { value: "rir", label: "RIR" },
                      { value: "rpe", label: "RPE" },
                    ]}
                  />
                </Setting>
                <Press
                  onPress={() => {
                    saveExerciseOverride(exercise.name, { disabled: !(override?.disabled === true) })
                    onPrefsChange()
                  }}
                  style={styles.hide}
                >
                  <T v="xs" w="medium" c={colors.mutedForeground}>
                    {override?.disabled ? "Re-enable coach for this movement" : "Hide coach for this movement"}
                  </T>
                </Press>
              </View>
            </Collapse>
          </View>
        </View>
      </ScrollView>
    </AwDialog>
  )
}

function Reason({ term, text, last = false }: { term: string; text: string; last?: boolean }) {
  return (
    <View style={[styles.reason, last ? null : styles.reasonDivider]}>
      <T v="xs" w="medium" c={colors.primary}>
        {term}
      </T>
      <T v="xs" c={fg(0.85)} style={styles.reasonText}>
        {text}
      </T>
    </View>
  )
}

function DisclosureHead({ open, onPress, children }: { open: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Press
      onPress={onPress}
      pressedScale={1}
      pressedOpacity={0.7}
      style={styles.disclosureHead}
      accessibilityState={{ expanded: open }}
    >
      <View style={styles.disclosureTitle}>{children}</View>
      <Turn open={open} duration={timing.base.duration} easing={ease}>
        <ChevronDown size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
      </Turn>
    </Press>
  )
}

function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.setting}>
      <T v="hudLabel">{label}</T>
      {children}
    </View>
  )
}

/** The web's `DISCLOSURE_MOTION_MS`. */
const DISCLOSURE_MS = 340

const styles = StyleSheet.create({
  strip: { marginTop: sp(6), gap: sp(2), borderTopWidth: 1, borderTopColor: white(0.06), paddingTop: sp(5) },
  hairline: { position: "absolute", left: sp(8), right: sp(8), top: -1, height: 1 },
  shrink: { flexShrink: 1 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2) },
  headTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  status: { borderRadius: radius.full, borderWidth: 1, paddingHorizontal: sp(2), paddingVertical: sp(0.5) },
  help: { width: sp(8), height: sp(8), borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  compareLabel: { marginBottom: sp(1) },
  compareRow: { gap: sp(1.5), paddingBottom: sp(0.5) },
  compareChip: { borderRadius: radius.lg, borderWidth: 1, paddingHorizontal: sp(2), paddingVertical: sp(1.5) },
  recommendationBlock: { gap: sp(2) },
  recommendation: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(3) },
  recommendationText: { flex: 1, minWidth: 0 },
  headline: { lineHeight: sp(6) * 1.1 },
  headlineSmall: { lineHeight: sp(5) * 1.1 },
  detail: { marginTop: sp(1) },
  delta: {
    marginBottom: sp(0.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: primary(0.15),
    backgroundColor: primary(0.1),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1),
  },
  why: { lineHeight: px(11) * 1.375 },
  applyButton: { height: sp(10), alignItems: "center", justifyContent: "center", borderRadius: radius.lg },
  ready: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: primary(0.2),
    backgroundColor: primary(0.07),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1.5),
  },
  whyScroll: { flexShrink: 1 },
  whyHeader: { gap: sp(1), paddingLeft: sp(4), paddingRight: sp(12), paddingTop: sp(4), paddingBottom: sp(3) },
  whyBody: { gap: sp(2.5), paddingHorizontal: sp(4), paddingBottom: sp(4) },
  clip: { overflow: "hidden" },
  reason: { paddingHorizontal: sp(3), paddingVertical: sp(2.5) },
  reasonDivider: { borderBottomWidth: 1, borderBottomColor: white(0.1) },
  reasonText: { marginTop: sp(0.5), lineHeight: sp(3) * 1.625 },
  mode: { paddingHorizontal: sp(1), lineHeight: px(11) * 1.625 },
  disclosure: { paddingHorizontal: sp(3), paddingVertical: sp(1.5) },
  disclosureHead: { minHeight: sp(9), flexDirection: "row", alignItems: "center", gap: sp(3) },
  disclosureTitle: { flex: 1, minWidth: 0 },
  disclosureHint: { marginTop: sp(0.5), lineHeight: px(11) * 1.375 },
  historyList: { marginHorizontal: -sp(3), marginTop: sp(1), borderTopWidth: 1, borderTopColor: white(0.1) },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    paddingHorizontal: sp(3),
    paddingVertical: sp(1.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
  },
  historySets: { flexShrink: 1, textAlign: "right" },
  settings: {
    marginHorizontal: -sp(3),
    gap: sp(2.5),
    borderTopWidth: 1,
    borderTopColor: white(0.1),
    paddingHorizontal: sp(3),
    paddingTop: sp(2.5),
    paddingBottom: sp(1.5),
  },
  setting: { gap: sp(1.5) },
  hide: { height: sp(9), alignItems: "center", justifyContent: "center" },
})
