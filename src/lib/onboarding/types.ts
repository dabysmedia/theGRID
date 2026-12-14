import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"
import type { ActivityLevel, MeasuredMaintenance, Sex } from "@/lib/onboarding/nutrition"
import type { TrainingGoal } from "@/lib/onboarding/training"
import type { TrainingSplit } from "@/lib/workouts/training-split"
import type { TrainingStyle } from "@/lib/workouts/training-style"

export type WeightUnit = "lbs" | "kg"

/** Everything the setup wizard needs to open already filled in. */
export type OnboardingPrefill = {
  name: string
  /** ISO timestamp of the last completed run, null if the wizard has never been finished. */
  completedAt: string | null
  /** The profile already has logged data, so the wizard reads as a tune-up, not a welcome. */
  returning: boolean
  /** Mode the user picked earlier, if any. */
  calorieGoalMode: CalorieGoalMode | null
  /** Mode their existing goals imply; the wizard's starting selection. */
  suggestedCalorieGoalMode: CalorieGoalMode
  weightUnit: WeightUnit
  /** Latest plausible weigh-in, in `weightUnit`. */
  weight: { value: number; date: string } | null
  sex: Sex | null
  heightCm: number | null
  ageYears: number | null
  activityLevel: ActivityLevel | null
  /** Average of the last two weeks of synced or logged steps. */
  avgDailySteps: number | null
  /** Maintenance read off the food log and the scale, when there is enough clean data. */
  measured: MeasuredMaintenance | null
  /** Targets already saved on the profile. */
  targets: {
    calories: number | null
    protein: number | null
    carbs: number | null
    fat: number | null
  }
  trainingGoal: TrainingGoal | null
  trainingStyle: TrainingStyle
  trainingSplit: TrainingSplit
  /** Workout goal per week (or per rotation when the work cycle is on). */
  trainingDays: number
  workCycleEnabled: boolean
  wearables: {
    googleHealth: { configured: boolean; connected: boolean; account: string | null }
    garmin: { connected: boolean }
    /** Other sources already linked (Whoop, Strava): shown, never offered. */
    others: string[]
  }
}

/** What the wizard posts when the plan is committed. */
export type OnboardingSubmission = {
  /** The user's local calendar day, yyyy-MM-dd, for the weigh-in. */
  today: string
  calorieGoalMode: CalorieGoalMode
  /** In the profile's weight unit. */
  weight: number
  sex: Sex
  heightCm: number
  ageYears: number
  activityLevel: ActivityLevel
  targets: { calories: number; protein: number; carbs: number; fat: number }
  trainingGoal: TrainingGoal
  trainingDays: number
  trainingSplit: TrainingSplit
}
