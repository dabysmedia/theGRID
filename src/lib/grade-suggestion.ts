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
import { sameWorkoutName } from "@/lib/workouts/plan-day"
import type { TrainingSplitFocus } from "@/lib/workouts/training-split"

/**
 * Private "Next grade" preview for the signed-in user's own day: the best way to lift the
 * day into the next grade band, whatever band it is in now. Every combination of the
 * pieces a member can still add by logging more is tried — a workout, cardio minutes, the
 * steps left to the step goal or to the 10k workout line and, for S only, food on goal —
 * so multi-part floors (workout + 15 min cardio, 60 min cardio alone, step goal + 30 min
 * cardio, workout + 10k steps) and the full S combo are always found. Each is simulated
 * through the real `scoreDay`; nothing is changed.
 *
 * Candidates are ranked by real effort in minutes, adjusted by the member's week when the
 * caller passes a `SuggestionContext` (see `suggestionCost`):
 * - Gym days are a budget. Once the workouts done plus the ones planned later in the week
 *   (or work rotation) cover the goal set in onboarding, and today isn't one of the planned
 *   days, a workout is never suggested; steps or cardio get the grade instead. A workout is
 *   only kept when nothing else can reach the next band.
 * - A workout planned for today leads. Behind on the goal (sessions still needed beyond
 *   the ones planned), the next routine leads unless a few minutes of walking or cardio
 *   already lift the band; on the last open day to still make the goal it always leads.
 * - Three or more days trained in a row, or a late hour, make a fresh gym trip dearer.
 * - Cardio planned for today is cheaper to suggest up to the planned minutes.
 * The workout names the session to do: today's plan, else the next routine in the member's
 * rotation (see `pickNextWorkout`). A second option of another kind rides along as
 * `alternative`, so the row is never a single take-it-or-leave-it line.
 *
 * Food is only ever suggested as part of the S combo (S requires it); lower bands are
 * reached through activity alone. Never shown to anyone but the day owner (see the
 * owner-only `/api/grade-suggestion` route).
 */

/** The session a workout suggestion points at. */
export type WorkoutPick = {
  /** Routine or split focus name, e.g. "Push Day" or "Upper". */
  name: string
  /** Where it came from: today's plan, the routine rotation, or the training split. */
  source: "planned" | "routine" | "split"
  /** The routine (WorkoutTemplate) to start, when there is one. */
  templateId: string | null
  /** Today's planned WorkoutSession, for `source: "planned"`. */
  sessionId: string | null
}

/** Context fields any suggestion may carry; all optional so older payloads still render. */
type SuggestionExtras = {
  /** The session to do, on suggestions that include a workout. */
  routine?: WorkoutPick | null
  /** Why this, in a few words ("2 of 3 workouts this week"). */
  reason?: string | null
  /** The best option of another kind, never nested further. */
  alternative?: GradeSuggestion | null
}

export type GradeSuggestion = SuggestionExtras &
  (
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
  )

/** What the member's week looks like, for weighing a workout against steps or cardio. */
export type SuggestionWeek = {
  /** Workouts per period, from onboarding (`User.workoutGoalPerCycle`). */
  goal: number
  /** Workouts completed this period, today included. */
  done: number
  /** Workouts planned on the days after today, still inside this period. */
  plannedAhead: number
  /** Distinct days after today that already hold a planned workout. */
  plannedAheadDays: number
  /** Days left in the period after today. */
  daysLeft: number
  /** A calendar week (Mon–Sun) or a work rotation. */
  mode: "calendar" | "rotation"
}

export type SuggestionContext = {
  /** Local hour (0–23) right now; the tracking day runs 5am → 5am. */
  hour?: number | null
  week?: SuggestionWeek | null
  /** Days in a row trained right before today. */
  trainedStreak?: number
  /** Cardio minutes planned for today (PlannedCardio). */
  plannedCardioMinutes?: number
  /** The session a workout suggestion should name; see `pickNextWorkout`. */
  workout?: WorkoutPick | null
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

/** Ranking cost of a workout already planned for today: it's the plan, so it leads. */
export const WORKOUT_COST_PLANNED = 0
/**
 * Ranking cost of a workout while the weekly goal still needs unplanned sessions: it leads,
 * unless a walk or cardio under this many minutes already lifts the band.
 */
export const WORKOUT_COST_BEHIND = 8
/** Ranking cost of a workout when today is the last open day to still make the goal. */
export const WORKOUT_COST_MUST = 0
/** Added to a workout after this many days trained in a row (recovery). */
export const RECOVERY_STREAK_DAYS = 3
export const WORKOUT_RECOVERY_PENALTY = 15
/** From this local hour (until the 5am day boundary) a gym trip costs more. */
export const LATE_HOUR = 21
export const WORKOUT_LATE_PENALTY = 25
/** Cardio minutes inside today's plan count at this share of their real time. */
export const PLANNED_CARDIO_DISCOUNT = 0.5
/** An alternative is offered only when it costs at most this much more than the pick. */
export const ALTERNATIVE_WINDOW_MINUTES = 40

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
  /** Effort adjusted by the member's week; what the ranking compares. */
  cost: number
}

