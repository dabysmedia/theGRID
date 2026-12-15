import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { ageYearsFromBirthDate, estimatedMaxHeartRate } from "@/lib/cardio-heart-rate"
import { getTrackingPeriod, type WorkCycleConfig } from "@/lib/work-cycle"
import {
  calorieGoalRule,
  calorieMissFraction,
  FALLBACK_CALORIE_GOAL_MODE,
  isCalorieGoalHit,
  type CalorieGoalMode,
} from "@/lib/calorie-goal-mode"

/**
 * GRID progression — derived (not stored) score from daily tracking + goal hits.
 * Pure helpers so the API, tests, and UI share one definition.
 */

export const COMMUNITY_START = "2026-11-30"
export const GRID_HEATMAP_WEEKS = 16
export const GRID_LEVEL_XP_FACTOR = 90

export type TrackKey =
  | "calories"
  | "steps"
  | "sleep"
  | "training"
  | "cardio"
  | "weight"
  | "water"
  | "habits"
  | "journal"

export type GoalDirection = "up" | "down"

export type TrackGoal = {
  target: number
  direction: GoalDirection
}

/** Calories are judged by the profile's stored goal mode (cut / bulk / maintain), not a direction. */
export type CalorieProgressGoal = {
  target: number
  mode: CalorieGoalMode
}

export type ProgressGoals = {
  calories: CalorieProgressGoal
  steps: TrackGoal
  sleep: TrackGoal
  water: TrackGoal
  cardio?: TrackGoal
  /**
   * Max heart rate (bpm) used to weight cardio points by effort; see
   * `resolveGradeMaxHeartRate`. Absent or null = no weighting (every session at 1.0).
   */
  maxHeartRate?: number | null
}

/** One cardio session's raw minutes and average heart rate, for effort weighting. */
export type CardioSessionEffort = {
  minutes: number
  avgHeartRate: number | null
}

export const DEFAULT_PROGRESS_GOALS: ProgressGoals = {
  calories: { target: TRACKING_TARGET_DEFAULTS.calories, mode: FALLBACK_CALORIE_GOAL_MODE },
  steps: { target: TRACKING_TARGET_DEFAULTS.steps, direction: "up" },
  sleep: { target: TRACKING_TARGET_DEFAULTS.sleep, direction: "up" },
  water: { target: TRACKING_TARGET_DEFAULTS.water, direction: "up" },
  cardio: { target: TRACKING_TARGET_DEFAULTS.cardio, direction: "up" },
}

export type DayValues = {
  calories: number
  steps: number
  sleepHrs: number
  workouts: number
  /** Raw cardio minutes. Floors, the S check, display and leaderboards all use this. */
  cardioMinutes: number
  /**
   * The day's cardio sessions with their average HR, used only to weight cardio points.
   * Raw minutes in `cardioMinutes` not covered here (e.g. runs, which carry no HR) count at 1.0.
   */
  cardioSessions?: CardioSessionEffort[]
  weight: number | null
  waterOz: number
  habitsDone: number
  habitsTotal: number
  journal: boolean
  manualCheckIn?: boolean
  plannedWorkouts?: number
}

export type TrackDayScore = {
  key: TrackKey
  logged: boolean
  goalHit: boolean
  points: number
  value: number
}

export type DayScore = {
  date: string
  tracks: TrackDayScore[]
  xp: number
  performance: number
  grade: DailyGrade
  loggedCount: number
  goalHits: number
  checkIn: boolean
  metDailyGoals: boolean
  perfect: boolean
  fullLog: boolean
}

export type LevelProgress = {
  level: number
  name: string
  xp: number
  xpIntoLevel: number
  xpForNext: number
  progress: number
}

export type StreakSummary = {
  current: number
  best: number
  atRisk: boolean
}

export type HeatmapCell = {
  date: string
  xp: number
  intensity: 0 | 1 | 2 | 3 | 4
  checkIn: boolean
  perfect: boolean
  inRange: boolean
}

export type HeatmapWeek = {
  days: HeatmapCell[]
}

export type TrackSummary = {
  key: TrackKey
  label: string
  color: string
  loggedDays: number
  goalDays: number
  streak: number
  rate30: number
  enabled: boolean
}

export type Milestone = {
  id: string
  name: string
  description: string
  earned: boolean
  progress: number
}

export type TodayProgress = {
  xp: number
  maxXp: number
  grade: DailyGrade | null
  /** The day is a vacation day: no grade or XP, just time off. */
  vacation?: true
  checkIn: boolean
  perfect: boolean
  fullLog: boolean
  tracks: TrackDayScore[]
  cue: string
}

export type ProgressSnapshot = {
  asOf: string
  isCurrent: boolean
  level: LevelProgress
  streak: StreakSummary
  goalStreak: StreakSummary
  consistency30: number
  today: TodayProgress
  heatmap: HeatmapWeek[]
  tracks: TrackSummary[]
  milestones: Milestone[]
  daysLogged: number
}

