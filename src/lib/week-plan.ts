import { clampTrainingDays, trainingWeekdays } from "@/lib/onboarding/training"
import type { TrackingPeriod } from "@/lib/work-cycle"
import { sameWorkoutName } from "@/lib/workouts/plan-day"
import type { TrainingSplitFocus } from "@/lib/workouts/training-split"

/**
 * Planning a whole week (or work rotation) at once: the weekly planning wizard, the
 * repeating week ("Every week"), the bell's "plan your week" prompt and the missed-day
 * prompt (move, swap or drop). Pure, shared by the server (src/lib/week-plan-server.ts),
 * the app and the tests.
 *
 * A plan is what the rest of the app already reads: a `planned` WorkoutSession per workout
 * and one PlannedCardio per day. Plans never count toward a grade, XP or a goal, so nothing
 * here can cost a member anything; a missed plan only ever asks where it should go.
 */

/** "guide": the hub prompts until the week is planned. "self": prompts wait in the bell. */
export type PlanMode = "guide" | "self"
export const PLAN_MODES: readonly PlanMode[] = ["guide", "self"]

/** Null (never chosen) is Guide me, the onboarding default. */
export function normalizePlanMode(value: unknown): PlanMode {
  return value === "self" ? "self" : "guide"
}

/** Where a day's cardio sits relative to its lift; "separate" is a session of its own. */
export type CardioPlacement = "before" | "after" | "separate"
export const CARDIO_PLACEMENTS: readonly CardioPlacement[] = ["before", "after", "separate"]

export function normalizeCardioPlacement(value: unknown): CardioPlacement | null {
  return CARDIO_PLACEMENTS.includes(value as CardioPlacement) ? (value as CardioPlacement) : null
}

/** "30 min cardio after the lift", for the wizard's review and the bell. */
export function cardioPlanText(minutes: number, placement: CardioPlacement | null | undefined): string {
  const base = `${minutes} min cardio`
  if (placement === "before") return `${base} before the lift`
  if (placement === "after") return `${base} after the lift`
  return base
}

/** One workout on a planned day: a saved routine, or a split focus ("Upper"), by name. */
export type PlanSlotWorkout = {
  name: string
  /** The routine whose exercises the plan copies, when there is one. */
  templateId: string | null
  /** The training-split focus it came from ("upper"), when it did. */
  focusId: string | null
}

export type PlanSlotCardio = { minutes: number; placement: CardioPlacement | null }

/** One day of a planned week. An empty slot is a rest day. */
export type WeekPlanSlot = { workouts: PlanSlotWorkout[]; cardio: PlanSlotCardio | null }

export const REST_SLOT: WeekPlanSlot = { workouts: [], cardio: null }
/** Most workouts one day may hold. */
export const MAX_WORKOUTS_PER_DAY = 2
export const MAX_PLAN_NAME = 120

function cleanWorkout(raw: unknown): PlanSlotWorkout | null {
  if (!raw || typeof raw !== "object") return null
  const row = raw as Record<string, unknown>
  const name = typeof row.name === "string" ? row.name.trim().slice(0, MAX_PLAN_NAME) : ""
  if (!name) return null
  const id = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null)
  return { name, templateId: id(row.templateId), focusId: id(row.focusId) }
}

function cleanCardio(raw: unknown): PlanSlotCardio | null {
  if (!raw || typeof raw !== "object") return null
  const row = raw as Record<string, unknown>
  const minutes = Math.round(Number(row.minutes))
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) return null
  return { minutes, placement: normalizeCardioPlacement(row.placement) }
}

/** A day as sent by a client or stored in a template, cleaned; anything unreadable is rest. */
export function normalizeSlot(raw: unknown): WeekPlanSlot {
  if (!raw || typeof raw !== "object") return REST_SLOT
  const row = raw as Record<string, unknown>
  const workouts = (Array.isArray(row.workouts) ? row.workouts : [])
    .map(cleanWorkout)
    .filter((workout): workout is PlanSlotWorkout => workout != null)
    .slice(0, MAX_WORKOUTS_PER_DAY)
  const cardio = cleanCardio(row.cardio)
  // Cardio around a lift needs a lift that day.
  const placed =
    cardio && workouts.length === 0 && cardio.placement !== "separate" ? { ...cardio, placement: null } : cardio
  return { workouts, cardio: placed }
}

