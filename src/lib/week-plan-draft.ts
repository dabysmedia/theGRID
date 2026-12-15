import {
  focusForName,
  focusWorkout,
  isRestSlot,
  MAX_WORKOUTS_PER_DAY,
  normalizeSlot,
  REST_SLOT,
  splitRotation,
  type CardioPlacement,
  type PlanSlotWorkout,
  type WeekPlanResponse,
  type WeekPlanSave,
  type WeekPlanSlot,
} from "@/lib/week-plan"
import { sameWorkoutName } from "@/lib/workouts/plan-day"
import {
  normalizeTrainingSplit,
  trainingSplitFocuses,
  type TrainingSplitFocus,
} from "@/lib/workouts/training-split"

/**
 * The planning wizard's working copy of a week (the app's sheet and onboarding's first week):
 * one slot per day of the period, and whether it repeats. Pure, so the app's steps stay thin.
 *
 * Days before today are the past: with "Repeat every week" off they only show what happened;
 * with it on they can be changed too, for the repeating week (never the plans themselves).
 */
export type PlanDraft = { slots: WeekPlanSlot[]; repeat: boolean }

/** What a day can be: the split's focuses (in order), then the member's routines. */
export type PlanOption = PlanSlotWorkout & { key: string; hint: string | null }

export function planFocuses(data: Pick<WeekPlanResponse, "split">): TrainingSplitFocus[] {
  return trainingSplitFocuses(normalizeTrainingSplit(data.split))
}

export function planOptions(data: Pick<WeekPlanResponse, "split" | "routines">): PlanOption[] {
  const focuses = planFocuses(data)
  const fromSplit = focuses.map((focus) => ({
    ...focusWorkout(focus, data.routines),
    key: `focus:${focus.id}`,
    hint: focus.hint,
  }))
  // A routine named like a focus is already that focus's option.
  const routines = data.routines
    .filter((routine) => !focuses.some((focus) => sameWorkoutName(focus.label, routine.name)))
    .map((routine) => ({
      name: routine.name,
      templateId: routine.id,
      focusId: null,
      key: `routine:${routine.id}`,
      hint: null,
    }))
  return [...fromSplit, ...routines]
}

/** Whether a slot's workout is this option. */
export function isOption(workout: PlanSlotWorkout | undefined, option: PlanOption): boolean {
  if (!workout) return false
  if (workout.templateId && option.templateId) return workout.templateId === option.templateId
  if (workout.focusId && option.focusId) return workout.focusId === option.focusId
  return sameWorkoutName(workout.name, option.name)
}

/** A planned session, known only by name, as a slot workout: its routine or focus when it has one. */
export function workoutFromName(
  name: string,
  data: Pick<WeekPlanResponse, "split" | "routines">,
): PlanSlotWorkout {
  const routines = data.routines.filter((routine) => sameWorkoutName(routine.name, name))
  const focus = focusForName(name, planFocuses(data))
  return { name, templateId: routines.length === 1 ? routines[0]!.id : null, focusId: focus?.id ?? null }
}

function plannedSlot(day: WeekPlanResponse["days"][number], data: WeekPlanResponse): WeekPlanSlot {
  return normalizeSlot({
    workouts: day.plan.workouts.map((workout) => workoutFromName(workout.name, data)),
    cardio: day.plan.cardio,
  })
}

/** The split's next focuses for `dates`, carrying on after the focus last trained. */
function suggestedSlots(data: WeekPlanResponse, dates: readonly string[]): Map<string, WeekPlanSlot> {
  const focuses = splitRotation(dates.length, planFocuses(data), data.lastFocusId)
  return new Map(
    dates.map((date, index) => {
      const focus = focuses[index]
      return [date, { workouts: focus ? [focusWorkout(focus, data.routines)] : [], cardio: null }]
    }),
  )
}

/**
 * Where the wizard starts: what's planned from today on (or the repeating week, or the
 * suggested days when nothing is), and for the past, the repeating week or what was planned
 * or trained, so turning "Repeat every week" on keeps the week as it was lived.
 */