export const TRACK_META: Record<TrackKey, { label: string; color: string }> = {
  calories: { label: "Calories", color: "#ef4444" },
  steps: { label: "Steps", color: "#22c55e" },
  sleep: { label: "Sleep", color: "#6366f1" },
  training: { label: "Training", color: "#c4d632" },
  cardio: { label: "Cardio", color: "#2dd4bf" },
  weight: { label: "Weight", color: "#14b8a6" },
  water: { label: "Water", color: "#38bdf8" },
  habits: { label: "Habits", color: "#22c55e" },
  journal: { label: "Journal", color: "#38bdf8" },
}

export const TRACK_ORDER: TrackKey[] = [
  "calories",
  "steps",
  "sleep",
  "training",
  "cardio",
  "weight",
  "water",
  "habits",
  "journal",
]

const FULL_LOG_MIN = 5
/**
 * XP for a fully maxed activity day. The food bonus can lift a day past it (up to
 * `MAX_PERFORMANCE`), so food tracking still feeds XP; the progress bar just tops out.
 */
export const DAILY_MAX_XP = 100
/**
 * F is reserved for a dead day (see `isInactiveDay`) — there is no D or E.
 * Any day with real activity is at least a C. S sits above A and is a checklist tier,
 * not a points band (see `isFullComboDay`).
 */
export type DailyGrade = "S" | "A" | "B" | "C" | "F"
const PERFECT_DAY_THRESHOLD = 95
/** The non-food components max out at exactly this (see `W`). */
export const BASE_MAX_POINTS = 100
/** Food on goal adds up to this on top of the base; no food logged adds nothing. */
export const FOOD_BONUS_MAX = 10
const MAX_PERFORMANCE = BASE_MAX_POINTS + FOOD_BONUS_MAX
/** Points line for an A (also shown in the community grade explainer). */
export const A_LINE = 85
/** Points line for a B. */
export const B_LINE = 72

/**
 * Day-score weights (grade v3). The grade measures what a person did: training is the
 * biggest driver, cardio second, steps and sleep fill in underneath, and water, habits and
 * journal are small extras. These non-food components sum to exactly 100, so a day with
 * no food logged can still reach a perfect 100 and every band.
 *
 * Food is bonus-only: up to +10 on top (`FOOD_BONUS_MAX`), full on the calorie goal for the
 * mode and tapering linearly to 0 at 25% off it (`CALORIE_OVERSHOOT_ZERO`), so a day can
 * total up to 110. Not logging food costs nothing.
 *
 * Steps + sleep + extras + the food bonus top out at 45, so a day with no workout and no
 * cardio stays under the B line on points; the rubric lifts a steps-goal day to B
 * (see `rubricFloor`) and caps it below A (see `rubricCeiling`).
 */
const W = {
  training: 40,
  cardioBase: 8,
  cardioMinutes: 17,
  steps: 20,
  stepsOvershoot: 2,
  sleep: 8,
  water: 2,
  habits: 2,
  journal: 1,
} as const
/**
 * Max points per component as members see them (cardio = base + minutes, steps = goal +
 * overshoot). Sums to `BASE_MAX_POINTS`; drives the community grade explainer.
 */
export const GRADE_POINT_WEIGHTS = {
  workout: W.training,
  cardio: W.cardioBase + W.cardioMinutes,
  steps: W.steps + W.stepsOvershoot,
  sleep: W.sleep,
  water: W.water,
  habits: W.habits,
  journal: W.journal,
} as const
/**
 * How far onto the failure side of the calorie goal (fraction of target, see
 * `calorieMissFraction`) before the food bonus reaches 0.
 */
export const CALORIE_OVERSHOOT_ZERO = 0.25
/** Under this many steps, with no workout and no cardio, a day is dead (F). */
export const INACTIVE_STEPS_MAX = 5000
/** XP share for a day with only synced data (no manual check-in). */
export const SYNCED_ONLY_XP_FACTOR = 0.25
/** A "real" cardio session in Carlos's rubric: 30+ minutes. */
export const REAL_CARDIO_MINUTES = 30
/** Raw cardio minutes that floor a day at A when paired with a completed workout. */
export const A_FLOOR_CARDIO_WITH_WORKOUT_MINUTES = 15
/** Raw cardio minutes that floor a day at A on their own, with no workout. */
export const A_FLOOR_CARDIO_ONLY_MINUTES = 60
/** Raw cardio minutes that floor a day at A when steps are at or over the steps goal. */
export const A_FLOOR_CARDIO_WITH_STEPS_MINUTES = 30
/**
 * Raw steps that floor a day at A when paired with a completed workout, no cardio needed.
 * An absolute count, deliberately not the member's steps goal, so a low custom goal can't
 * unlock it: 10k steps is a real second pillar (more burn than the 15-minute cardio path).
 */
export const A_FLOOR_STEPS_WITH_WORKOUT = 10000
/**
 * A rubric floor lifts a day to `floor + FLOOR_SPREAD × points` (or its own points if
 * higher), so lifted days still rank against each other. 0.1 × (at most 110) stays inside
 * both the B band (72 → 83 < 85) and the A band (85 → 96).
 */