/** A stored template's days, always `length` of them. */
export function parseSlots(json: string | null | undefined, length: number): WeekPlanSlot[] {
  let raw: unknown = []
  try {
    raw = JSON.parse(json ?? "[]")
  } catch {
    raw = []
  }
  const list = Array.isArray(raw) ? raw : []
  return Array.from({ length }, (_, index) => normalizeSlot(list[index]))
}

export function isRestSlot(slot: WeekPlanSlot): boolean {
  return slot.workouts.length === 0 && slot.cardio == null
}

/** The bell key a confirmed or dismissed week is stored under. */
export function planWeekKey(periodStart: string): string {
  return `plan-week:${periodStart}`
}

/** The bell key the next period's "still unplanned" prompt is dismissed under. */
export function planNextKey(periodStart: string): string {
  return `plan-next:${periodStart}`
}

/**
 * From which day the bell asks about the next period: the calendar week's Sunday (its last
 * day), or a rotation's second night shift (its last night shift when it has only one, its
 * second-to-last day when it has none).
 */
export function planNextPromptFrom(period: Pick<TrackingPeriod, "mode" | "dates" | "labels">): string {
  const last = period.dates[period.dates.length - 1]!
  if (period.mode !== "rotation") return last
  const nights = period.dates.filter((_, index) => period.labels[index]?.startsWith("N"))
  return nights[1] ?? nights[0] ?? period.dates[Math.max(0, period.dates.length - 2)]!
}

/** Workouts the goal still needs beyond what's done and what's planned. */
export function unplannedWorkouts({
  goal,
  done,
  planned,
}: {
  goal: number
  done: number
  planned: number
}): number {
  return Math.max(0, goal - done - planned)
}

/** "this week" or "this rotation". */
export function periodWord(period: Pick<TrackingPeriod, "mode">): string {
  return period.mode === "rotation" ? "this rotation" : "this week"
}

/**
 * Days to start the wizard with when nothing is planned yet: the goal's remaining sessions on
 * the days still open. A calendar week prefers onboarding's spread (Mon/Wed/Fri for three); a
 * rotation prefers its off days. What's left is spread out so rest falls between sessions.
 */
export function suggestTrainingDays({
  period,
  today,
  goal,
  done,
}: {
  period: Pick<TrackingPeriod, "mode" | "dates" | "labels">
  today: string
  goal: number
  done: number
}): string[] {
  const open = period.dates.filter((date) => date >= today)
  const need = Math.min(open.length, Math.max(0, goal - done))
  if (need === 0) return []
  const preferred =
    period.mode === "calendar"
      ? trainingWeekdays(clampTrainingDays(goal)).map((index) => period.dates[index])
      : period.dates.filter((_, index) => period.labels[index]?.startsWith("O"))
  const picked = preferred.filter((date) => date != null && date >= today).slice(0, need)
  const index = (date: string) => period.dates.indexOf(date)
  while (picked.length < need) {
    // The open day furthest from every day already picked (earliest on a tie).
    let best: string | null = null
    let bestGap = -1
    for (const date of open) {
      if (picked.includes(date)) continue
      const gap = picked.length
        ? Math.min(...picked.map((other) => Math.abs(index(other) - index(date))))
        : Number.MAX_SAFE_INTEGER - index(date)
      if (gap > bestGap) {
        best = date
        bestGap = gap
      }
    }
    if (!best) break
    picked.push(best)
  }
  return picked.sort()
}

/**
 * The split's focuses for `count` sessions in order, carrying on after the last focus trained
 * (Upper → Lower → Upper…).
 */
export function splitRotation(
  count: number,
  focuses: readonly TrainingSplitFocus[],
  lastFocusId: string | null,
): TrainingSplitFocus[] {
  if (focuses.length === 0) return []
  const last = focuses.findIndex((focus) => focus.id === lastFocusId)
  return Array.from({ length: count }, (_, index) => focuses[(last + 1 + index) % focuses.length]!)
}

/** The focus a session name matches ("Upper", "Upper workout"), or null. */
export function focusForName(
  name: string,
  focuses: readonly TrainingSplitFocus[],
): TrainingSplitFocus | null {
  return (
    focuses.find(
      (focus) => sameWorkoutName(name, focus.label) || sameWorkoutName(name, `${focus.label} workout`),
    ) ?? null
  )
}

