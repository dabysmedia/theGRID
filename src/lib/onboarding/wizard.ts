/**
 * Setup-wizard state: the answers collected so far, the plan they add up to, and
 * the payload posted when the user commits. Pure, so it is unit-tested and shared
 * by every step of the wizard.
 */

import { CALORIE_GOAL_MODES, type CalorieGoalMode } from "@/lib/calorie-goal-mode"
import { LB_PER_KG, isPlausibleWeighIn } from "@/lib/entry-limits"
import {
  ACTIVITY_LEVELS,
  AGE_MAX_YEARS,
  AGE_MIN_YEARS,
  CM_PER_INCH,
  HEIGHT_MAX_CM,
  HEIGHT_MIN_CM,
  PACES,
  SEXES,
  calorieTarget,
  formulaMaintenance,
  isMeasuredMaintenanceUsable,
  recommendMacros,
  roundKcal,
  suggestActivityLevel,
  validateMacroTargets,
  type ActivityLevel,
  type CalorieTarget,
  type MacroTargets,
  type MaintenanceSource,
  type MeasuredMaintenance,
  type Pace,
  type Sex,
} from "@/lib/onboarding/nutrition"
import {
  DEFAULT_TRAINING_DAYS,
  TRAINING_GOALS,
  clampTrainingDays,
  recommendSplit,
  trainingGoalForStyle,
  type TrainingGoal,
} from "@/lib/onboarding/training"
import type { OnboardingPrefill, OnboardingSubmission } from "@/lib/onboarding/types"
import { TRAINING_SPLITS, type TrainingSplit } from "@/lib/workouts/training-split"

export const WIZARD_STEPS = [
  "welcome",
  "devices",
  "phase",
  "weight",
  "body",
  "activity",
  "plan",
  "training-goal",
  "frequency",
  "split",
  "commit",
  "done",
] as const

export type WizardStep = (typeof WIZARD_STEPS)[number]

export type WizardDraft = {
  step: WizardStep
  mode: CalorieGoalMode | null
  /** In the profile's weight unit. */
  weight: number
  sex: Sex | null
  ageYears: number
  heightCm: number
  activity: ActivityLevel | null
  /** Null follows the automatic pick: measured when it is trustworthy, else formula. */
  maintenanceSource: MaintenanceSource | null
  pace: Pace
  /** Set once the user edits the recommended numbers. */
  customTargets: MacroTargets | null
  /** The plan step has already played its reveal. */
  planRevealed: boolean
  trainingGoal: TrainingGoal | null
  trainingDays: number
  /** Null follows the recommendation for the chosen frequency. */
  split: TrainingSplit | null
}

export const DEFAULT_WEIGHT = { lbs: 170, kg: 77 } as const
export const DEFAULT_AGE_YEARS = 30
/** 5′9″. */
export const DEFAULT_HEIGHT_CM = 69 * CM_PER_INCH

/** Where the wizard starts for this profile: saved answers first, synced data second. */
export function initialDraft(prefill: OnboardingPrefill): WizardDraft {
  return {
    step: "welcome",
    mode: prefill.calorieGoalMode ?? (prefill.returning ? prefill.suggestedCalorieGoalMode : null),
    weight: prefill.weight?.value ?? DEFAULT_WEIGHT[prefill.weightUnit],
    sex: prefill.sex,
    ageYears: prefill.ageYears ?? DEFAULT_AGE_YEARS,
    heightCm: prefill.heightCm ?? DEFAULT_HEIGHT_CM,
    activity: prefill.activityLevel ?? suggestActivityLevel(prefill.avgDailySteps),
    maintenanceSource: null,
    pace: "steady",
    customTargets: null,
    planRevealed: false,
    trainingGoal:
      prefill.trainingGoal ?? (prefill.returning ? trainingGoalForStyle(prefill.trainingStyle) : null),
    trainingDays: prefill.returning ? clampTrainingDays(prefill.trainingDays) : DEFAULT_TRAINING_DAYS,
    split: null,
  }
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value)
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

/**
 * A draft read back from storage (the wizard survives a reload and the round trip
 * to a health provider's sign-in). Anything malformed falls back to `base`.
 */