const FLOOR_SPREAD = 0.1

/**
 * Effort multiplier from a session's average HR as a percent of max HR. Missing HR (or no
 * known max HR) is neutral at 1.0 — never treated as an easy zone.
 */
export function cardioEffortMultiplier(
  avgHeartRate: number | null | undefined,
  maxHeartRate: number | null | undefined,
): number {
  if (avgHeartRate == null || !(avgHeartRate > 0)) return 1
  if (maxHeartRate == null || !(maxHeartRate > 0)) return 1
  const pct = (avgHeartRate / maxHeartRate) * 100
  if (pct < 60) return 0.5
  if (pct < 70) return 0.75
  if (pct < 80) return 1
  if (pct < 90) return 1.25
  return 1.5
}

/**
 * HR-weighted cardio minutes for the day: each session's raw minutes × its effort
 * multiplier, plus any raw minutes not covered by a session (e.g. runs, which carry no HR)
 * at 1.0. Only cardio points use this; floors, S, display and leaderboards use raw minutes.
 */
export function effectiveCardioMinutes(
  day: Pick<DayValues, "cardioMinutes" | "cardioSessions">,
  maxHeartRate: number | null | undefined,
): number {
  let covered = 0
  let effective = 0
  for (const session of day.cardioSessions ?? []) {
    const minutes = Math.max(0, session.minutes || 0)
    covered += minutes
    effective += minutes * cardioEffortMultiplier(session.avgHeartRate, maxHeartRate)
  }
  return effective + Math.max(0, day.cardioMinutes - covered)
}

/**
 * Max HR for grade weighting: a stored profile max HR if there is one, else 220 − age from
 * the birth date on that day, else null (no weighting). Profiles have no stored max HR
 * column yet; `storedMaxHeartRate` is the slot for it.
 */
export function resolveGradeMaxHeartRate(input: {
  storedMaxHeartRate?: number | null
  birthDate?: string | null
  date: string
}): number | null {
  const stored = input.storedMaxHeartRate
  if (stored != null && Number.isFinite(stored) && stored > 0) return stored
  const age = ageYearsFromBirthDate(input.birthDate, input.date)
  return age == null ? null : estimatedMaxHeartRate(age)
}

/**
 * A dead day: under `INACTIVE_STEPS_MAX` steps, no cardio minutes, and no completed workout.
 * Planned-but-not-done workouts (`plannedWorkouts`) don't count as activity.
 */
export function isInactiveDay(day: Pick<DayValues, "steps" | "cardioMinutes" | "workouts">): boolean {
  return day.steps < INACTIVE_STEPS_MAX && day.cardioMinutes <= 0 && day.workouts <= 0
}

/**
 * Carlos's rubric as a minimum performance for the day (raw cardio minutes, never
 * HR-weighted):
 * - completed workout + 15+ min of cardio → A, even with low steps;
 * - 60+ min of cardio without a workout → A, even with low steps;
 * - steps at or over the steps goal + 30+ min of cardio → A, even without a workout;
 * - completed workout + 10,000+ raw steps (absolute, not the steps goal) → A, no cardio needed;
 * - completed workout on its own → B;
 * - real cardio session (30+ min) without a workout → B, even with low steps;
 * - steps at or over the steps goal → B.
 */
function rubricFloor(day: DayValues, stepsTarget: number): number {
  const trained = day.workouts > 0
  const realCardio = day.cardioMinutes >= REAL_CARDIO_MINUTES
  if (trained && day.cardioMinutes >= A_FLOOR_CARDIO_WITH_WORKOUT_MINUTES) return A_LINE
  if (day.cardioMinutes >= A_FLOOR_CARDIO_ONLY_MINUTES) return A_LINE
  if (day.steps >= stepsTarget && day.cardioMinutes >= A_FLOOR_CARDIO_WITH_STEPS_MINUTES)
    return A_LINE
  if (trained && day.steps >= A_FLOOR_STEPS_WITH_WORKOUT) return A_LINE
  if (trained || realCardio || day.steps >= stepsTarget) return B_LINE
  return 0
}

/**
 * The rubric's ceiling: a day with no workout and no cardio caps at C, or at B when steps
 * reach the goal — steps alone never make an A. The weights already keep such days under
 * the B line on points; this keeps the rule true if the weights ever move.
 */
function rubricCeiling(day: DayValues, stepsTarget: number): number {
  if (day.workouts > 0 || day.cardioMinutes > 0) return MAX_PERFORMANCE
  return day.steps >= stepsTarget ? A_LINE - 0.01 : B_LINE - 0.01
}

/**
 * S tier — the full combo: a completed workout, a real cardio session, steps at or over
 * the steps goal, and food logged on goal for the calorie goal mode. A checklist, not a
 * points threshold; a day missing any one part grades by points as usual.
 */
