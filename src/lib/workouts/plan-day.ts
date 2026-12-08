import { stepsDayKey } from "@/lib/steps-day"
import type { TrainingSplitFocus } from "@/lib/workouts/training-split"

/**
 * Shared "plan a day" logic used by the Workout planner modal and the Community
 * calendar. Both surfaces write the same `planned` WorkoutSession rows through
 * `/api/workout-plans`, so a day planned in one place reads identically in the other.
 */

export interface PlannedWorkoutRow {
  id: string
  name: string
  date: string
  coverImageUrl?: string | null
}

export interface PlanRoutine {
  id: string
  name: string
}

/** What the user picked for a day; `null` clears the day. */
export type PlanDayChoice =
  | { kind: "focus"; focus: TrainingSplitFocus }
  | { kind: "routine"; routine: PlanRoutine }
  | null

/** Short focus labels for compact day cells (planner rotation grid, Community calendar). */
export const FOCUS_SHORT: Record<string, string> = {
  push: "Push",
  pull: "Pull",
  legs: "Legs",
  upper: "Upper",
  lower: "Lower",
  full_body: "Full",
  chest: "Chest",
  back: "Back",
  shoulders_arms: "Arms",
}

export function sameWorkoutName(a: string, b: string): boolean {
  return (
    a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase()
  )
}

/**
 * Compact label for a planned day: the split focus short name when a plan matches one,
 * otherwise the first plan's name (truncated to fit a day cell). `null` = nothing planned.
 */
export function plannedDayLabel(
  planNames: readonly string[],
  focuses: readonly TrainingSplitFocus[],
): string | null {
  const focusMatch = focuses.find((focus) =>
    planNames.some((name) => sameWorkoutName(name, focus.label)),
  )
  if (focusMatch) return FOCUS_SHORT[focusMatch.id] ?? focusMatch.label
  const first = planNames[0]
  if (!first) return null
  return first.length <= 10 ? first : `${first.slice(0, 9)}…`
}

/**
 * True when `day` (yyyy-MM-dd) is strictly after the user's current 5am→5am tracking day
 * in `timeZone`, the same "today" as food, steps and live workouts. Between midnight and
 * 5am the tracking day is still yesterday, so the new calendar date is still the future.
 */
export function isFuturePlanDay(
  day: string,
  now: Date = new Date(),
  timeZone?: string | null,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  return day > stepsDayKey(now, timeZone)
}

/**
 * True when `day` is the user's current tracking day or later: the days whose plan can
 * still be set, swapped or cleared. Between midnight and 5am the still-running tracking
 * day (yesterday's date) stays plannable. Today is included so a plan made for today
 * isn't stuck once the day arrives; only rows that are still plans are ever touched
 * (see `isWorkoutPlanEditable`), so started/completed workouts and logged cardio stay put.
 */
export function isPlannableDay(
  day: string,
  now: Date = new Date(),
  timeZone?: string | null,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  return day >= stepsDayKey(now, timeZone)
}

export interface CommunityDayView {
  /** The viewer's current tracking day (5am→5am in their timezone). */
  today: string
  /** The viewed day is after today: the Community panel shows only the planning panel. */
  planning: boolean
  /**
   * The viewed day is today: activity cards, where the viewer's own still-unstarted plan
   * gets a small "Edit plan" button (see `todayPlanEditTarget`).
   */
  planningToday: boolean
}

/** How the Community panel treats the viewed `day` for the signed-in viewer. */
export function communityDayView(
  day: string,
  now: Date = new Date(),
  timeZone?: string | null,
): CommunityDayView {
  const planning = isFuturePlanDay(day, now, timeZone)
  return {
    today: stepsDayKey(now, timeZone),
    planning,
    planningToday: !planning && isPlannableDay(day, now, timeZone),
  }
}

/** Which planned item on the activity card today's "Edit plan" button sits next to. */
export type TodayPlanEditTarget = { kind: "workout"; index: number } | { kind: "cardio" }