export function restoreDraft(base: WizardDraft, stored: unknown): WizardDraft {
  if (!stored || typeof stored !== "object") return base
  const s = stored as Record<string, unknown>
  if (!oneOf(WIZARD_STEPS, s.step) || s.step === "done") return base
  const targets = s.customTargets as MacroTargets | null | undefined
  const customTargets =
    targets &&
    typeof targets === "object" &&
    finite(targets.calories) &&
    finite(targets.protein) &&
    finite(targets.carbs) &&
    finite(targets.fat)
      ? {
          calories: targets.calories,
          protein: targets.protein,
          carbs: targets.carbs,
          fat: targets.fat,
        }
      : null
  return {
    step: s.step,
    mode: oneOf(CALORIE_GOAL_MODES, s.mode) ? s.mode : base.mode,
    weight: finite(s.weight) ? s.weight : base.weight,
    sex: oneOf(SEXES, s.sex) ? s.sex : base.sex,
    ageYears:
      finite(s.ageYears) && s.ageYears >= AGE_MIN_YEARS && s.ageYears <= AGE_MAX_YEARS
        ? Math.round(s.ageYears)
        : base.ageYears,
    heightCm:
      finite(s.heightCm) && s.heightCm >= HEIGHT_MIN_CM && s.heightCm <= HEIGHT_MAX_CM
        ? s.heightCm
        : base.heightCm,
    activity: oneOf(ACTIVITY_LEVELS, s.activity) ? s.activity : base.activity,
    maintenanceSource:
      s.maintenanceSource === "measured" || s.maintenanceSource === "formula"
        ? s.maintenanceSource
        : null,
    pace: oneOf(PACES, s.pace) ? s.pace : base.pace,
    customTargets,
    planRevealed: s.planRevealed === true,
    trainingGoal: oneOf(TRAINING_GOALS, s.trainingGoal) ? s.trainingGoal : base.trainingGoal,
    trainingDays: finite(s.trainingDays) ? clampTrainingDays(s.trainingDays) : base.trainingDays,
    split: oneOf(TRAINING_SPLITS, s.split) ? s.split : null,
  }
}

export function weightInLb(draft: Pick<WizardDraft, "weight">, prefill: Pick<OnboardingPrefill, "weightUnit">): number {
  return prefill.weightUnit === "kg" ? draft.weight * LB_PER_KG : draft.weight
}

export type DerivedPlan = {
  weightLb: number
  formulaKcal: number
  /** The measured figure, only when it is trustworthy enough to offer. */
  measured: MeasuredMaintenance | null
  source: MaintenanceSource
  maintenanceKcal: number
  target: CalorieTarget
  recommended: MacroTargets
  /** What will be saved: the user's edits, or the recommendation. */
  targets: MacroTargets
  edited: boolean
}

/** The plan the answers so far add up to, or null while an input is still missing. */
export function derivePlan(draft: WizardDraft, prefill: OnboardingPrefill): DerivedPlan | null {
  if (!draft.mode || !draft.sex || !draft.activity) return null
  const weightLb = weightInLb(draft, prefill)
  if (!isPlausibleWeighIn(weightLb)) return null

  const formulaKcal = formulaMaintenance(
    { sex: draft.sex, weightLb, heightCm: draft.heightCm, ageYears: draft.ageYears },
    draft.activity,
  )
  const measured = isMeasuredMaintenanceUsable(prefill.measured, formulaKcal) ? prefill.measured : null
  const source: MaintenanceSource =
    measured && draft.maintenanceSource !== "formula" ? "measured" : "formula"
  const maintenanceKcal = source === "measured" && measured ? roundKcal(measured.kcal) : formulaKcal

  const target = calorieTarget({
    maintenanceKcal,
    mode: draft.mode,
    pace: draft.pace,
    weightLb,
    sex: draft.sex,
  })
  const recommended = recommendMacros({
    calories: target.kcal,
    weightLb,
    heightCm: draft.heightCm,
    mode: draft.mode,
  })
  return {
    weightLb,
    formulaKcal,
    measured,
    source,
    maintenanceKcal,
    target,
    recommended,
    targets: draft.customTargets ?? recommended,
    edited: draft.customTargets != null,
  }
}

/** The split that will be saved: the user's pick, or the recommendation. */
export function selectedSplit(draft: WizardDraft): TrainingSplit {
  return draft.split ?? recommendSplit(draft.trainingDays, draft.trainingGoal ?? "hypertrophy")
}

/** Whether the step's own question has an answer, i.e. Continue is allowed. */
export function isStepComplete(
  step: WizardStep,
  draft: WizardDraft,
  prefill: OnboardingPrefill,
): boolean {
  switch (step) {
    case "phase":
      return draft.mode != null
    case "weight":
      return isPlausibleWeighIn(draft.weight, prefill.weightUnit)
    case "body":
      return draft.sex != null
    case "activity":
      return draft.activity != null
    case "plan": {
      const plan = derivePlan(draft, prefill)
      return plan != null && validateMacroTargets(plan.targets) == null
    }
    case "training-goal":
      return draft.trainingGoal != null
    default:
      return true
  }
}

/** The first step whose answer is still missing, so a restored draft cannot skip one. */
export function firstIncompleteStep(draft: WizardDraft, prefill: OnboardingPrefill): WizardStep | null {
  for (const step of WIZARD_STEPS) {
    if (step === "commit") return null
    if (!isStepComplete(step, draft, prefill)) return step
  }
  return null
}

export function buildSubmission(
  draft: WizardDraft,
  prefill: OnboardingPrefill,
  today: string,
): OnboardingSubmission | null {
  const plan = derivePlan(draft, prefill)
  if (!plan || !draft.mode || !draft.sex || !draft.activity || !draft.trainingGoal) return null
  return {
    today,
    calorieGoalMode: draft.mode,
    weight: draft.weight,
    sex: draft.sex,
    heightCm: Math.round(draft.heightCm * 10) / 10,
    ageYears: draft.ageYears,
    activityLevel: draft.activity,
    targets: plan.targets,
    trainingGoal: draft.trainingGoal,
    trainingDays: clampTrainingDays(draft.trainingDays),
    trainingSplit: selectedSplit(draft),
  }
}