export function isFullComboDay(
  day: Pick<DayValues, "workouts" | "cardioMinutes" | "steps" | "calories">,
  goals: Pick<ProgressGoals, "steps" | "calories">,
): boolean {
  const stepsTarget = goals.steps.target || TRACKING_TARGET_DEFAULTS.steps
  return (
    day.workouts > 0 &&
    day.cardioMinutes >= REAL_CARDIO_MINUTES &&
    day.steps >= stepsTarget &&
    day.calories > 0 &&
    isCalorieGoalHit(day.calories, goals.calories.target || 2000, goals.calories.mode)
  )
}

/** Points band → letter. S is never a points band; `scoreDay` awards it via `isFullComboDay`. */
export function gradeFromPerformance(score: number, inactive: boolean): DailyGrade {
  if (score >= A_LINE) return "A"
  if (score >= B_LINE) return "B"
  return inactive ? "F" : "C"
}

const RANK_NAMES = [
  "Spark",
  "Signal",
  "Operator",
  "Sentinel",
  "Vanguard",
  "Gridwalker",
  "Command",
  "Apex",
  "Architect",
  "Prime",
] as const

export function emptyDayValues(): DayValues {
  return {
    calories: 0,
    steps: 0,
    sleepHrs: 0,
    workouts: 0,
    cardioMinutes: 0,
    weight: null,
    waterOz: 0,
    habitsDone: 0,
    habitsTotal: 0,
    journal: false,
  }
}

export function isGoalHit(
  value: number,
  target: number,
  direction: GoalDirection,
  logged: boolean,
): boolean {
  if (!logged || !(target > 0)) return false
  if (direction === "down") return value > 0 && value <= target
  return value >= target
}

export function rankName(level: number): string {
  if (level <= 0) return "Unranked"
  const n = Math.max(1, Math.floor(level))
  if (n <= RANK_NAMES.length) return RANK_NAMES[n - 1]
  return `${RANK_NAMES[RANK_NAMES.length - 1]} ${n}`
}

/** Cumulative XP required to reach this level. */
export function xpThresholdForLevel(level: number): number {
  const n = Math.max(0, Math.floor(level))
  return GRID_LEVEL_XP_FACTOR * n * n
}

export function levelFromXp(xp: number): LevelProgress {
  const safe = Math.max(0, Math.floor(xp))
  const level = Math.floor(Math.sqrt(safe / GRID_LEVEL_XP_FACTOR))
  const current = xpThresholdForLevel(level)
  const next = xpThresholdForLevel(level + 1)
  const span = Math.max(1, next - current)
  const into = Math.max(0, safe - current)
  return {
    level,
    name: rankName(level),
    xp: safe,
    xpIntoLevel: into,
    xpForNext: span,
    progress: Math.min(1, into / span),
  }
}

