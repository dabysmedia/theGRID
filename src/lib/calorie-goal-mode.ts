/**
 * Calorie goal mode — which side of the calorie target counts as success.
 *
 * - cut: at or under the target is a hit; going over is the failure direction.
 * - bulk: at or over the target is a hit; going under is the failure direction.
 * - maintain: within ±CALORIE_HIT_TOLERANCE of the target is a hit; drifting either way fails.
 *
 * Pure helpers so grading, consistency, the dashboard and the UI share one definition.
 */

export const CALORIE_GOAL_MODES = ["cut", "bulk", "maintain"] as const

export type CalorieGoalMode = (typeof CALORIE_GOAL_MODES)[number]

/** Fallback when neither a stored mode nor the goal setup says otherwise. */
export const FALLBACK_CALORIE_GOAL_MODE: CalorieGoalMode = "maintain"

/** The band (fraction of target) the app has always used for a calorie "hit". */
export const CALORIE_HIT_TOLERANCE = 0.05

export const CALORIE_GOAL_MODE_LABELS: Record<CalorieGoalMode, { label: string; description: string }> = {
  cut: { label: "Cutting", description: "At or under your calorie target counts as a hit." },
  bulk: { label: "Bulking", description: "At or over your calorie target counts as a hit." },
  maintain: {
    label: "Maintenance",
    description: "Landing within 5% of your calorie target counts as a hit.",
  },
}

export function parseCalorieGoalMode(value: unknown): CalorieGoalMode | null {
  return typeof value === "string" && (CALORIE_GOAL_MODES as readonly string[]).includes(value)
    ? (value as CalorieGoalMode)
    : null
}

export type CalorieGoalSetup = {
  /** Direction of the active bodyweight long goal, if any ("down" = lose, "up" = gain). */
  bodyweightGoalDirection?: string | null
  /** Direction stored on the active calorie Goal row, if any. */
  calorieGoalDirection?: string | null
}

function modeFromDirection(direction: string | null | undefined): CalorieGoalMode | null {
  if (direction === "down") return "cut"
  if (direction === "up") return "bulk"
  return null
}

/**
 * Default for profiles that haven't picked a mode yet: what their existing goal setup
 * implies. A bodyweight goal states intent most directly (losing → cut, gaining → bulk);
 * otherwise the saved calorie goal's direction (a "down" calorie goal has always been
 * judged as a ceiling, i.e. a cut). With neither, Maintenance.
 */
export function defaultCalorieGoalMode(setup: CalorieGoalSetup = {}): CalorieGoalMode {
  return (
    modeFromDirection(setup.bodyweightGoalDirection) ??
    modeFromDirection(setup.calorieGoalDirection) ??
    FALLBACK_CALORIE_GOAL_MODE
  )
}

/** Stored mode wins; otherwise the default implied by the goal setup. */
export function resolveCalorieGoalMode(stored: unknown, setup: CalorieGoalSetup = {}): CalorieGoalMode {
  return parseCalorieGoalMode(stored) ?? defaultCalorieGoalMode(setup)
}

/**
 * Did this day's intake meet the calorie goal for the mode? An empty log is never a hit.
 */
export function isCalorieGoalHit(calories: number, target: number, mode: CalorieGoalMode): boolean {
  if (!(calories > 0) || !(target > 0)) return false
  if (mode === "cut") return calories <= target
  if (mode === "bulk") return calories >= target
  return Math.abs(calories / target - 1) <= CALORIE_HIT_TOLERANCE + 1e-9
}

/**
 * How far (fraction of target) intake landed on the failure side of the goal. 0 = success
 * side. For maintenance the tolerance band is free and the miss is measured from its edge.
 */
export function calorieMissFraction(calories: number, target: number, mode: CalorieGoalMode): number {
  if (!(target > 0)) return 0
  const r = calories / target
  if (mode === "cut") return Math.max(0, r - 1)
  if (mode === "bulk") return Math.max(0, 1 - r)
  const drift = Math.abs(r - 1)
  // Epsilon so exactly-on-the-edge intakes (e.g. 2100 of 2000) count as inside the band.
  return drift <= CALORIE_HIT_TOLERANCE + 1e-9 ? 0 : drift - CALORIE_HIT_TOLERANCE
}

/**
 * Live, in-day state for the calorie readouts. "fail" only when the day has already
 * crossed the failure line (going over on a cut, or past the band on maintenance);
 * being under on a bulk is still "pending" while the day is open.
 */
export type CalorieDayState = "pending" | "hit" | "fail"

export function calorieDayState(consumed: number, target: number, mode: CalorieGoalMode): CalorieDayState {
  if (!(target > 0) || !(consumed > 0)) return "pending"
  if (mode === "cut") return consumed > target ? "fail" : consumed >= target * (1 - CALORIE_HIT_TOLERANCE) ? "hit" : "pending"
  if (mode === "bulk") return consumed >= target ? "hit" : "pending"
  if (consumed > target * (1 + CALORIE_HIT_TOLERANCE)) return "fail"
  return isCalorieGoalHit(consumed, target, mode) ? "hit" : "pending"
}

/** One-line in-day readout under the food timeline. */
export function calorieDayStatusLine(consumed: number, target: number, mode: CalorieGoalMode): string {
  const over = Math.max(0, Math.round(consumed - target))
  const left = Math.max(0, Math.round(target - consumed))
  if (mode === "bulk") {
    if (consumed >= target) return over > 0 ? `Target hit · ${over.toLocaleString()} cal over` : "Target hit"
    return `${left.toLocaleString()} cal to go`
  }
  if (mode === "maintain" && isCalorieGoalHit(consumed, target, mode)) {
    return over > 0 ? `On target · ${over.toLocaleString()} cal over` : `On target · ${left.toLocaleString()} cal left`
  }
  return over > 0 ? `${over.toLocaleString()} cal over target` : `${left.toLocaleString()} cal left today`
}

/** Short rule for help copy and cues. */
export function calorieGoalRule(mode: CalorieGoalMode): string {
  if (mode === "cut") return "finish at or under your calorie target"
  if (mode === "bulk") return "reach at least your calorie target"
  return "finish within 5% of your calorie target"
}
