import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isCalorieGoalHit } from "@/lib/calorie-goal-mode"
import {
  A_FLOOR_STEPS_WITH_WORKOUT,
  scoreDay,
  type DailyGrade,
  type DayValues,
  type ProgressGoals,
  type TrackKey,
} from "@/lib/grid-progress"

/**
 * Private "Suggested" preview for the signed-in user's own day: the lowest-effort way to
 * lift the day into the next grade band, whatever band it is in now. Every combination of
 * the pieces a member can still add by logging more is tried — a workout, cardio minutes,
 * the steps left to the step goal or to the 10k workout line and, for S only, food on
 * goal — so multi-part floors (workout + 15 min cardio, 60 min cardio alone, step goal +
 * 30 min cardio, workout + 10k steps) and the full S combo are always found.
 * Pure: it simulates the day through the real `scoreDay` and changes nothing.
 *
 * Food is only ever suggested as part of the S combo (S requires it); lower bands are
 * reached through activity alone. Never shown to anyone but the day owner (see the
 * owner-only `/api/grade-suggestion` route).
 */

export type GradeSuggestion =
  | { kind: "steps"; steps: number; grade: DailyGrade; effortMinutes: number }
  | { kind: "cardio"; cardioMinutes: number; grade: DailyGrade; effortMinutes: number }
  | { kind: "workout"; planned: boolean; grade: DailyGrade; effortMinutes: number }
  | {
      kind: "workoutCardio"
      planned: boolean
      cardioMinutes: number
      grade: DailyGrade
      effortMinutes: number
    }
  | {
      /** Any other combination (steps and/or food alongside activity, or several pieces). */
      kind: "combo"
      /** Present when the combo includes a workout. */
      workout: { planned: boolean } | null
      /** Added cardio minutes, 0 when none. */
      cardioMinutes: number
      /** Added steps, 0 when none. */
      steps: number
      /** True when the combo includes bringing food onto the calorie goal (S only). */
      food: boolean
      grade: DailyGrade
      effortMinutes: number
    }

/** Real-effort model, in minutes. A brisk walk covers about this many steps a minute. */
export const SUGGESTION_STEPS_PER_MINUTE = 100
/** Real-effort cost of a completed workout, in minutes. */
export const SUGGESTION_WORKOUT_MINUTES = 45
/** Real-effort cost of logging the day's food onto the calorie goal, in minutes. */
export const SUGGESTION_FOOD_MINUTES = 10
/** Most cardio minutes a suggestion will ask for on top of the day. */
export const SUGGESTION_CARDIO_CAP = 60
/** A brand-new cardio session is never suggested shorter than this. */
export const SUGGESTION_MIN_NEW_CARDIO = 10

const GRADE_RANK: Record<DailyGrade, number> = { F: 0, C: 1, B: 2, A: 3, S: 4 }

/** Next band up from `grade`, or null at S. */
export function nextGradeBand(grade: DailyGrade): DailyGrade | null {
  switch (grade) {
    case "F":
      return "C"
    case "C":
      return "B"
    case "B":
      return "A"
    case "A":
      return "S"
    default:
      return null
  }
}

function withWorkout(day: DayValues): DayValues {
  // Completing a planned session turns one planned workout into a completed one.
  return {
    ...day,
    workouts: day.workouts + 1,
    plannedWorkouts: Math.max(0, (day.plannedWorkouts ?? 0) - 1),
  }
}

function withCardio(day: DayValues, minutes: number): DayValues {
  // Added minutes carry no HR, so `effectiveCardioMinutes` counts them at 1.0.
  return { ...day, cardioMinutes: day.cardioMinutes + minutes }
}

/** Smallest added cardio minutes (0, or within the cap) that reach `target`, with its grade. */
function cheapestCardio(
  base: DayValues,
  target: DailyGrade,
  grade: (day: DayValues) => DailyGrade,
): { minutes: number; grade: DailyGrade } | null {
  const reaches = (g: DailyGrade) => GRADE_RANK[g] >= GRADE_RANK[target]
  const without = grade(base)
  if (reaches(without)) return { minutes: 0, grade: without }
  const start = base.cardioMinutes > 0 ? 1 : SUGGESTION_MIN_NEW_CARDIO
  for (let minutes = start; minutes <= SUGGESTION_CARDIO_CAP; minutes++) {
    const result = grade(withCardio(base, minutes))
    if (reaches(result)) return { minutes, grade: result }
  }
  return null
}

type Candidate = {
  workout: boolean
  cardioMinutes: number
  steps: number
  food: boolean
  grade: DailyGrade
  effortMinutes: number
}

function partCount(c: Candidate): number {
  return Number(c.workout) + Number(c.cardioMinutes > 0) + Number(c.steps > 0) + Number(c.food)
}

function toSuggestion(c: Candidate, planned: boolean): GradeSuggestion {
  const base = { grade: c.grade, effortMinutes: c.effortMinutes }
  const cardio = c.cardioMinutes > 0
  if (!c.food) {
    if (c.steps > 0 && !c.workout && !cardio) return { kind: "steps", steps: c.steps, ...base }
    if (c.steps === 0 && !c.workout && cardio)
      return { kind: "cardio", cardioMinutes: c.cardioMinutes, ...base }
    if (c.steps === 0 && c.workout && !cardio) return { kind: "workout", planned, ...base }
    if (c.steps === 0 && c.workout && cardio)
      return { kind: "workoutCardio", planned, cardioMinutes: c.cardioMinutes, ...base }
  }
  return {
    kind: "combo",
    workout: c.workout ? { planned } : null,
    cardioMinutes: c.cardioMinutes,
    steps: c.steps,
    food: c.food,
    ...base,
  }
}

