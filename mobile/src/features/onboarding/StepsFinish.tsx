import { SetupEmblem } from "./SetupEmblem"
import { ChevronRight, Dumbbell, Flame, Watch } from "lucide-react-native"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import { PACE_LABELS } from "@/lib/onboarding/nutrition"
import { TRAINING_GOAL_DEFINITIONS, resolveStyleForGoal } from "@/lib/onboarding/training"
import { selectedSplit, type WizardStep } from "@/lib/onboarding/wizard"
import { TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS } from "@/lib/workouts/training-style"

import { AREA_COLOR, MACRO_COLOR, STEP_AREA } from "~/features/onboarding/areas"
import { HoldToCommit } from "~/features/onboarding/HoldToCommit"
import {
  InstrumentRing,
  StepHeading,
  areaCard,
  rise,
  useArea,
  usePop,
  useRingSize,
  useWizard,
} from "~/features/onboarding/parts"
import { firstNameOf } from "~/features/onboarding/StepsIntro"
import { colors, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const PHASE_LABEL = { cut: "Cut", maintain: "Maintain", bulk: "Bulk" } as const

/* ─── commit ─────────────────────────────────────────────── */

export function CommitStep() {
  const { draft, plan, prefill, editFromReview, commit, saveState, saveError } = useWizard()
  const { color } = useArea()
  const pop = usePop(4)
  const busy = saveState === "saving"
  const done = saveState === "saved"

  if (!plan || !draft.mode || !draft.trainingGoal) {
    return (
      <View style={styles.step}>
        <StepHeading step="commit" title="A few answers are missing">
          Go back and finish the earlier steps before committing to the plan.
        </StepHeading>
      </View>
    )
  }

  const goal = TRAINING_GOAL_DEFINITIONS[draft.trainingGoal]
  const style = TRAINING_STYLE_DEFINITIONS[resolveStyleForGoal(draft.trainingGoal, prefill.trainingStyle)]
  const split = TRAINING_SPLIT_DEFINITIONS[selectedSplit(draft)]
  const { targets } = plan
  const period = prefill.workCycleEnabled ? "rotation" : "week"

  const rows: { label: string; value: string; detail?: string; step: WizardStep }[] = [
    {
      label: "Phase",
      value: PHASE_LABEL[draft.mode],
      detail: plan.edited ? "Custom targets" : draft.mode === "maintain" ? undefined : `${PACE_LABELS[draft.pace]} pace`,
      step: "phase",
    },
    {
      label: "Daily target",
      value: `${targets.calories.toLocaleString("en-US")} cal`,
      detail: `${targets.protein}g P · ${targets.fat}g F · ${targets.carbs}g C`,
      step: "plan",
    },
    { label: "Training", value: goal.label, detail: style.shortLabel, step: "training-goal" },
    { label: "Frequency", value: `${draft.trainingDays} days per ${period}`, step: "frequency" },
    { label: "Split", value: split.label, step: "split" },
  ]

  return (
    <View style={styles.commit}>
      <StepHeading step="commit" title="Ready to lock in?">
        Tap a row to make changes. Hold the fingerprint to save, then plan your first {period}.
      </StepHeading>

      <Animated.View entering={rise(2)} style={areaCard(color)} accessibilityLabel="Your plan">
        <View style={styles.rows}>
          {rows.map((row, index) => {
            const { color: tone, icon: Icon } = STEP_AREA[row.step]
            return (
              <Press
                key={row.label}
                disabled={busy || done}
                onPress={() => editFromReview(row.step)}
                pressedScale={0.99}
                accessibilityLabel={`${row.label}: ${row.value}${row.detail ? `, ${row.detail}` : ""}. Change`}
                style={[styles.row, index > 0 && styles.rowDivider]}
              >
                <Icon color={tone} size={18} strokeWidth={1.8} />
                <View style={styles.rowText}>
                  <T size={12} w="medium" c="#acb8c2">{row.label}</T>
                </View>
                <View style={styles.rowReading}>
                  <T size={15} w="semibold" style={styles.rowValue}>
                    {row.value}
                  </T>
                  {row.detail ? (
                    <T size={px(11)} tabular c="#a6b2bd" style={styles.rowDetail}>
                      {row.detail}
                    </T>
                  ) : null}
                </View>
                <ChevronRight size={sp(3.5)} color={mutedFg(0.45)} strokeWidth={2} />
              </Press>
            )
          })}
        </View>
      </Animated.View>

      <View style={styles.holdArea}>
        <Animated.View style={pop}>
          <HoldToCommit onCommit={commit} busy={busy} done={done} />
        </Animated.View>
        <Animated.View entering={rise(5)}>
          <T v="hudTitle" size={11} c={color} style={styles.holdLabel} accessibilityLiveRegion="polite">
            {done ? "Locked in" : busy ? "Saving your plan" : "Hold to lock in"}
          </T>
        </Animated.View>
        {saveState === "error" ? (
          <T v="xs" c={colors.destructive} accessibilityRole="alert" style={styles.saveError}>
            {saveError || "Could not save your plan."} Hold again to retry.
          </T>
        ) : null}
      </View>
    </View>
  )
}

/* ─── done ───────────────────────────────────────────────── */

export function DoneStep() {
  const { prefill, plan, mode, draft } = useWizard()
  const { color } = useArea()
  const ringSize = useRingSize()
  const firstName = firstNameOf(prefill.name)
  const { googleHealth, garmin, others } = prefill.wearables
  const source = googleHealth.connected ? "Google Health" : garmin.connected ? "Garmin" : (others[0] ?? null)
  const period = prefill.workCycleEnabled ? "rotation" : "week"
  const split = TRAINING_SPLIT_DEFINITIONS[selectedSplit(draft)]
  const style = draft.trainingGoal ? TRAINING_STYLE_DEFINITIONS[resolveStyleForGoal(draft.trainingGoal, prefill.trainingStyle)] : null

  return (
    <View style={styles.centered}>
      <SetupEmblem />
      <Animated.View entering={rise(1)}>
        <T size={32} w="bold" style={styles.display} accessibilityRole="header">
          {mode === "redo" ? "Plan updated." : firstName ? `You’re set, ${firstName}.` : "You’re set."}
        </T>
        <T size={15} c="#b4bdc6" style={styles.body}>
          Your food log and workout coach now use these targets.
        </T>
      </Animated.View>
      <Animated.View entering={rise(2)} style={[areaCard(color, true), styles.ringsCard]} accessibilityLabel="Saved targets">
        <View style={styles.rings}>
          <InstrumentRing
            index={0}
            size={ringSize}
            icon={Watch}
            color={AREA_COLOR.move}
            fraction={source ? 1 : 0}
            value={source ? "Live" : "Off"}
            label="Sync"
            caption={source ?? "Manual"}
          />
          <InstrumentRing
            index={1}
            size={ringSize}
            icon={Flame}
            color={AREA_COLOR.food}
            fraction={plan ? 1 : 0}
            value={plan ? plan.targets.calories.toLocaleString("en-US") : "—"}
            label="Fuel"
            caption="cal per day"
          />
          <InstrumentRing
            index={2}
            size={ringSize}
            icon={Dumbbell}
            color={AREA_COLOR.accent}
            fraction={1}
            value={`${draft.trainingDays}×`}
            label="Train"
            caption={`per ${period}`}
          />
        </View>

        {plan ? (
          <View style={styles.summary}>
            <View style={styles.summaryRow}>
              <T v="hudLabel" size={11}>Macros</T>
              <T v="xs" tabular c={colors.mutedForeground}>
                <T v="xs" w="semibold" tabular>
                  {plan.targets.protein}
                </T>{" "}
                <T v="xs" w="bold" c={MACRO_COLOR.protein}>
                  P
                </T>
                {" · "}
                <T v="xs" w="semibold" tabular>
                  {plan.targets.fat}
                </T>{" "}
                <T v="xs" w="bold" c={MACRO_COLOR.fat}>
                  F
                </T>
                {" · "}
                <T v="xs" w="semibold" tabular>
                  {plan.targets.carbs}
                </T>{" "}
                <T v="xs" w="bold" c={MACRO_COLOR.carbs}>
                  C
                </T>
              </T>
            </View>
            <View style={[styles.summaryRow, styles.summaryDivider, styles.summaryLast]}>
              <T v="hudLabel" size={11}>Training</T>
              <T v="xs" c={colors.mutedForeground} style={styles.summaryValue}>
                <T v="xs" w="semibold">
                  {split.label}
                </T>
                {style ? ` · ${style.shortLabel}` : null}
              </T>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingTop: 16, paddingBottom: 28 },
  commit: { flexGrow: 1, paddingTop: 16, paddingBottom: 22 },
  rows: { paddingHorizontal: 16, paddingVertical: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 51, paddingVertical: 9 },
  rowDivider: { borderTopWidth: 1, borderTopColor: white(0.075) },
  rowText: { flex: 1 },
  rowReading: { alignItems: "flex-end", maxWidth: "59%" },
  rowValue: { letterSpacing: -0.25, textAlign: "right" },
  rowDetail: { textAlign: "right" },
  holdArea: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingTop: 25 },
  holdLabel: { marginTop: 12, textAlign: "center" },
  saveError: { marginTop: sp(2), maxWidth: rem(20), textAlign: "center" },
  centered: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
  display: { lineHeight: 38, letterSpacing: -1.3, textAlign: "center", color: "#f6f8fa" },
  body: { marginTop: 10, lineHeight: 22, textAlign: "center", alignSelf: "center", maxWidth: 320 },
  ringsCard: { marginTop: 25, padding: 14 },
  rings: { flexDirection: "row", gap: 4 },
  summary: { marginTop: sp(4), borderTopWidth: 1, borderTopColor: white(0.06), paddingHorizontal: sp(1.5) },
  summaryRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3), paddingVertical: sp(2) },
  summaryDivider: { borderTopWidth: 1, borderTopColor: white(0.06) },
  summaryLast: { paddingBottom: 0 },
  summaryValue: { textAlign: "right", flexShrink: 1, minWidth: 0 },
})