export function scoreDay(
  date: string,
  day: DayValues,
  goals: ProgressGoals,
  enabled: TrackKey[],
): DayScore {
  const enabledSet = new Set(enabled)
  const tracks: TrackDayScore[] = []

  const push = (key: TrackKey, logged: boolean, goalHit: boolean, value: number, points = 0) => {
    if (!enabledSet.has(key)) return
    tracks.push({ key, logged, goalHit, points, value })
  }

  const ratio = (value: number, target: number) => Math.min(1, Math.max(0, value / target))
  const stepsTarget = goals.steps.target || TRACKING_TARGET_DEFAULTS.steps
  const calLogged = day.calories > 0
  const calorieTarget = goals.calories.target || 2000
  const calorieMode = goals.calories.mode
  // Food is a bonus on top of the base, never a penalty. The stored goal mode decides which
  // side of the target is success: at or under on a cut, at or over on a bulk, within the
  // 5% band on maintenance. Full bonus on the success side, decaying linearly to 0 at 25%
  // onto the failure side; nothing logged = no bonus. `goalHit` uses the same mode, so
  // consistency and community stats agree with the grade.
  const calorieOvershoot = calorieMissFraction(day.calories, calorieTarget, calorieMode)
  const foodBonus = calLogged
    ? FOOD_BONUS_MAX * (1 - ratio(calorieOvershoot, CALORIE_OVERSHOOT_ZERO))
    : 0
  push(
    "calories",
    calLogged,
    isCalorieGoalHit(day.calories, calorieTarget, calorieMode),
    day.calories,
    foodBonus,
  )

  const stepsLogged = day.steps > 0
  push(
    "steps",
    stepsLogged,
    isGoalHit(day.steps, goals.steps.target, goals.steps.direction, stepsLogged),
    day.steps,
    W.steps * ratio(day.steps, stepsTarget) +
      W.stepsOvershoot * ratio(day.steps - stepsTarget, stepsTarget * 0.2),
  )

  const sleepLogged = day.sleepHrs > 0
  push(
    "sleep",
    sleepLogged,
    isGoalHit(day.sleepHrs, goals.sleep.target, goals.sleep.direction, sleepLogged),
    day.sleepHrs,
    W.sleep * ratio(day.sleepHrs, goals.sleep.target || 8),
  )

  // Completed workouts only: a planned session left unstarted never dilutes training points.
  const trainingTarget = Math.max(1, day.workouts)
  const trainingPoints = W.training * ratio(day.workouts, trainingTarget)
  push("training", day.workouts > 0, day.workouts >= trainingTarget, day.workouts, trainingPoints)
  const cardioTarget = goals.cardio?.target || 30
  // Any cardio session earns a base for showing up, the rest scales to the minutes target
  // using HR-weighted (effective) minutes. Logged, goal hit and value stay on raw minutes.
  // No shared training + cardio cap: lifting plus real cardio is meant to carry an A.
  const cardioEffort = effectiveCardioMinutes(day, goals.maxHeartRate)
  push(
    "cardio",
    day.cardioMinutes > 0,
    day.cardioMinutes >= cardioTarget,
    day.cardioMinutes,
    day.cardioMinutes > 0 ? W.cardioBase + W.cardioMinutes * ratio(cardioEffort, cardioTarget) : 0,
  )

  const weighed = day.weight != null && day.weight > 0
  push("weight", weighed, weighed, day.weight ?? 0)

  const waterLogged = day.waterOz > 0
  push(
    "water",
    waterLogged,
    isGoalHit(day.waterOz, goals.water.target, goals.water.direction, waterLogged),
    day.waterOz,
    W.water * ratio(day.waterOz, goals.water.target || 32),
  )

  const habitsEnabled = day.habitsTotal > 0
  if (habitsEnabled || enabledSet.has("habits")) {
    const habitLogged = day.habitsDone > 0
    const habitGoal = habitsEnabled && day.habitsDone >= day.habitsTotal
    push(
      "habits",
      habitLogged,
      habitGoal,
      day.habitsDone,
      habitsEnabled ? W.habits * ratio(day.habitsDone, day.habitsTotal) : 0,
    )
  }

  push("journal", day.journal, day.journal, day.journal ? 1 : 0, day.journal ? W.journal : 0)

  const loggedCount = tracks.filter((t) => t.logged).length
  const goalHits = tracks.filter((t) => t.goalHit).length
  const checkIn = Boolean(
    day.manualCheckIn || calLogged || waterLogged || day.habitsDone > 0 || day.journal,
  )
  const basePoints = tracks.reduce((sum, t) => (t.key === "calories" ? sum : sum + t.points), 0)
  // No check-in gate on the grade: what you did decides it, logging only polishes it.
  // Empty days still fall to F via `isInactiveDay`. The base (non-food) score tops out at
  // 100 and the food bonus sits on top. Carlos's rubric then lifts a day into its band
  // (keeping a slice of its points so lifted days still rank against each other), caps
  // no-exercise days, and the full combo earns S.
  const raw = Math.min(BASE_MAX_POINTS, basePoints) + foodBonus
  const floor = rubricFloor(day, stepsTarget)
  // max() of two increasing functions stays monotone: doing more never lowers the score.
  const lifted = floor > 0 ? Math.max(raw, floor + raw * FLOOR_SPREAD) : raw
  const performance = Math.round(Math.min(lifted, rubricCeiling(day, stepsTarget)) * 100) / 100
  const grade = isFullComboDay(day, goals)
    ? "S"
    : gradeFromPerformance(performance, isInactiveDay(day))
  const perfect = performance >= PERFECT_DAY_THRESHOLD
  const fullLog = loggedCount >= FULL_LOG_MIN

  // XP follows the final total, food bonus included, so logging food still earns XP.
  const xp = Math.round(performance * (checkIn ? 1 : SYNCED_ONLY_XP_FACTOR))
  // A leftover planned workout does not block the goal streak.
  const metDailyGoals =
    (["calories", "steps", "sleep"] as const).every((key) =>
      tracks.some((track) => track.key === key && track.goalHit),
    )

  return {
    date,
    tracks,
    xp,
    performance,
    grade,
    loggedCount,
    goalHits,
    checkIn,
    metDailyGoals,
    perfect,
    fullLog,
  }
}

export function addDaysYmdSafe(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  const yy = dt.getUTCFullYear()
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(dt.getUTCDate()).padStart(2, "0")
  return `${yy}-${mm}-${dd}`
}

export function enumerateDaysInclusive(from: string, to: string): string[] {
  if (from > to) return []
  const days: string[] = []
  let cursor = from
  while (cursor <= to) {
    days.push(cursor)
    cursor = addDaysYmdSafe(cursor, 1)
  }
  return days
}

/** Monday (ISO) on or before the given YYYY-MM-DD key. */
export function mondayOnOrBefore(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  const dow = dt.getUTCDay()
  const delta = dow === 0 ? 6 : dow - 1
  return addDaysYmdSafe(ymd, -delta)
}

export function heatmapIntensity(
  xp: number,
  checkIn: boolean,
  perfect: boolean,
): 0 | 1 | 2 | 3 | 4 {
  if (xp <= 0) return 0
  if (perfect || xp >= 110) return 4
  if (xp >= 70) return 3
  if (xp >= 40 || checkIn) return 2
  return 1
}