export function initialDraft(data: WeekPlanResponse): PlanDraft {
  const template = data.repeat?.slots ?? null
  const ahead = data.days.filter((day) => !day.past)
  const plannedAhead = ahead.some((day) => day.plan.workouts.length > 0 || day.plan.cardio != null)
  const suggested = suggestedSlots(data, data.suggestedDays)
  const slots = data.days.map((day, index) => {
    if (day.past) {
      if (template) return template[index] ?? REST_SLOT
      const planned = plannedSlot(day, data)
      if (!isRestSlot(planned)) return planned
      const done = day.done.workouts.slice(0, MAX_WORKOUTS_PER_DAY).map((name) => workoutFromName(name, data))
      return { workouts: done, cardio: null }
    }
    if (plannedAhead) return plannedSlot(day, data)
    if (template) return template[index] ?? REST_SLOT
    return suggested.get(day.date) ?? REST_SLOT
  })
  return { slots, repeat: data.repeat != null }
}

/** Whether a day can be changed: from today on always, the past only for the repeating week. */
export function isEditable(draft: PlanDraft, day: Pick<WeekPlanResponse["days"][number], "past">): boolean {
  return !day.past || draft.repeat
}

function withSlot(draft: PlanDraft, index: number, slot: WeekPlanSlot): PlanDraft {
  const slots = draft.slots.slice()
  slots[index] = normalizeSlot(slot)
  return { ...draft, slots }
}

/**
 * Turns a day into a training day (with the focus that follows the nearest training day before
 * it, or the one last trained) or back into rest. A rest day keeps its cardio, on its own.
 */
/** A rest day: the lift goes, any cardio stays as a session of its own. */
export function restDay(draft: PlanDraft, index: number): PlanDraft {
  const slot = draft.slots[index] ?? REST_SLOT
  const cardio = slot.cardio ? { ...slot.cardio, placement: "separate" as const } : null
  return withSlot(draft, index, { workouts: [], cardio })
}

export function toggleTrainingDay(draft: PlanDraft, index: number, data: WeekPlanResponse): PlanDraft {
  const slot = draft.slots[index] ?? REST_SLOT
  if (slot.workouts.length > 0) return restDay(draft, index)
  const focuses = planFocuses(data)
  let previous: string | null = data.lastFocusId
  for (let at = index - 1; at >= 0; at -= 1) {
    const focusId = draft.slots[at]?.workouts.find((workout) => workout.focusId)?.focusId
    if (focusId) {
      previous = focusId
      break
    }
  }
  const [focus] = splitRotation(1, focuses, previous)
  if (!focus) return draft
  return withSlot(draft, index, { workouts: [focusWorkout(focus, data.routines)], cardio: slot.cardio })
}

/** The day's workout, picked from the options (it replaces whatever the day had). */
export function setDayWorkout(draft: PlanDraft, index: number, option: PlanOption): PlanDraft {
  const slot = draft.slots[index] ?? REST_SLOT
  const workout = { name: option.name, templateId: option.templateId, focusId: option.focusId }
  return withSlot(draft, index, { workouts: [workout], cardio: slot.cardio })
}

/** The day's cardio: minutes (null for none) and where it sits. */
export function setDayCardio(
  draft: PlanDraft,
  index: number,
  minutes: number | null,
  placement: CardioPlacement | null,
): PlanDraft {
  const slot = draft.slots[index] ?? REST_SLOT
  const cardio = minutes == null ? null : { minutes, placement: slot.workouts.length > 0 ? placement : "separate" }
  return withSlot(draft, index, { workouts: slot.workouts, cardio })
}

export function setRepeat(draft: PlanDraft, repeat: boolean): PlanDraft {
  return { ...draft, repeat }
}

/** Workouts done this period plus those planned from today on, against the goal. */
export function draftCount(data: WeekPlanResponse, draft: PlanDraft): { workouts: number; goal: number } {
  const planned = data.days.reduce(
    (sum, day, index) => sum + (day.past ? 0 : (draft.slots[index]?.workouts.length ?? 0)),
    0,
  )
  return { workouts: data.done + planned, goal: data.period.goal }
}

/**
 * `PUT /api/week-plan`: the days from today on, and the repeating week (all its days when on;
 * null when it was on and now isn't; left out otherwise).
 */
export function draftToSave(data: WeekPlanResponse, draft: PlanDraft): WeekPlanSave {
  const days = data.days.flatMap((day, index) =>
    day.past ? [] : [{ date: day.date, slot: draft.slots[index] ?? REST_SLOT }],
  )
  const save: WeekPlanSave = { periodStart: data.period.startDate, days }
  if (draft.repeat) save.repeat = { slots: draft.slots }
  else if (data.repeat) save.repeat = null
  return save
}