export type SuggestionFamily = "workout" | "cardio" | "steps" | "food"

function partCount(c: Candidate): number {
  return Number(c.workout) + Number(c.cardioMinutes > 0) + Number(c.steps > 0) + Number(c.food)
}

function familyOf(c: Candidate): SuggestionFamily {
  if (c.workout) return "workout"
  if (c.cardioMinutes > 0) return "cardio"
  if (c.steps > 0) return "steps"
  return "food"
}

/** How the week weighs a workout today. */
type WorkoutStance = {
  /** Today holds a planned session. */
  planned: boolean
  /** The gym-day budget is spent: done + planned ahead already cover the goal. */
  covered: boolean
  /** Workouts still needed beyond what's done and planned ahead. */
  needed: number
  /** Today is the last open day to still make the goal. */
  mustToday: boolean
  /** Enough days in a row trained that today reads as a recovery day. */
  recovery: boolean
  /** It's late in the tracking day. */
  late: boolean
  /** A workout is already done today, so another would be a second session. */
  trainedToday: boolean
}

function workoutStance(day: DayValues, context: SuggestionContext | undefined): WorkoutStance {
  const planned = (day.plannedWorkouts ?? 0) > 0
  const week = context?.week
  const hour = context?.hour
  const late = hour != null && (hour >= LATE_HOUR || hour < 5)
  const recovery = (context?.trainedStreak ?? 0) >= RECOVERY_STREAK_DAYS
  const trainedToday = day.workouts > 0
  if (!week || week.goal <= 0) {
    return { planned, covered: false, needed: 0, mustToday: false, recovery, late, trainedToday }
  }
  const covered = week.done + week.plannedAhead >= week.goal
  const needed = Math.max(0, week.goal - week.done - week.plannedAhead)
  // Days after today that are still free to train on.
  const openDaysAfter = Math.max(0, week.daysLeft - week.plannedAheadDays)
  // Training today already counts toward the goal, so only a gap that today closes counts.
  const mustToday = !planned && !trainedToday && needed > openDaysAfter
  return { planned, covered, needed, mustToday, recovery, late, trainedToday }
}

/**
 * Ranking cost of a candidate: real effort, with the workout part re-priced by the week.
 * Cardio inside today's plan is cheaper, the plan having been made already.
 */
function suggestionCost(
  c: Omit<Candidate, "cost">,
  stance: WorkoutStance,
  context: SuggestionContext | undefined,
): number {
  let cost = c.effortMinutes
  if (c.workout) {
    let workout = SUGGESTION_WORKOUT_MINUTES
    if (stance.planned) workout = WORKOUT_COST_PLANNED
    else if (stance.mustToday) workout = WORKOUT_COST_MUST
    // A second session the same day gets no catch-up discount.
    else if (stance.needed > 0 && !stance.trainedToday) workout = WORKOUT_COST_BEHIND
    if (stance.recovery && !stance.planned && !stance.mustToday) workout += WORKOUT_RECOVERY_PENALTY
    if (stance.late && !stance.mustToday) workout += WORKOUT_LATE_PENALTY
    cost += workout - SUGGESTION_WORKOUT_MINUTES
  }
  const plannedCardio = context?.plannedCardioMinutes ?? 0
  if (c.cardioMinutes > 0 && plannedCardio > 0) {
    cost -= Math.min(c.cardioMinutes, plannedCardio) * PLANNED_CARDIO_DISCOUNT
  }
  return cost
}