export function suggestGradeBoost(
  date: string,
  day: DayValues,
  goals: ProgressGoals,
  enabled: TrackKey[],
): GradeSuggestion | null {
  const grade = (values: DayValues) => scoreDay(date, values, goals, enabled).grade
  const current = grade(day)
  const target = nextGradeBand(current)
  if (!target) return null
  const planned = (day.plannedWorkouts ?? 0) > 0

  const stepsTarget = goals.steps.target || TRACKING_TARGET_DEFAULTS.steps
  // Step lines worth walking to: the step goal (B floor, S leg, step goal + cardio A) and the
  // absolute 10k line (workout + 10k A). Each is a separate option; none if already past.
  const stepGaps = [
    ...new Set(
      [stepsTarget, A_FLOOR_STEPS_WITH_WORKOUT]
        .map((line) => Math.ceil(line - day.steps))
        .filter((gap) => gap > 0),
    ),
  ]

  // Food is only a piece of the S combo, and only when logging more food can still put
  // the day on goal (nothing logged yet, or under the target on a bulk/maintain goal).
  // A cut day already over its target can't be fixed by logging more, so S is out of reach.
  const calorieTarget = goals.calories.target || 2000
  const foodOnGoal = isCalorieGoalHit(day.calories, calorieTarget, goals.calories.mode)
  const foodAddable = target === "S" && !foodOnGoal && day.calories < calorieTarget

  const candidates: Candidate[] = []
  for (const addWorkout of [false, true])
    for (const addSteps of [0, ...stepGaps])
      for (const addFood of foodAddable ? [false, true] : [false]) {
        let base = day
        if (addWorkout) base = withWorkout(base)
        if (addSteps > 0) base = { ...base, steps: base.steps + addSteps }
        if (addFood) base = { ...base, calories: calorieTarget }
        const cardio = cheapestCardio(base, target, grade)
        if (!cardio) continue
        const candidate: Candidate = {
          workout: addWorkout,
          cardioMinutes: cardio.minutes,
          steps: addSteps,
          food: addFood,
          grade: cardio.grade,
          effortMinutes:
            (addWorkout ? SUGGESTION_WORKOUT_MINUTES : 0) +
            cardio.minutes +
            addSteps / SUGGESTION_STEPS_PER_MINUTE +
            (addFood ? SUGGESTION_FOOD_MINUTES : 0),
        }
        if (partCount(candidate) > 0) candidates.push(candidate)
      }

  if (candidates.length === 0) return null
  // Least real effort first; ties go to the bigger grade, then the fewest pieces, then
  // the order tried (no workout before workout, no steps before steps).
  const best = candidates.reduce((a, b) => {
    if (b.effortMinutes !== a.effortMinutes) return b.effortMinutes < a.effortMinutes ? b : a
    if (GRADE_RANK[b.grade] !== GRADE_RANK[a.grade])
      return GRADE_RANK[b.grade] > GRADE_RANK[a.grade] ? b : a
    return partCount(b) < partCount(a) ? b : a
  })
  return toSuggestion(best, planned)
}

/** Row text for the suggestion, e.g. "Cardio · 10 min" or "1,000 steps". */
export function gradeSuggestionLabel(suggestion: GradeSuggestion): string {
  switch (suggestion.kind) {
    case "steps":
      return `${suggestion.steps.toLocaleString("en-US")} steps`
    case "cardio":
      return `Cardio · ${suggestion.cardioMinutes} min`
    case "workout":
      return suggestion.planned ? "Finish your planned workout" : "Workout"
    case "workoutCardio":
      return (
        (suggestion.planned ? "Planned workout" : "Workout") +
        ` + cardio · ${suggestion.cardioMinutes} min`
      )
    case "combo": {
      const parts: string[] = []
      if (suggestion.workout) parts.push(suggestion.workout.planned ? "Planned workout" : "Workout")
      if (suggestion.cardioMinutes > 0) parts.push(`cardio · ${suggestion.cardioMinutes} min`)
      if (suggestion.steps > 0) parts.push(`${suggestion.steps.toLocaleString("en-US")} steps`)
      if (suggestion.food) parts.push("food on goal")
      const text = parts.join(" + ")
      return text.charAt(0).toUpperCase() + text.slice(1)
    }
  }
}

/**
 * The suggestion to render on one Community member card, or null. `/api/grade-suggestion`
 * scores the viewer's current 5am tracking day and returns it as `day`, so the row shows
 * only on the viewer's own card while the panel shows that same day (between midnight
 * and 5am that is still yesterday's date, not the new calendar date).
 */
export function suggestionForMemberCard({
  memberId,
  viewerId,
  viewedDay,
  response,
}: {
  memberId: string
  viewerId: string
  viewedDay: string
  response: { day: string; suggestion: GradeSuggestion | null } | null | undefined
}): GradeSuggestion | null {
  if (!response || memberId !== viewerId || response.day !== viewedDay) return null
  return response.suggestion
}
