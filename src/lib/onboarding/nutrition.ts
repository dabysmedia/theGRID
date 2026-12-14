/**
 * Setup-wizard nutrition math: maintenance calories, the daily calorie target for a
 * cut / bulk / maintenance phase, and the protein / carb / fat split.
 *
 * Pure helpers (no server-only) so the wizard can recompute live as the user edits
 * and the API can validate with the same numbers.
 *
 * Maintenance has two sources, best first:
 *  1. Measured — the food log and the scale over the same month
 *     (`estimateExpenditure` in src/lib/weight-projection.ts). It is the person's own
 *     energy balance, so it beats any equation, but it needs weeks of clean data.
 *  2. Formula — Mifflin-St Jeor resting metabolism × an activity factor. Mifflin-St Jeor
 *     is the most accurate of the common predictive equations when body fat is unknown.
 */

import { LB_PER_KG } from "@/lib/entry-limits"
import { KCAL_PER_LB } from "@/lib/weight-projection"
import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"

export const SEXES = ["male", "female"] as const
export type Sex = (typeof SEXES)[number]

export function parseSex(value: unknown): Sex | null {
  return value === "male" || value === "female" ? value : null
}

export const HEIGHT_MIN_CM = 120
export const HEIGHT_MAX_CM = 230
export const AGE_MIN_YEARS = 13
export const AGE_MAX_YEARS = 90
export const CM_PER_INCH = 2.54

/* ─── activity ───────────────────────────────────────────── */

export const ACTIVITY_LEVELS = ["sedentary", "light", "moderate", "very", "athlete"] as const
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number]

export const ACTIVITY_LEVEL_DEFINITIONS: Record<
  ActivityLevel,
  { label: string; description: string; factor: number }
> = {
  sedentary: {
    label: "Mostly sitting",
    description: "Desk job, under 5,000 steps, little exercise",
    factor: 1.2,
  },
  light: {
    label: "Lightly active",
    description: "5,000–7,500 steps, or a few easy sessions a week",
    factor: 1.375,
  },
  moderate: {
    label: "Active",
    description: "7,500–11,000 steps, training 3–5 days a week",
    factor: 1.55,
  },
  very: {
    label: "Very active",
    description: "11,000+ steps, hard training most days",
    factor: 1.725,
  },
  athlete: {
    label: "Athlete",
    description: "Physical job plus daily hard training",
    factor: 1.9,
  },
}

export function parseActivityLevel(value: unknown): ActivityLevel | null {
  return typeof value === "string" && (ACTIVITY_LEVELS as readonly string[]).includes(value)
    ? (value as ActivityLevel)
    : null
}

/**
 * Activity level implied by synced step counts. Tops out at "very": steps alone
 * cannot show the physical job + daily training that "athlete" means.
 */
export function suggestActivityLevel(avgDailySteps: number | null | undefined): ActivityLevel | null {
  if (avgDailySteps == null || !Number.isFinite(avgDailySteps) || avgDailySteps <= 0) return null
  if (avgDailySteps < 5000) return "sedentary"
  if (avgDailySteps < 7500) return "light"
  if (avgDailySteps < 11000) return "moderate"
  return "very"
}

/* ─── maintenance ────────────────────────────────────────── */

export type BodyInputs = {
  sex: Sex
  weightLb: number
  heightCm: number
  ageYears: number
}

/** Mifflin-St Jeor resting metabolic rate, kcal/day. */
export function mifflinStJeorBmr({ sex, weightLb, heightCm, ageYears }: BodyInputs): number {
  const kg = weightLb / LB_PER_KG
  return 10 * kg + 6.25 * heightCm - 5 * ageYears + (sex === "male" ? 5 : -161)
}

export function roundKcal(kcal: number): number {
  return Math.round(kcal / 10) * 10
}

export function formulaMaintenance(body: BodyInputs, activity: ActivityLevel): number {
  return roundKcal(mifflinStJeorBmr(body) * ACTIVITY_LEVEL_DEFINITIONS[activity].factor)
}

/** Measured maintenance is trusted only inside this band around the formula's answer. */
export const MEASURED_MIN_RATIO = 0.7
export const MEASURED_MAX_RATIO = 1.45

export type MeasuredMaintenance = {
  kcal: number
  confidence: "low" | "medium" | "high"
  /** Fully logged days behind the estimate. */
  completeDays: number
  windowDays: number
}

export type MaintenanceSource = "measured" | "formula"

/**
 * Whether the measured figure is good enough to lead with. A low-confidence fit, or one
 * far outside what the body could plausibly burn (usually days of under-logged food),
 * falls back to the formula.
 */
