import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import {
  scoreDay,
  type DailyGrade,
  type DayValues,
  type ProgressGoals,
  type TrackKey,
} from "@/lib/grid-progress"

/**
 * Private "Suggested" preview for the signed-in user's own day: the lowest-effort single
 * addition (a workout, a cardio session, the steps left to the step goal, or — only when
 * neither alone gets there — a workout plus cardio) that lifts the day into the next grade
 * band. Pure: it simulates the day through the real `scoreDay` and changes nothing.
 *
 * Never suggests food. Never shown to anyone but the day owner (see the owner-only
 * `/api/grade-suggestion` route).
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

/** Real-effort model, in minutes. A brisk walk covers about this many steps a minute. */
export const SUGGESTION_STEPS_PER_MINUTE = 100
/** Real-effort cost of a completed workout, in minutes. */
export const SUGGESTION_WORKOUT_MINUTES = 45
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

/** Smallest added cardio minutes (within the cap) that reach `target`, with its grade. */
function cheapestCardio(
  base: DayValues,
  target: DailyGrade,
  grade: (day: DayValues) => DailyGrade,
): { minutes: number; grade: DailyGrade } | null {
  const start = base.cardioMinutes > 0 ? 1 : SUGGESTION_MIN_NEW_CARDIO
  for (let minutes = start; minutes <= SUGGESTION_CARDIO_CAP; minutes++) {
    const result = grade(withCardio(base, minutes))
    if (GRADE_RANK[result] >= GRADE_RANK[target]) return { minutes, grade: result }
  }
  return null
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
  const reaches = (g: DailyGrade) => GRADE_RANK[g] >= GRADE_RANK[target]
  const planned = (day.plannedWorkouts ?? 0) > 0

  const options: GradeSuggestion[] = []

  const stepsTarget = goals.steps.target || TRACKING_TARGET_DEFAULTS.steps
  const stepsGap = Math.ceil(stepsTarget - day.steps)
  if (stepsGap > 0) {
    const g = grade({ ...day, steps: day.steps + stepsGap })
    if (reaches(g))
      options.push({
        kind: "steps",
        steps: stepsGap,
        grade: g,
        effortMinutes: stepsGap / SUGGESTION_STEPS_PER_MINUTE,
      })
  }

  const cardio = cheapestCardio(day, target, grade)
  if (cardio)
    options.push({
      kind: "cardio",
      cardioMinutes: cardio.minutes,
      grade: cardio.grade,
      effortMinutes: cardio.minutes,
    })

  const trained = withWorkout(day)
  const workoutGrade = grade(trained)
  if (reaches(workoutGrade))
    options.push({
      kind: "workout",
      planned,
      grade: workoutGrade,
      effortMinutes: SUGGESTION_WORKOUT_MINUTES,
    })

  if (!cardio && !reaches(workoutGrade)) {
    const combo = cheapestCardio(trained, target, grade)
    if (combo)
      options.push({
        kind: "workoutCardio",
        planned,
        cardioMinutes: combo.minutes,
        grade: combo.grade,
        effortMinutes: SUGGESTION_WORKOUT_MINUTES + combo.minutes,
      })
  }

  if (options.length === 0) return null
  // Least real effort first; ties go to the bigger grade, then the listed order
  // (steps, cardio, workout, workout + cardio).
  return options.reduce((best, option) =>
    option.effortMinutes < best.effortMinutes ||
    (option.effortMinutes === best.effortMinutes &&
      GRADE_RANK[option.grade] > GRADE_RANK[best.grade])
      ? option
      : best,
  )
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
  }
}
