/**
 * Lock in, and the last screen. Port of src/components/onboarding/StepsFinish.tsx.
 */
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
  CardHeading,
  InstrumentRing,
  Reading,
  StepHeading,
  areaCard,
  display,
  heroCard,
  relaxed,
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
  const { draft, plan, prefill, goTo, commit, saveState, saveError } = useWizard()
  const { color } = useArea()
  const pop = usePop(4)
  const firstName = firstNameOf(prefill.name)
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
      detail: draft.mode === "maintain" ? undefined : `${PACE_LABELS[draft.pace]} pace`,
      step: "phase",
    },
    {
      label: "Daily target",
      value: `${targets.calories.toLocaleString("en-US")} cal`,
      detail: `${targets.protein} P · ${targets.fat} F · ${targets.carbs} C`,
      step: "plan",
    },
    { label: "Training", value: goal.label, detail: style.shortLabel, step: "training-goal" },
    { label: "Schedule", value: `${draft.trainingDays} days a ${period}`, detail: split.label, step: "frequency" },
  ]

  return (
    <View style={styles.commit}>
      <StepHeading step="commit" title="Lock it in">
        This is the plan you built. Hold your finger on the print to make it a deal with yourself
        {firstName ? `, ${firstName}` : ""}.
      </StepHeading>

      <Animated.View entering={rise(2)} style={areaCard(color)} accessibilityLabel="Your plan">
        <View style={styles.planHead}>
          <CardHeading title="Your plan">
            <Reading>Tap a line to change it</Reading>
          </CardHeading>
        </View>
        <View style={styles.rows}>
          {rows.map((row, index) => {
            const tone = STEP_AREA[row.step].color
            return (
              <Press
                key={row.label}
                disabled={busy || done}
                onPress={() => goTo(row.step)}
                pressedScale={0.99}
                accessibilityLabel={`${row.label}: ${row.value}${row.detail ? `, ${row.detail}` : ""}. Change`}
                style={[styles.row, index > 0 && styles.rowDivider]}
              >
                {/* Each line carries the colour of the area it belongs to. */}
                <View style={[styles.rowDot, { backgroundColor: tone, boxShadow: `0 0 8px ${tone}99` }]} />
                <T v="hudMicro" style={styles.rowLabel}>
                  {row.label}
                </T>
                <View style={styles.rowText}>
                  <T v="sm" w="semibold" numberOfLines={1} style={styles.rowValue}>
                    {row.value}
                  </T>
                  {row.detail ? (
                    <T size={px(11)} tabular c={colors.mutedForeground} numberOfLines={1} style={styles.rowDetail}>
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
          <T v="hudTitle" style={styles.holdLabel} accessibilityLiveRegion="polite">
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
      <Animated.View entering={rise(0)}>
        <T v="hudMicro">{mode === "redo" ? "Plan updated" : "Your grid is live"}</T>
      </Animated.View>
      <Animated.View entering={rise(1)}>
        <T size={rem(1.75)} style={styles.display} accessibilityRole="header">
          {mode === "redo" ? "Plan updated." : firstName ? `You are in, ${firstName}.` : "You are in."}
        </T>
      </Animated.View>
      <Animated.View entering={rise(2)}>
        <T size={px(13)} c={colors.mutedForeground} style={styles.body}>
          These targets now drive your rings, your food log and the workout coach.
        </T>
      </Animated.View>

      {/* The same three instruments the welcome showed dark, now lit. */}
      <Animated.View entering={rise(3)} style={[heroCard(color), styles.ringsCard]} accessibilityLabel="What was set">
        <View style={styles.ringsHeading}>
          <CardHeading title="Now set">
            <Reading>3 instruments</Reading>
          </CardHeading>
        </View>
        <View style={styles.rings}>
          <InstrumentRing
            index={0}
            size={ringSize}
            icon={Watch}
            color={AREA_COLOR.move}
            fraction={source ? 1 : 0}
            value={source ? "Live" : "Off"}
            label="Sync"
            caption={source ? `/ ${source}` : "/ by hand"}
          />
          <InstrumentRing
            index={1}
            size={ringSize}
            icon={Flame}
            color={AREA_COLOR.food}
            fraction={plan ? 1 : 0}
            value={plan ? plan.targets.calories.toLocaleString("en-US") : "—"}
            label="Fuel"
            caption="/ cal a day"
          />
          <InstrumentRing
            index={2}
            size={ringSize}
            icon={Dumbbell}
            color={AREA_COLOR.accent}
            fraction={1}
            value={`${draft.trainingDays}×`}
            label="Train"
            caption={`/ a ${period}`}
          />
        </View>

        {plan ? (
          <View style={styles.summary}>
            <View style={styles.summaryRow}>
              <T v="hudMicro">Macros</T>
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
              <T v="hudMicro">Training</T>
              <T v="xs" c={colors.mutedForeground} numberOfLines={1} style={styles.summaryValue}>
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
  step: { paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(6) },
  commit: { flexGrow: 1, paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(4) },
  planHead: { paddingHorizontal: sp(3.5), paddingTop: sp(3) },
  rows: { marginTop: sp(1.5) },
  row: { flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingHorizontal: sp(3.5), paddingVertical: sp(2.5) },
  rowDivider: { borderTopWidth: 1, borderTopColor: white(0.06) },
  rowDot: { width: sp(1.5), height: sp(1.5), borderRadius: 999 },
  rowLabel: { width: rem(5.25) },
  rowText: { flex: 1, minWidth: 0 },
  rowValue: { lineHeight: rem(0.875) * 1.25 },
  rowDetail: { marginTop: sp(0.5) },
  holdArea: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingTop: sp(6) },
  holdLabel: { marginTop: sp(4), textAlign: "center" },
  saveError: { marginTop: sp(2), maxWidth: rem(20), textAlign: "center" },
  centered: { flexGrow: 1, justifyContent: "center", paddingHorizontal: sp(1), paddingVertical: sp(8) },
  display: { ...display, marginTop: sp(2), lineHeight: rem(1.75) * 1.1, color: colors.foreground },
  body: { marginTop: sp(3), maxWidth: rem(24), lineHeight: relaxed(px(13)) },
  ringsCard: { marginTop: sp(6), paddingHorizontal: sp(2), paddingTop: sp(3.5), paddingBottom: sp(4) },
  ringsHeading: { paddingHorizontal: sp(1.5) },
  rings: { marginTop: sp(4), flexDirection: "row", gap: sp(1) },
  summary: { marginTop: sp(4), borderTopWidth: 1, borderTopColor: white(0.06), paddingHorizontal: sp(1.5) },
  summaryRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3), paddingVertical: sp(2) },
  summaryDivider: { borderTopWidth: 1, borderTopColor: white(0.06) },
  summaryLast: { paddingBottom: 0 },
  summaryValue: { flexShrink: 1, minWidth: 0 },
})