/** Least cost first; ties go to the bigger grade, then the fewest pieces, then the order tried. */
function better(a: Candidate, b: Candidate): Candidate {
  if (b.cost !== a.cost) return b.cost < a.cost ? b : a
  if (GRADE_RANK[b.grade] !== GRADE_RANK[a.grade])
    return GRADE_RANK[b.grade] > GRADE_RANK[a.grade] ? b : a
  return partCount(b) < partCount(a) ? b : a
}

function periodWord(week: SuggestionWeek): string {
  return week.mode === "rotation" ? "this rotation" : "this week"
}

/** A few words on why this suggestion, from the member's week; null when nothing to add. */
function reasonFor(
  c: Candidate,
  stance: WorkoutStance,
  context: SuggestionContext | undefined,
): string | null {
  const week = context?.week
  if (c.workout) {
    const parts: string[] = []
    if (stance.planned) parts.push("Planned for today")
    if (week && week.goal > 0 && week.done < week.goal) {
      if (stance.mustToday) parts.push(`Needed for ${week.goal} ${periodWord(week)}`)
      else parts.push(`${week.done} of ${week.goal} done ${periodWord(week)}`)
    }
    return parts.length ? parts.join(" · ") : null
  }
  if (week && week.goal > 0 && stance.covered && !stance.planned) {
    if (week.done >= week.goal) return `${week.goal} of ${week.goal} workouts done ${periodWord(week)}`
    return `Gym days covered: ${week.done} done, ${week.plannedAhead} planned`
  }
  if (stance.recovery && !stance.planned) {
    return `Recovery pace: ${context?.trainedStreak} days trained in a row`
  }
  const plannedCardio = context?.plannedCardioMinutes ?? 0
  if (c.cardioMinutes > 0 && plannedCardio > 0) return `${plannedCardio} min cardio planned today`
  return null
}

function toSuggestion(
  c: Candidate,
  stance: WorkoutStance,
  context: SuggestionContext | undefined,
): GradeSuggestion {
  const planned = stance.planned
  const routine = c.workout ? (context?.workout ?? null) : null
  const base = {
    grade: c.grade,
    effortMinutes: c.effortMinutes,
    ...(routine ? { routine } : {}),
    ...(context ? { reason: reasonFor(c, stance, context) } : {}),
  }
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
  context?: SuggestionContext,
): GradeSuggestion | null {
  const grade = (values: DayValues) => scoreDay(date, values, goals, enabled).grade
  const current = grade(day)
  const target = nextGradeBand(current)
  if (!target) return null
  const stance = workoutStance(day, context)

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
        const raw = {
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
        const candidate: Candidate = { ...raw, cost: suggestionCost(raw, stance, context) }
        if (partCount(candidate) > 0) candidates.push(candidate)
      }

  if (candidates.length === 0) return null
  // A spent gym-day budget rules a workout out, unless only a workout reaches the band.
  const budgetOut = stance.covered && !stance.planned
  const allowed = budgetOut ? candidates.filter((c) => !c.workout) : candidates
  const pool = allowed.length > 0 ? allowed : candidates
  const best = pool.reduce(better)
  const suggestion = toSuggestion(best, stance, context)
  if (!context) return suggestion

  // One more option of another kind, when it isn't far off the pick.
  const others = pool.filter(
    (c) => familyOf(c) !== familyOf(best) && c.cost <= best.cost + ALTERNATIVE_WINDOW_MINUTES,
  )
  const alternative = others.length > 0 ? others.reduce(better) : null
  return {
    ...suggestion,
    alternative: alternative ? toSuggestion(alternative, stance, context) : null,
  }
}

/** Most recent session date matching `name`, or null. Dates are yyyy-MM-dd. */
function lastDone(name: string, recent: readonly { name: string; date: string }[]): string | null {
  let last: string | null = null
  for (const session of recent) {
    if (sameWorkoutName(session.name, name) && (last == null || session.date > last)) last = session.date
  }
  return last
}

/** A split focus is done as "Upper" or, from the free-form start, "Upper workout". */
function focusLastDone(
  focus: TrainingSplitFocus,
  recent: readonly { name: string; date: string }[],
): string | null {
  const a = lastDone(focus.label, recent)
  const b = lastDone(`${focus.label} workout`, recent)
  if (a == null) return b
  if (b == null) return a
  return a > b ? a : b
}

/**
 * The session a workout suggestion should name. Today's plan wins. Otherwise the member's
 * rotation: whichever of routines or split focuses they trained most recently, and within
 * it the one done longest ago (a routine not done in the history window is out of the
 * rotation; a split focus never is). With no history, the first routine, else the first focus.
 */