export function isMeasuredMaintenanceUsable(
  measured: MeasuredMaintenance | null | undefined,
  formulaKcal: number,
): measured is MeasuredMaintenance {
  if (!measured || measured.confidence === "low") return false
  if (!Number.isFinite(measured.kcal) || !(formulaKcal > 0)) return false
  const ratio = measured.kcal / formulaKcal
  return ratio >= MEASURED_MIN_RATIO && ratio <= MEASURED_MAX_RATIO
}

/* ─── calorie target ─────────────────────────────────────── */

export const PACES = ["gentle", "steady", "fast"] as const
export type Pace = (typeof PACES)[number]

/** Bodyweight change per week, as a percent of current weight. */
export const PACE_PERCENT_PER_WEEK: Record<Exclude<CalorieGoalMode, "maintain">, Record<Pace, number>> = {
  cut: { gentle: 0.25, steady: 0.5, fast: 0.75 },
  bulk: { gentle: 0.125, steady: 0.25, fast: 0.5 },
}

export const PACE_LABELS: Record<Pace, string> = {
  gentle: "Gentle",
  steady: "Steady",
  fast: "Fast",
}

/** Lowest daily target the wizard will recommend. */
export function calorieFloor(sex: Sex): number {
  return sex === "male" ? 1500 : 1200
}

/** A cut never recommends removing more than this share of maintenance. */
export const MAX_DEFICIT_FRACTION = 0.25

export type CalorieTarget = {
  kcal: number
  /** Signed kcal/day against maintenance (negative on a cut). */
  deltaKcal: number
  /** Signed expected change, lb/week. */
  lbPerWeek: number
  /** The requested pace was softened by the floor or the deficit cap. */
  limited: boolean
}

export function calorieTarget(opts: {
  maintenanceKcal: number
  mode: CalorieGoalMode
  pace: Pace
  weightLb: number
  sex: Sex
}): CalorieTarget {
  const { maintenanceKcal, mode, pace, weightLb, sex } = opts
  if (mode === "maintain") {
    return { kcal: roundKcal(maintenanceKcal), deltaKcal: 0, lbPerWeek: 0, limited: false }
  }
  const sign = mode === "cut" ? -1 : 1
  const lbPerWeekWanted = (PACE_PERCENT_PER_WEEK[mode][pace] / 100) * weightLb
  const wanted = maintenanceKcal + sign * ((lbPerWeekWanted * KCAL_PER_LB) / 7)
  let kcal = wanted
  if (mode === "cut") {
    kcal = Math.max(kcal, maintenanceKcal * (1 - MAX_DEFICIT_FRACTION), calorieFloor(sex))
    // A floor above maintenance would turn the cut into a surplus.
    kcal = Math.min(kcal, maintenanceKcal)
  }
  kcal = roundKcal(kcal)
  const deltaKcal = kcal - roundKcal(maintenanceKcal)
  return {
    kcal,
    deltaKcal,
    lbPerWeek: Math.round(((deltaKcal * 7) / KCAL_PER_LB) * 100) / 100,
    limited: Math.abs(kcal - wanted) > 10,
  }
}

/* ─── macros ─────────────────────────────────────────────── */

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const

export type MacroTargets = {
  calories: number
  protein: number
  carbs: number
  fat: number
}

/** Protein per pound of (capped) bodyweight. Higher on a cut to hold on to muscle. */
export const PROTEIN_G_PER_LB: Record<CalorieGoalMode, number> = {
  cut: 1,
  maintain: 0.8,
  bulk: 0.8,
}

/** Fat never drops below this per pound of (capped) bodyweight. */
export const FAT_MIN_G_PER_LB = 0.3
/** Share of calories fat takes when that is above the floor. */
export const FAT_CALORIE_SHARE = 0.27

/** Protein is dosed against weight up to this BMI, so it tracks lean mass, not total mass. */
export const PROTEIN_BASIS_MAX_BMI = 27.5

/** Bodyweight the per-pound macro doses are applied to. */
export function macroBasisWeightLb(weightLb: number, heightCm?: number | null): number {
  if (!heightCm || !(heightCm > 0)) return weightLb
  const meters = heightCm / 100
  const capLb = PROTEIN_BASIS_MAX_BMI * meters * meters * LB_PER_KG
  return Math.min(weightLb, capLb)
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step
}