export function computeStreaks(
  scores: DayScore[],
  asOf: string,
  isCurrent: boolean,
  qualifies: (day: DayScore) => boolean = (day) => day.checkIn,
  /** Days that neither count nor break a streak (vacation); they have no score row. */
  paused?: (date: string) => boolean,
): StreakSummary {
  const byDate = new Map(scores.map((s) => [s.date, s]))
  const today = byDate.get(asOf)
  const grace = isCurrent && !paused?.(asOf) && (!today || !qualifies(today))
  const start = grace ? addDaysYmdSafe(asOf, -1) : asOf

  let current = 0
  let cursor = start
  let skipped = 0
  while (true) {
    if (paused?.(cursor) && skipped++ < 2000) {
      cursor = addDaysYmdSafe(cursor, -1)
      continue
    }
    const row = byDate.get(cursor)
    if (!row || !qualifies(row)) break
    current++
    cursor = addDaysYmdSafe(cursor, -1)
    if (current > 2000) break
  }

  let best = 0
  let run = 0
  for (const row of scores) {
    if (row.date > asOf) continue
    if (qualifies(row)) {
      run++
      if (run > best) best = run
    } else {
      run = 0
    }
  }

  return {
    current,
    best: Math.max(best, current),
    atRisk: grace && current > 0,
  }
}

export function trackStreak(
  scores: DayScore[],
  key: TrackKey,
  asOf: string,
  paused?: (date: string) => boolean,
): number {
  const byDate = new Map(scores.map((s) => [s.date, s]))
  let streak = 0
  let cursor = asOf
  const today = byDate.get(asOf)?.tracks.find((t) => t.key === key)
  if (!today?.logged) cursor = addDaysYmdSafe(asOf, -1)
  let skipped = 0
  while (true) {
    if (paused?.(cursor) && skipped++ < 2000) {
      cursor = addDaysYmdSafe(cursor, -1)
      continue
    }
    const track = byDate.get(cursor)?.tracks.find((t) => t.key === key)
    if (!track?.logged) break
    streak++
    cursor = addDaysYmdSafe(cursor, -1)
    if (streak > 2000) break
  }
  return streak
}

export function buildHeatmap(
  scores: DayScore[],
  asOf: string,
  weeks = GRID_HEATMAP_WEEKS,
): HeatmapWeek[] {
  const byDate = new Map(scores.map((s) => [s.date, s]))
  const endMonday = mondayOnOrBefore(asOf)
  const start = addDaysYmdSafe(endMonday, -((weeks - 1) * 7))
  const result: HeatmapWeek[] = []
  for (let w = 0; w < weeks; w++) {
    const weekStart = addDaysYmdSafe(start, w * 7)
    const days: HeatmapCell[] = []
    for (let i = 0; i < 7; i++) {
      const date = addDaysYmdSafe(weekStart, i)
      const inRange = date <= asOf
      const row = byDate.get(date)
      const xp = inRange ? (row?.xp ?? 0) : 0
      const checkIn = inRange ? Boolean(row?.checkIn) : false
      const perfect = inRange ? Boolean(row?.perfect) : false
      days.push({
        date,
        xp,
        intensity: inRange ? heatmapIntensity(xp, checkIn, perfect) : 0,
        checkIn,
        perfect,
        inRange,
      })
    }
    result.push({ days })
  }
  return result
}

/** Minimum days in the consistency denominator before the 80% milestone can unlock. */
export const CONSISTENCY_MILESTONE_MIN_DAYS = 7

/**
 * Scored days in the 30-day window ending `asOf`, on or after the member's start.
 * Days before the member joined are not misses, so they never enter the denominator.
 */
export function consistencyWindow(
  scores: DayScore[],
  asOf: string,
  memberStart?: string,
): DayScore[] {
  const windowStart = addDaysYmdSafe(asOf, -29)
  const from = memberStart && memberStart > windowStart ? memberStart : windowStart
  return scores.filter((s) => s.date >= from && s.date <= asOf)
}

function rate30(
  scores: DayScore[],
  asOf: string,
  predicate: (row: DayScore) => boolean,
  memberStart?: string,
): { rate: number; days: number } {
  const window = consistencyWindow(scores, asOf, memberStart)
  if (window.length === 0) return { rate: 0, days: 0 }
  const hits = window.filter(predicate).length
  return { rate: Math.round((hits / window.length) * 100), days: window.length }
}

/**
 * Tracks with no per-user goal stored in the app. Their consistency stays
 * tracking-based (share of days logged) rather than goal-based.
 * - weight: only a long-term bodyweight target exists, not a per-day goal.
 * - journal: no journaling goal exists.
 */
export const TRACKING_BASED_CONSISTENCY: ReadonlySet<TrackKey> = new Set(["weight", "journal"])

