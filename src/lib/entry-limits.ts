/**
 * Impossible-number guards for manually entered values.
 *
 * Every range here is deliberately generous: the goal is to reject values that cannot be
 * real (a fat-fingered 219,999 lb weigh-in), never a plausible-but-unusual one. Write paths
 * reject out-of-range input with a readable message; read paths (trends, averages, community
 * cards) skip out-of-range rows regardless of their source, so one bad legacy or synced row
 * can never poison an aggregate.
 */

export const LB_PER_KG = 2.2046226218

/** Weigh-ins, in pounds (inclusive). */
export const WEIGH_IN_MIN_LB = 50
export const WEIGH_IN_MAX_LB = 1000

/** Manual step count for one entry. */
export const STEPS_ENTRY_MAX = 200_000
/** Manual run: distance in km (≈ 250 mi) and duration in minutes (48 h). */
export const RUN_MAX_KM = 400
export const RUN_MAX_MINUTES = 2880
/** Manual sleep: bedtime → wake span, in hours. */
export const SLEEP_MAX_HOURS = 24
/** Manual alcohol: drinks per entry and standard units per entry. */
export const ALCOHOL_MAX_QUANTITY = 100
export const ALCOHOL_MAX_UNITS = 200
/** One food entry's calories / macros (grams). */
export const CALORIE_ENTRY_MAX_KCAL = 20_000
export const MACRO_ENTRY_MAX_G = 2_000

function isKg(unit: string | null | undefined): boolean {
  return typeof unit === "string" && /^kgs?$/i.test(unit.trim())
}

/** A weigh-in value (in its goal's unit, lbs by default) converted to pounds. */
export function weighInToLb(value: number, unit?: string | null): number {
  return isKg(unit) ? value * LB_PER_KG : value
}

/** True when a weigh-in is physically possible (50–1000 lb, or the kg equivalent). */
export function isPlausibleWeighIn(value: unknown, unit?: string | null): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false
  const lb = weighInToLb(value, unit)
  return lb >= WEIGH_IN_MIN_LB && lb <= WEIGH_IN_MAX_LB
}

/** Human-readable valid range in the goal's unit. */
export function weighInRangeLabel(unit?: string | null): string {
  if (isKg(unit)) {
    const min = Math.ceil((WEIGH_IN_MIN_LB / LB_PER_KG) * 10) / 10
    const max = Math.floor((WEIGH_IN_MAX_LB / LB_PER_KG) * 10) / 10
    return `${min} and ${max} kg`
  }
  return `${WEIGH_IN_MIN_LB} and ${WEIGH_IN_MAX_LB} lbs`
}

/**
 * Validates raw weigh-in input. Returns the parsed number, or an error message the UI can
 * show as-is.
 */
export function validateWeighIn(
  raw: unknown,
  unit?: string | null,
): { ok: true; value: number } | { ok: false; error: string } {
  const value = typeof raw === "number" ? raw : Number.parseFloat(String(raw ?? "").trim())
  if (!Number.isFinite(value)) return { ok: false, error: "Enter a weight." }
  if (!isPlausibleWeighIn(value, unit)) {
    return { ok: false, error: `Weight must be between ${weighInRangeLabel(unit)}.` }
  }
  return { ok: true, value }
}

/**
 * Loose Prisma `value` filter for bodyweight `LongGoalEntry` queries. A where clause can't
 * see the goal's unit, so this is the union of the lb and kg ranges — wide enough to keep
 * every valid row in either unit and still drop absurd values (0, negatives, 219,999).
 * Callers that know the unit should additionally apply `isPlausibleWeighIn`.
 */
export const PLAUSIBLE_WEIGH_IN_VALUE_WHERE = {
  gte: Math.floor((WEIGH_IN_MIN_LB / LB_PER_KG) * 10) / 10,
  lte: WEIGH_IN_MAX_LB,
} as const

/** Drops rows whose weigh-in value is impossible for their unit. */
export function plausibleWeighIns<T extends { value: number }>(
  rows: readonly T[],
  unit?: string | null | ((row: T) => string | null | undefined),
): T[] {
  return rows.filter((row) =>
    isPlausibleWeighIn(row.value, typeof unit === "function" ? unit(row) : unit),
  )
}

/** For goal lists with entries: strips impossible weigh-ins from bodyweight goals only. */
export function withPlausibleBodyweightEntries<
  G extends { category: string; unit: string; entries: { value: number }[] },
>(goals: G[]): G[] {
  return goals.map((goal) =>
    goal.category === "bodyweight"
      ? { ...goal, entries: plausibleWeighIns(goal.entries, goal.unit) }
      : goal,
  )
}

/* ─── other manual entries: each returns an error message, or null when OK ─── */

export function validateStepsEntry(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return "Enter a positive step count."
  if (count > STEPS_ENTRY_MAX) {
    return `Step count must be at most ${STEPS_ENTRY_MAX.toLocaleString("en-US")}.`
  }
  return null
}

/** `distanceKm` as stored on RunEntry; `durationMin` in whole minutes. */
export function validateRunEntry(distanceKm: number, durationMin: number): string | null {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return "Enter a run distance."
  if (!Number.isFinite(durationMin) || durationMin <= 0) return "Enter a run duration."
  if (distanceKm > RUN_MAX_KM) return "Run distance must be at most 250 miles."
  if (durationMin > RUN_MAX_MINUTES) return "Run duration must be at most 48 hours."
  return null
}

/**
 * Bedtime and wake time must be real timestamps at most 24 h apart. Wake may precede
 * bedtime: the log dialog sends both on the same calendar date and readers wrap overnight.
 */
export function validateSleepEntry(bedtime: Date, wakeTime: Date): string | null {
  if (Number.isNaN(bedtime.getTime()) || Number.isNaN(wakeTime.getTime())) {
    return "Enter a valid bedtime and wake time."
  }
  if (Math.abs(wakeTime.getTime() - bedtime.getTime()) > SLEEP_MAX_HOURS * 3_600_000) {
    return `Sleep can't be longer than ${SLEEP_MAX_HOURS} hours.`
  }
  return null
}

export function validateAlcoholEntry(quantity: number, units: number): string | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return "Enter how many drinks."
  if (!Number.isFinite(units) || units <= 0) return "Enter the alcohol units."
  if (quantity > ALCOHOL_MAX_QUANTITY) return `Drinks must be at most ${ALCOHOL_MAX_QUANTITY}.`
  if (units > ALCOHOL_MAX_UNITS) return `Alcohol units must be at most ${ALCOHOL_MAX_UNITS}.`
  return null
}

/** One food entry: calories plus optional macros (grams). */
export function validateCalorieEntry(
  calories: number,
  macros: { protein?: number | null; carbs?: number | null; fat?: number | null } = {},
): string | null {
  if (!Number.isFinite(calories) || calories < 0) return "Valid calories are required."
  if (calories > CALORIE_ENTRY_MAX_KCAL) {
    return `Calories must be at most ${CALORIE_ENTRY_MAX_KCAL.toLocaleString("en-US")} per entry.`
  }
  for (const [name, grams] of Object.entries(macros)) {
    if (grams == null) continue
    if (!Number.isFinite(grams) || grams < 0 || grams > MACRO_ENTRY_MAX_G) {
      return `${name[0]!.toUpperCase()}${name.slice(1)} must be between 0 and ${MACRO_ENTRY_MAX_G.toLocaleString("en-US")} g.`
    }
  }
  return null
}