/**
 * Where today's "Edit plan" button goes on a Community activity card: next to the first
 * planned (not yet started) workout, else next to the planned cardio. `null` = no button.
 * Only the viewer's own card on their current tracking day qualifies. Started/completed
 * workouts aren't `planned`, and logged cardio is no longer a PlannedCardio row, so once
 * nothing is still just a plan the button disappears.
 */
export function todayPlanEditTarget({
  planningToday,
  memberId,
  viewerId,
  entry,
}: {
  planningToday: boolean
  memberId: string
  viewerId: string | null | undefined
  entry:
    | {
        training: readonly { planned: boolean }[]
        plannedCardioMinutes?: number | null
      }
    | null
    | undefined
}): TodayPlanEditTarget | null {
  if (!planningToday || !viewerId || memberId !== viewerId || !entry) return null
  const index = entry.training.findIndex((session) => session.planned)
  if (index >= 0) return { kind: "workout", index }
  if (entry.plannedCardioMinutes != null) return { kind: "cardio" }
  return null
}

/**
 * Whether a WorkoutSession row may still be swapped or un-planned through the planner.
 * Only `planned` rows qualify: once started (`active`) or finished (`completed`, or a
 * `superseded` start) it is history, and `/api/workout-plans` refuses to delete it.
 */
export function isWorkoutPlanEditable(status: string | null | undefined): boolean {
  return String(status ?? "").trim().toLowerCase() === "planned"
}

/** Message for a plan that turned into a real workout (started or completed). */
export const WORKOUT_PLAN_LOCKED_MESSAGE =
  "That workout has already been started, so it can't be changed or removed here."

/** Whether a choice is already the day's only plan (picking it again toggles it off). */
export function choiceMatchesPlans(
  choice: Exclude<PlanDayChoice, null>,
  existing: readonly Pick<PlannedWorkoutRow, "name">[],
): boolean {
  const label = choice.kind === "focus" ? choice.focus.label : choice.routine.name
  return existing.length === 1 && sameWorkoutName(existing[0]!.name, label)
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>

/**
 * Replace everything planned on `date` with `choice` (the planner's semantics):
 * delete existing plans, then create the new one — unless the choice is already the
 * day's only plan, in which case it toggles off. A focus links the user's routine of the
 * same name when exactly one exists. Returns the created plan, or `null` if the day is now clear.
 */
export async function replacePlannedDay({
  date,
  existing,
  choice,
  templates,
  fetcher,
}: {
  date: string
  existing: readonly PlannedWorkoutRow[]
  choice: PlanDayChoice
  templates: readonly PlanRoutine[]
  fetcher: Fetcher
}): Promise<PlannedWorkoutRow | null> {
  const togglingOff = choice != null && choiceMatchesPlans(choice, existing)
  for (const plan of existing) {
    const response = await fetcher(`/api/workout-plans?id=${encodeURIComponent(plan.id)}`, {
      method: "DELETE",
    })
    const data = (await response.json().catch(() => ({}))) as { error?: string }
    // Already removed (another tab) is fine: the plan is gone either way. A 409 means it
    // was started or completed meanwhile — stop, so nothing is swapped in on top of it.
    if (!response.ok && response.status !== 404) {
      throw new Error(
        data.error ??
          (response.status === 409 ? WORKOUT_PLAN_LOCKED_MESSAGE : "Could not update this day."),
      )
    }
  }
  if (!choice || togglingOff) return null

  let body: Record<string, string>
  if (choice.kind === "routine") {
    body = { date, name: choice.routine.name, templateId: choice.routine.id }
  } else {
    const named = templates.filter((template) => sameWorkoutName(template.name, choice.focus.label))
    body = {
      date,
      name: choice.focus.label,
      ...(named.length === 1 ? { templateId: named[0]!.id } : {}),
    }
  }
  const response = await fetcher("/api/workout-plans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({}))) as PlannedWorkoutRow & { error?: string }
  if (!response.ok) throw new Error(data.error ?? "Could not schedule workout.")
  return data
}