/**
 * Training goal attainment over the window: share of workout tracking periods
 * (calendar weeks, or work-rotation cycles when enabled) in which the user hit
 * their stored `workoutGoalPerCycle`.
 * - A period counts as a hit as soon as the goal is met, even mid-period.
 * - An unmet period counts as a miss only once it has ended.
 * - Unmet periods that started before the first scored day are skipped,
 *   since earlier workouts are not visible here.
 */
export function trainingGoalRate(
  scores: DayScore[],
  asOf: string,
  from: string,
  workCycle: WorkCycleConfig = {},
): { periods: number; hits: number; rate: number } {
  const scored = scores.filter((s) => s.date <= asOf)
  if (scored.length === 0) return { periods: 0, hits: 0, rate: 0 }
  const earliest = scored.reduce((min, s) => (s.date < min ? s.date : min), scored[0].date)
  const workoutsOn = new Map(
    scored.map((s) => [s.date, s.tracks.find((t) => t.key === "training")?.value ?? 0]),
  )

  let periods = 0
  let hits = 0
  let cursor = from > earliest ? from : earliest
  while (cursor <= asOf) {
    const period = getTrackingPeriod(cursor, workCycle)
    const done = period.dates.reduce(
      (sum, date) => sum + (date <= asOf ? (workoutsOn.get(date) ?? 0) : 0),
      0,
    )
    if (done >= period.goal) {
      periods++
      hits++
    } else if (period.endDate <= asOf && period.startDate >= earliest) {
      periods++
    }
    cursor = period.nextStartDate
  }
  return { periods, hits, rate: periods ? Math.round((hits / periods) * 100) : 0 }
}

export function summarizeTracks(
  scores: DayScore[],
  asOf: string,
  enabled: TrackKey[],
  workCycle?: WorkCycleConfig,
  memberStart?: string,
  paused?: (date: string) => boolean,
): TrackSummary[] {
  const from = addDaysYmdSafe(asOf, -29)
  // Same denominator as overall consistency: window days on or after the member's start.
  const window = consistencyWindow(scores, asOf, memberStart)
  return TRACK_ORDER.filter((key) => enabled.includes(key)).map((key) => {
    const meta = TRACK_META[key]
    const loggedDays = window.filter((s) => s.tracks.find((t) => t.key === key)?.logged).length
    const goalDays = window.filter((s) => s.tracks.find((t) => t.key === key)?.goalHit).length
    const rateOf = (days: number) => (window.length ? Math.round((days / window.length) * 100) : 0)
    let rate30: number
    if (TRACKING_BASED_CONSISTENCY.has(key)) rate30 = rateOf(loggedDays)
    else if (key === "training") rate30 = trainingGoalRate(scores, asOf, from, workCycle).rate
    else rate30 = rateOf(goalDays)
    return {
      key,
      label: meta.label,
      color: meta.color,
      loggedDays,
      goalDays,
      streak: trackStreak(scores, key, asOf, paused),
      rate30,
      enabled: true,
    }
  })
}

export function todayCue(
  today: DayScore,
  streak: StreakSummary,
  isCurrent: boolean,
  calorieMode: CalorieGoalMode = FALLBACK_CALORIE_GOAL_MODE,
): string {
  if (!isCurrent) {
    if (today.perfect) return "Perfect day on the archive."
    if (today.checkIn) return "Checked in. Grid held."
    return "No check-in on this day."
  }
  if (today.perfect) return "Perfect day. The grid is lit."
  if (streak.atRisk) {
    return `Log in the app to keep your ${streak.current}-day streak.`
  }
  if (!today.checkIn) return "Log a meal, workout, habit, or journal entry to check in."
  if (!today.tracks.find((t) => t.key === "steps")?.goalHit) {
    return "Hit your step goal for a Perfect Day."
  }
  if (!today.tracks.find((t) => t.key === "calories")?.goalHit) {
    return `Log meals and ${calorieGoalRule(calorieMode)}.`
  }
  return "Checked in. Training and cardio can raise your tier."
}