/** A split focus as a planned workout, through the routine of the same name when there's exactly one. */
export function focusWorkout(
  focus: TrainingSplitFocus,
  routines: readonly { id: string; name: string }[],
): PlanSlotWorkout {
  const named = routines.filter((routine) => sameWorkoutName(routine.name, focus.label))
  return { name: focus.label, templateId: named.length === 1 ? named[0]!.id : null, focusId: focus.id }
}

export type PlanRow = { id: string; date: string }
export type PlannedWorkoutRow = PlanRow & { name: string }
export type PlannedCardioPlanRow = PlanRow & { minutes: number; placement: CardioPlacement | null }

/**
 * Plans that didn't happen: from the period's start up to yesterday, on a day with nothing of
 * their kind logged. A day with any workout logged counts its workout plans as done (whatever
 * was trained), and any cardio logged counts its cardio plan, so a member who trained
 * differently from the plan is never asked about it.
 */
export function findMissed({
  today,
  periodStart,
  workouts,
  cardio,
  trainedDays,
  cardioDays,
}: {
  today: string
  periodStart: string
  workouts: readonly PlannedWorkoutRow[]
  cardio: readonly PlannedCardioPlanRow[]
  trainedDays: ReadonlySet<string>
  cardioDays: ReadonlySet<string>
}): { workouts: PlannedWorkoutRow[]; cardio: PlannedCardioPlanRow[] } {
  const past = (row: PlanRow) => row.date >= periodStart && row.date < today
  return {
    workouts: workouts.filter((row) => past(row) && !trainedDays.has(row.date)),
    cardio: cardio.filter((row) => past(row) && !cardioDays.has(row.date)),
  }
}

/**
 * Days a missed plan can move to: today through the period's end, skipping days that already
 * hold a plan of the same kind.
 */
export function moveTargets({
  today,
  dates,
  taken,
}: {
  today: string
  dates: readonly string[]
  taken: ReadonlySet<string>
}): string[] {
  return dates.filter((date) => date >= today && !taken.has(date))
}

/**
 * What a repeating week adds to a new period: for each day from `today` on, the template's
 * workouts when the day has no workout planned or logged, and its cardio when the day has no
 * cardio planned. Days already in the past are left alone (they'd only show up as missed).
 */
export function templateFill({
  slots,
  dates,
  today,
  plannedWorkoutDays,
  trainedDays,
  plannedCardioDays,
}: {
  slots: readonly WeekPlanSlot[]
  dates: readonly string[]
  today: string
  plannedWorkoutDays: ReadonlySet<string>
  trainedDays: ReadonlySet<string>
  plannedCardioDays: ReadonlySet<string>
}): { date: string; workouts: PlanSlotWorkout[]; cardio: PlanSlotCardio | null }[] {
  const out: { date: string; workouts: PlanSlotWorkout[]; cardio: PlanSlotCardio | null }[] = []
  dates.forEach((date, index) => {
    const slot = slots[index]
    if (!slot || date < today) return
    const workouts = plannedWorkoutDays.has(date) || trainedDays.has(date) ? [] : slot.workouts
    const cardio = slot.cardio && !plannedCardioDays.has(date) ? slot.cardio : null
    if (workouts.length > 0 || cardio) out.push({ date, workouts, cardio })
  })
  return out
}

/**
 * What saving a day changes about its planned workouts: a plan already there under a name the
 * day still wants is kept as it is (with any exercises edited into it), the rest go, and what's
 * still wanted is added (names compared as sameWorkoutName does).
 */
export function reconcileDay(
  existing: readonly { id: string; name: string }[],
  wanted: readonly PlanSlotWorkout[],
): { keep: string[]; remove: string[]; create: PlanSlotWorkout[] } {
  const left = [...existing]
  const keep: string[] = []
  const create: PlanSlotWorkout[] = []
  for (const workout of wanted) {
    const at = left.findIndex((row) => sameWorkoutName(row.name, workout.name))
    if (at === -1) create.push(workout)
    else keep.push(left.splice(at, 1)[0]!.id)
  }
  return { keep, remove: left.map((row) => row.id), create }
}

/** Short weekday or rotation label for a day of the period ("Tue", "D1"). */
export function periodDayLabel(period: Pick<TrackingPeriod, "mode" | "dates" | "labels">, date: string): string {
  const index = period.dates.indexOf(date)
  if (period.mode === "rotation") return period.labels[index] ?? date
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]!
}