export function caloriesFromMacros(m: { protein: number; carbs: number; fat: number }): number {
  return Math.round(
    m.protein * KCAL_PER_G.protein + m.carbs * KCAL_PER_G.carbs + m.fat * KCAL_PER_G.fat,
  )
}

/**
 * Recommended split for a calorie target: protein from bodyweight, fat from a floor or a
 * share of calories, carbs take what is left. On very low targets fat, then protein, give
 * way so the three never add up to more than the target.
 */
export function recommendMacros(opts: {
  calories: number
  weightLb: number
  heightCm?: number | null
  mode: CalorieGoalMode
}): MacroTargets {
  const calories = Math.max(0, Math.round(opts.calories))
  const basis = macroBasisWeightLb(opts.weightLb, opts.heightCm)

  let protein = roundTo(basis * PROTEIN_G_PER_LB[opts.mode], 5)
  const fatFloor = basis * FAT_MIN_G_PER_LB
  let fat = roundTo(Math.max(fatFloor, (calories * FAT_CALORIE_SHARE) / KCAL_PER_G.fat), 5)

  let rest = calories - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat
  if (rest < 0) {
    fat = Math.max(0, Math.floor((calories - protein * KCAL_PER_G.protein) / KCAL_PER_G.fat))
    rest = calories - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat
  }
  if (rest < 0) {
    protein = Math.max(0, Math.floor(calories / KCAL_PER_G.protein))
    rest = 0
  }
  return { calories, protein, carbs: Math.max(0, Math.round(rest / KCAL_PER_G.carbs)), fat }
}

export type MacroKey = "protein" | "carbs" | "fat"

/**
 * One edit to the plan. Changing calories moves carbs (protein and fat hold); changing
 * a macro moves calories. Either way the four numbers stay consistent.
 */
export function applyMacroEdit(
  current: MacroTargets,
  edit: { field: "calories" | MacroKey; value: number },
): MacroTargets {
  const value = Math.max(0, Math.round(Number.isFinite(edit.value) ? edit.value : 0))
  if (edit.field === "calories") {
    const fixed = current.protein * KCAL_PER_G.protein + current.fat * KCAL_PER_G.fat
    const calories = Math.max(value, fixed)
    return { ...current, calories, carbs: Math.round((calories - fixed) / KCAL_PER_G.carbs) }
  }
  const next = { ...current, [edit.field]: value }
  return { ...next, calories: caloriesFromMacros(next) }
}

/** Share of calories each macro supplies, 0–1, for the split bar. */
export function macroCalorieShares(m: MacroTargets): Record<MacroKey, number> {
  const total = caloriesFromMacros(m)
  if (!(total > 0)) return { protein: 0, carbs: 0, fat: 0 }
  return {
    protein: (m.protein * KCAL_PER_G.protein) / total,
    carbs: (m.carbs * KCAL_PER_G.carbs) / total,
    fat: (m.fat * KCAL_PER_G.fat) / total,
  }
}

/** What the wizard and the API accept for a saved plan. */
export const TARGET_LIMITS = {
  calories: { min: 800, max: 10000 },
  protein: { min: 0, max: 600 },
  carbs: { min: 0, max: 1500 },
  fat: { min: 0, max: 500 },
} as const

export function validateMacroTargets(m: MacroTargets): string | null {
  for (const key of ["calories", "protein", "carbs", "fat"] as const) {
    const value = m[key]
    const { min, max } = TARGET_LIMITS[key]
    if (!Number.isFinite(value) || value < min || value > max) {
      const unit = key === "calories" ? "cal" : "g"
      const name = key[0]!.toUpperCase() + key.slice(1)
      return `${name} must be between ${min.toLocaleString("en-US")} and ${max.toLocaleString("en-US")} ${unit}.`
    }
  }
  return null
}

/* ─── age ────────────────────────────────────────────────── */

/**
 * A birth date that makes someone exactly `ageYears` old on `today` (their birthday is
 * today). The wizard asks for an age, not a date; `User.birthDate` only ever feeds
 * whole-year age math, so the day within the year does not matter.
 */
export function birthDateForAge(ageYears: number, today: string): string {
  const [y, m, d] = today.split("-")
  const year = Number(y) - Math.round(ageYears)
  // Feb 29 has no anniversary in most years.
  const day = m === "02" && d === "29" ? "28" : d
  return `${String(year).padStart(4, "0")}-${m}-${day}`
}

/* ─── units ──────────────────────────────────────────────── */

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_INCH)
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 }
}

export function formatHeight(cm: number): string {
  const { feet, inches } = cmToFeetInches(cm)
  return `${feet}′ ${inches}″`
}