export function evaluateMilestones(
  scores: DayScore[],
  asOf: string,
  level: LevelProgress,
  streak: StreakSummary,
  consistency30: number,
  /** Days in the consistency denominator; the 80% milestone needs at least a week. */
  consistencyDays: number = CONSISTENCY_MILESTONE_MIN_DAYS,
): Milestone[] {
  const through = scores.filter((s) => s.date <= asOf)
  const checkIns = through.filter((s) => s.checkIn).length
  const perfectDays = through.filter((s) => s.perfect).length
  const fullLogs = through.filter((s) => s.fullLog).length
  const bestTrackStreak = Math.max(0, ...TRACK_ORDER.map((key) => trackStreak(through, key, asOf)))

  const pct = (value: number, target: number) => (target <= 0 ? 0 : Math.min(1, value / target))

  return [
    {
      id: "first_spark",
      name: "First spark",
      description: "Check in for the first time",
      earned: checkIns >= 1,
      progress: pct(checkIns, 1),
    },
    {
      id: "streak_7",
      name: "Week warrior",
      description: "Hold a 7-day check-in streak",
      earned: streak.best >= 7,
      progress: pct(streak.best, 7),
    },
    {
      id: "streak_30",
      name: "Month of fire",
      description: "Hold a 30-day check-in streak",
      earned: streak.best >= 30,
      progress: pct(streak.best, 30),
    },
    {
      id: "perfect_day",
      name: "Perfect day",
      description: "Earn an A with at least 95 performance points",
      earned: perfectDays >= 1,
      progress: pct(perfectDays, 1),
    },
    {
      id: "full_log",
      name: "Full grid",
      description: "Log five tracks in a single day",
      earned: fullLogs >= 1,
      progress: pct(fullLogs, 1),
    },
    {
      id: "consistency_80",
      name: "Signal lock",
      description: "Check in on 80% of the last 30 days",
      earned: consistency30 >= 80 && consistencyDays >= CONSISTENCY_MILESTONE_MIN_DAYS,
      progress: Math.min(
        pct(consistency30, 80),
        pct(consistencyDays, CONSISTENCY_MILESTONE_MIN_DAYS),
      ),
    },
    {
      id: "level_5",
      name: "Vanguard",
      description: "Reach GRID level 5",
      earned: level.level >= 5,
      progress: pct(level.level, 5),
    },
    {
      id: "track_streak_14",
      name: "One-track mind",
      description: "Log the same track 14 days in a row",
      earned: bestTrackStreak >= 14,
      progress: pct(bestTrackStreak, 14),
    },
  ]
}

export function assembleProgressSnapshot(input: {
  asOf: string
  through?: string
  currentDay?: string
  isCurrent: boolean
  rangeStart: string
  days: Map<string, DayValues>
  goals: ProgressGoals | ((date: string) => ProgressGoals)
  enabledTracks: TrackKey[]
  /** Workout goal per week/rotation; drives training goal consistency. */
  workCycle?: WorkCycleConfig
  /**
   * The member's join day (YYYY-MM-DD, local). Consistency only counts days on or after
   * it (and on or after `rangeStart`); omitted → `rangeStart`.
   */
  memberStart?: string
  /**
   * Vacation days: not scored at all (no grade, XP or consistency day), and streaks run
   * straight over them. Their values should already be left out of `days`.
   */
  paused?: (date: string) => boolean
}): ProgressSnapshot {
  const through = input.through ?? input.asOf
  const currentDay = input.currentDay ?? through
  const paused = input.paused
  const keys = enumerateDaysInclusive(input.rangeStart, currentDay).filter((date) => !paused?.(date))
  const onVacation = paused?.(input.asOf) ?? false
  const goalsOn =
    typeof input.goals === "function" ? input.goals : () => input.goals as ProgressGoals
  const accountScores = keys.map((date) =>
    scoreDay(date, input.days.get(date) ?? emptyDayValues(), goalsOn(date), input.enabledTracks),
  )
  const scores = accountScores.filter((score) => score.date <= through)
  const byDate = new Map(scores.map((s) => [s.date, s]))
  const today =
    byDate.get(input.asOf) ??
    scoreDay(input.asOf, emptyDayValues(), goalsOn(input.asOf), input.enabledTracks)
  const totalXp = [...input.days].reduce(
    (sum, [date, day]) =>
      date >= input.rangeStart
        ? sum + scoreDay(date, day, goalsOn(date), input.enabledTracks).xp
        : sum,
    0,
  )
  const level = levelFromXp(totalXp)
  const streak = computeStreaks(scores, input.asOf, input.isCurrent, undefined, paused)
  const memberStart =
    input.memberStart && input.memberStart > input.rangeStart ? input.memberStart : input.rangeStart
  const consistency = rate30(scores, input.asOf, (row) => row.checkIn, memberStart)
  const consistency30 = consistency.rate
  const tracks = summarizeTracks(
    scores,
    input.asOf,
    input.enabledTracks,
    input.workCycle,
    memberStart,
    paused,
  )
  const heatmap = buildHeatmap(scores, input.asOf)
  const milestones = evaluateMilestones(
    scores,
    input.asOf,
    level,
    streak,
    consistency30,
    consistency.days,
  )

  return {
    asOf: input.asOf,
    isCurrent: input.isCurrent,
    level,
    streak,
    goalStreak: computeStreaks(accountScores, currentDay, true, (score) => score.metDailyGoals, paused),
    consistency30,
    today: {
      xp: onVacation ? 0 : today.xp,
      maxXp: DAILY_MAX_XP,
      grade: onVacation ? null : (byDate.get(input.asOf)?.grade ?? null),
      ...(onVacation ? { vacation: true as const } : {}),
      checkIn: today.checkIn,
      perfect: today.perfect,
      fullLog: today.fullLog,
      tracks: today.tracks,
      cue: todayCue(today, streak, input.isCurrent, goalsOn(input.asOf).calories.mode),
    },
    heatmap,
    tracks,
    milestones,
    daysLogged: scores.filter((s) => s.loggedCount > 0).length,
  }
}