export function pickNextWorkout({
  plannedToday,
  routines,
  recent,
  focuses,
}: {
  /** Today's planned sessions, earliest first. */
  plannedToday: readonly { id: string; name: string; templateId: string | null }[]
  /** The member's routines in their own order. */
  routines: readonly { id: string; name: string }[]
  /** Completed sessions in the history window. */
  recent: readonly { name: string; date: string }[]
  focuses: readonly TrainingSplitFocus[]
}): WorkoutPick | null {
  const plan = plannedToday[0]
  if (plan) return { name: plan.name, source: "planned", templateId: plan.templateId, sessionId: plan.id }

  const routineRows = routines.map((routine, order) => ({
    pick: { name: routine.name, source: "routine", templateId: routine.id, sessionId: null } as WorkoutPick,
    last: lastDone(routine.name, recent),
    order,
  }))
  const focusRows = focuses.map((focus, order) => ({
    pick: { name: focus.label, source: "split", templateId: null, sessionId: null } as WorkoutPick,
    last: focusLastDone(focus, recent),
    order,
  }))
  const latest = (rows: { last: string | null }[]) =>
    rows.reduce<string | null>((max, row) => (row.last != null && (max == null || row.last > max) ? row.last : max), null)
  const routineLatest = latest(routineRows)
  const focusLatest = latest(focusRows)

  type Row = (typeof routineRows)[number]
  const oldest = (rows: Row[]) =>
    rows.reduce((a, b) => {
      // Never done sorts first; then the oldest date; then the member's own order.
      if (a.last !== b.last) {
        if (a.last == null) return a
        if (b.last == null) return b
        return b.last < a.last ? b : a
      }
      return b.order < a.order ? b : a
    })

  if (routineLatest != null && (focusLatest == null || routineLatest >= focusLatest)) {
    return oldest(routineRows.filter((row) => row.last != null)).pick
  }
  if (focusLatest != null) return oldest(focusRows).pick
  if (routineRows.length > 0) return routineRows[0].pick
  return focusRows[0]?.pick ?? null
}

/** The workout part of a label: the named session when known. */
function workoutText(planned: boolean, routine: WorkoutPick | null | undefined): string {
  if (routine) return `${routine.source === "planned" ? "Planned" : "Workout"} · ${routine.name}`
  return planned ? "Planned workout" : "Workout"
}

/** Row text for the suggestion, e.g. "Cardio · 10 min", "1,000 steps" or "Workout · Push Day". */
export function gradeSuggestionLabel(suggestion: GradeSuggestion): string {
  switch (suggestion.kind) {
    case "steps":
      return `${suggestion.steps.toLocaleString("en-US")} steps`
    case "cardio":
      return `Cardio · ${suggestion.cardioMinutes} min`
    case "workout":
      if (suggestion.routine) return workoutText(suggestion.planned, suggestion.routine)
      return suggestion.planned ? "Finish your planned workout" : "Workout"
    case "workoutCardio":
      return `${workoutText(suggestion.planned, suggestion.routine)} + cardio · ${suggestion.cardioMinutes} min`
    case "combo": {
      const parts: string[] = []
      if (suggestion.workout) parts.push(workoutText(suggestion.workout.planned, suggestion.routine))
      if (suggestion.cardioMinutes > 0) parts.push(`cardio · ${suggestion.cardioMinutes} min`)
      if (suggestion.steps > 0) parts.push(`${suggestion.steps.toLocaleString("en-US")} steps`)
      if (suggestion.food) parts.push("food on goal")
      const text = parts.join(" + ")
      return text.charAt(0).toUpperCase() + text.slice(1)
    }
  }
}

/** Which icon a suggestion reads as: its leading piece. */
export function gradeSuggestionFamily(suggestion: GradeSuggestion): SuggestionFamily {
  if (suggestion.kind !== "combo") {
    return suggestion.kind === "workoutCardio" ? "workout" : suggestion.kind
  }
  if (suggestion.workout) return "workout"
  if (suggestion.cardioMinutes > 0) return "cardio"
  if (suggestion.steps > 0) return "steps"
  return "food"
}

/** True when the suggestion includes doing a workout. */
export function suggestionHasWorkout(suggestion: GradeSuggestion): boolean {
  return gradeSuggestionFamily(suggestion) === "workout"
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