/* ── What the API sends ─────────────────────────────────────────────────── */

export type WeekPlanPeriod = {
  startDate: string
  endDate: string
  mode: "calendar" | "rotation"
  length: number
  goal: number
  /** The period containing today, or the one after it. */
  which: "current" | "next"
}

/** One day of the period, as the wizard shows it. */
export type WeekPlanDay = {
  date: string
  /** "Mon", or the rotation's "D1" / "N2" / "O3". */
  label: string
  past: boolean
  today: boolean
  /** What was logged: completed workout names and cardio minutes. */
  done: { workouts: string[]; cardioMinutes: number }
  /** What's planned now. */
  plan: {
    workouts: { id: string; name: string }[]
    cardio: { id: string; minutes: number; placement: CardioPlacement | null } | null
  }
}

/** `GET /api/week-plan`: everything the planning wizard needs, in one request. */
export type WeekPlanResponse = {
  today: string
  period: WeekPlanPeriod
  days: WeekPlanDay[]
  /** Workouts completed this period so far. */
  done: number
  /** The repeating week, when there is one of this period's shape. */
  repeat: { slots: WeekPlanSlot[] } | null
  /** Training days to start with when nothing is planned. */
  suggestedDays: string[]
  routines: { id: string; name: string }[]
  /** The profile's training split and the focus it last trained. */
  split: string
  lastFocusId: string | null
  planMode: PlanMode
}

/**
 * `PUT /api/week-plan`. `days` replaces the plans of every day from today to the period's end
 * (a day left out is rest). `repeat`: slots for every day of the period saves the repeating
 * week, null stops it, absent leaves it as it is.
 */
export type WeekPlanSave = {
  periodStart: string
  days: { date: string; slot: WeekPlanSlot }[]
  repeat?: { slots: WeekPlanSlot[] } | null
}

/** One thing waiting in the bell (community invites come from `/api/communities`). */
export type InboxItem =
  | {
      kind: "plan-week"
      key: string
      periodStart: string
      /** "this week" or "this rotation". */
      period: string
      goal: number
      done: number
      planned: number
      unplanned: number
    }
  | {
      /** Near the period's end: the next one isn't planned yet. */
      kind: "plan-next"
      key: string
      periodStart: string
      /** "next week" or "next rotation". */
      period: string
      goal: number
      planned: number
      unplanned: number
    }
  | {
      kind: "missed-workout"
      key: string
      id: string
      date: string
      label: string
      name: string
      /** Days it can move to. */
      moveTo: { date: string; label: string }[]
      /** Planned sessions it can trade days with. */
      swapWith: { id: string; date: string; label: string; name: string }[]
    }
  | {
      kind: "missed-cardio"
      key: string
      id: string
      date: string
      label: string
      minutes: number
      placement: CardioPlacement | null
      moveTo: { date: string; label: string }[]
      swapWith: { id: string; date: string; label: string; minutes: number }[]
    }

/** `GET /api/inbox`. */
export type InboxResponse = {
  today: string
  planMode: PlanMode
  items: InboxItem[]
}

/** `POST /api/week-plan/missed`. */
export type MissedAction =
  | { kind: "workout" | "cardio"; id: string; action: "move"; to: string }
  | { kind: "workout" | "cardio"; id: string; action: "swap"; withId: string }
  | { kind: "workout" | "cardio"; id: string; action: "drop" }

/**
 * `GET /api/week-plan/day?date=`: one day, as the hub's calendar plans it in place (any day from
 * today on, however far ahead), with what it can be and whether the week repeats.
 */
export type DayPlanResponse = {
  today: string
  date: string
  /** "Tue", or the rotation's "D1". */
  label: string
  /** Today or later: the only days that can be planned. */
  editable: boolean
  slot: WeekPlanSlot
  routines: { id: string; name: string }[]
  split: string
  period: { startDate: string; endDate: string; mode: "calendar" | "rotation"; goal: number; planned: number; done: number }
  /** A repeating week of this period's shape is on. */
  repeat: boolean
}

/** `PUT /api/week-plan/day`: the day's plans (`slot`), or the repeat switch (`repeat`), or both. */
export type DayPlanSave = { date: string; slot?: WeekPlanSlot; repeat?: boolean }
