/**
 * The hub's fasting tracker (asked 2026-12-15): a ratio plan, fast hours to eat
 * hours with 24 in all (16:8 and the like), and the fasts themselves.
 *
 * The schedule runs by itself. A fast closes at its goal and the eating window
 * opens; when the window closes the next fast starts. A tap overrides it at any
 * point: end a fast early, start one early (done eating), keep fasting past the
 * goal (the fast then runs until it is ended by hand), move a start or an end,
 * or stop the schedule altogether.
 *
 * Every instant is epoch ms, so the schedule needs no time zone. The server
 * writes what the schedule did (src/lib/fasting-server.ts) and the app runs the
 * same steps between loads, so its countdown turns over on time
 * (mobile/src/features/hub/areas/fasting). Only the day and clock helpers at the
 * end read the local time, and only the app uses them.
 *
 * The web's older timer (src/lib/fasting.ts, FastingProfile) is separate and
 * untouched.
 */

export const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS

export const MIN_FAST_HOURS = 10
export const MAX_FAST_HOURS = 23
export const DEFAULT_FAST_HOURS = 16

/**
 * A schedule nobody has followed for this long has lapsed: it stops, rather
 * than filling the time with fasts nobody kept.
 */
export const CATCH_UP_LIMIT_MS = 7 * DAY_MS
/** How far back a fast can be started or moved. */
export const MAX_BACKDATE_MS = 2 * DAY_MS
/** The shortest a fast can be. */
export const MIN_FAST_MS = 60_000
/** A fast this close to its goal counts as reaching it (a minute's slack for taps and clocks). */
const GOAL_SLACK_MS = 60_000

/** The ratios offered as one tap. Any whole hour from MIN_FAST_HOURS to MAX_FAST_HOURS works too. */
export const FASTING_RATIOS = [
  { fastHours: 12, name: "Gentle" },
  { fastHours: 14, name: "Steady" },
  { fastHours: 16, name: "Classic" },
  { fastHours: 18, name: "Lean" },
  { fastHours: 20, name: "Warrior" },
  { fastHours: 23, name: "One meal" },
] as const

export interface FastingPlanState {
  /** Hours of each 24 spent fasting; the rest is the eating window. */
  fastHours: number
  /** The schedule starts each next fast by itself. Off: nothing starts until a fast is started by hand. */
  running: boolean
}

export interface FastRecord {
  id: string
  startedAt: number
  /** Null while the fast is under way. */
  endedAt: number | null
  /** The plan's fast hours when it began (or since the plan changed under it). */
  goalHours: number
  /** Kept going past its goal: it runs until it is ended by hand. */
  extended: boolean
}

export const DEFAULT_FASTING_PLAN: FastingPlanState = { fastHours: DEFAULT_FAST_HOURS, running: false }

export function clampFastHours(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_FAST_HOURS
  return Math.min(MAX_FAST_HOURS, Math.max(MIN_FAST_HOURS, Math.round(n)))
}

export const eatHoursFor = (fastHours: number) => 24 - fastHours

/** "16:8" */
export const ratioLabel = (fastHours: number) => `${fastHours}:${eatHoursFor(fastHours)}`

export const goalAtOf = (fast: Pick<FastRecord, "startedAt" | "goalHours">) => fast.startedAt + fast.goalHours * HOUR_MS

export const fastDurationMs = (fast: Pick<FastRecord, "startedAt" | "endedAt">, now: number) =>
  Math.max(0, (fast.endedAt ?? now) - fast.startedAt)

/** It lasted (or has lasted so far) its goal's length. */
export const reachedGoal = (fast: FastRecord, now: number) =>
  fastDurationMs(fast, now) >= fast.goalHours * HOUR_MS - GOAL_SLACK_MS

/** The latest fast by start, or null. */
export function latestFast<T extends Pick<FastRecord, "startedAt">>(fasts: readonly T[]): T | null {
  let latest: T | null = null
  for (const fast of fasts) if (!latest || fast.startedAt > latest.startedAt) latest = fast
  return latest
}

/* ── The schedule ──────────────────────────────────────────────────────── */

export interface ScheduleAdvance {
  /** When the schedule closed the latest fast (at its goal), or null. */
  closeLatestAt: number | null
  /** Fasts the schedule started since, oldest first; the last may still be under way. */
  created: Array<{ startedAt: number; endedAt: number | null; goalHours: number }>
  /** The schedule had lapsed (nobody followed it for a week): it stops. */
  lapsed: boolean
}

const NOTHING: ScheduleAdvance = { closeLatestAt: null, created: [], lapsed: false }

/**
 * What the schedule does by itself between the latest fast and `now`: closes a
 * fast at its goal (unless it was kept going), and starts the next fast as each
 * eating window closes (while the schedule runs). At most a week's worth: past
 * that the schedule has lapsed and stops where it was.
 */
export function advanceSchedule(plan: FastingPlanState, latest: FastRecord | null, now: number): ScheduleAdvance {
  if (!latest) return NOTHING
  const eatMs = eatHoursFor(clampFastHours(plan.fastHours)) * HOUR_MS
  let closeLatestAt: number | null = null
  const created: ScheduleAdvance["created"] = []
  let current = { startedAt: latest.startedAt, endedAt: latest.endedAt, goalHours: latest.goalHours, extended: latest.extended }

  // Each turn either closes the current fast or starts the next: two per day, a week at most.
  for (let step = 0; step < 32; step++) {
    if (current.endedAt == null) {
      const goal = goalAtOf(current)
      if (current.extended || now < goal) break
      current.endedAt = goal
      if (created.length) created[created.length - 1].endedAt = goal
      else closeLatestAt = goal
      continue
    }
    if (!plan.running) break
    const next = current.endedAt + eatMs
    if (now < next) break
    if (now - next > CATCH_UP_LIMIT_MS) return { closeLatestAt, created, lapsed: true }
    current = { startedAt: next, endedAt: null, goalHours: clampFastHours(plan.fastHours), extended: false }
    created.push({ startedAt: current.startedAt, endedAt: null, goalHours: current.goalHours })
  }
  return { closeLatestAt, created, lapsed: false }
}

/**
 * The fasts as they stand at `now`, with what the schedule has done since they
 * were loaded: the latest closed at its goal, new fasts added (their ids are
 * `auto-<start>` until the server has them). For the app, between loads.
 */
export function withSchedule(
  plan: FastingPlanState,
  fasts: readonly FastRecord[],
  now: number,
): { fasts: FastRecord[]; plan: FastingPlanState; advanced: boolean } {
  const latest = latestFast(fasts)
  const advance = advanceSchedule(plan, latest, now)
  const advanced = advance.closeLatestAt != null || advance.created.length > 0 || advance.lapsed
  if (!advanced) return { fasts: [...fasts], plan, advanced }
  const next = fasts.map((fast) =>
    latest && fast.id === latest.id && advance.closeLatestAt != null ? { ...fast, endedAt: advance.closeLatestAt } : fast,
  )
  for (const fast of advance.created) next.push({ id: `auto-${fast.startedAt}`, ...fast, extended: false })
  return { fasts: next, plan: advance.lapsed ? { ...plan, running: false } : plan, advanced }
}

export type FastingView =
  | {
      phase: "idle"
      plan: FastingPlanState
      /** The last fast, if any. */
      last: FastRecord | null
    }
  | {
      phase: "fasting"
      plan: FastingPlanState
      fast: FastRecord
      startedAt: number
      goalAt: number
      elapsedMs: number
      /** Until the goal; below zero once a kept-going fast is past it. */
      remainingMs: number
      /** Of the goal, 0 → 1 (above 1 past it). */
      progress: number
      pastGoal: boolean
    }
  | {
      phase: "eating"
      plan: FastingPlanState
      /** The fast that ended as the window opened. */
      fast: FastRecord
      openedAt: number
      closesAt: number
      remainingMs: number
      /** Of the window, 0 → 1. */
      progress: number
      /** The fast ran to its goal and the schedule opened the window (rather than a tap ending it). */
      atGoal: boolean
    }

/** Where the plan and the fasts stand at `now`, with the schedule run up to it. */
export function fastingView(plan: FastingPlanState, fasts: readonly FastRecord[], now: number): FastingView {
  const state = withSchedule(plan, fasts, now)
  const latest = latestFast(state.fasts)
  const current = state.plan
  if (!latest) return { phase: "idle", plan: current, last: null }

  if (latest.endedAt == null) {
    const goalAt = goalAtOf(latest)
    const elapsedMs = Math.max(0, now - latest.startedAt)
    const goalMs = Math.max(1, latest.goalHours * HOUR_MS)
    return {
      phase: "fasting",
      plan: current,
      fast: latest,
      startedAt: latest.startedAt,
      goalAt,
      elapsedMs,
      remainingMs: goalAt - now,
      progress: elapsedMs / goalMs,
      pastGoal: now >= goalAt,
    }
  }

  const windowMs = eatHoursFor(clampFastHours(current.fastHours)) * HOUR_MS
  const closesAt = latest.endedAt + windowMs
  if (current.running && now < closesAt) {
    return {
      phase: "eating",
      plan: current,
      fast: latest,
      openedAt: latest.endedAt,
      closesAt,
      remainingMs: closesAt - now,
      progress: Math.min(1, Math.max(0, (now - latest.endedAt) / Math.max(1, windowMs))),
      atGoal: latest.endedAt === goalAtOf(latest) || reachedGoal(latest, latest.endedAt),
    }
  }
  return { phase: "idle", plan: current, last: latest }
}

/** When the view turns over by itself next (the goal, or the window's close), or null if it never will. */
export function nextTurnAt(view: FastingView): number | null {
  if (view.phase === "fasting") return view.fast.extended || view.pastGoal ? null : view.goalAt
  if (view.phase === "eating") return view.closesAt
  return null
}

/* ── Checks for a start or an end a person sets ────────────────────────── */

/**
 * Why a fast's times can't stand, or null if they can: it must start before it
 * ends, end by now, sit after the fast before it and before the one after it,
 * and start no more than two days back.
 */
export function fastTimesProblem({
  startedAt,
  endedAt,
  previousEnd,
  nextStart,
  now,
}: {
  startedAt: number
  endedAt: number | null
  /** When the fast before this one ended, if any. */
  previousEnd: number | null
  /** When the fast after this one started, if any. */
  nextStart: number | null
  now: number
}): string | null {
  if (!Number.isFinite(startedAt)) return "Pick when the fast started."
  if (startedAt > now + GOAL_SLACK_MS) return "A fast can't start in the future."
  if (now - startedAt > MAX_BACKDATE_MS && endedAt == null) return "A fast can start at most two days back."
  if (endedAt != null) {
    if (!Number.isFinite(endedAt)) return "Pick when the fast ended."
    if (endedAt > now + GOAL_SLACK_MS) return "A fast can't end in the future."
    if (endedAt - startedAt < MIN_FAST_MS) return "A fast has to end after it starts."
  }
  if (previousEnd != null && startedAt < previousEnd) return "That's before your last fast ended."
  if (nextStart != null && (endedAt ?? now) > nextStart) return "That runs into the fast after it."
  return null
}

/* ── Days and clock times (local time: the app) ───────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0")

/** The local calendar day of an instant, yyyy-MM-dd. */
export function localDayKey(ms: number): string {
  const date = new Date(ms)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Minutes past local midnight. */
export function minutesOfDay(ms: number): number {
  const date = new Date(ms)
  return date.getHours() * 60 + date.getMinutes()
}

function atMinutes(dayOf: number, minutes: number, dayOffset: number): number {
  const date = new Date(dayOf)
  date.setDate(date.getDate() + dayOffset)
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return date.getTime()
}

/** The moment at `minutes` past local midnight nearest to `around`: the day before, of or after. */
export function nearestClockTime(around: number, minutes: number): number {
  let best = atMinutes(around, minutes, 0)
  for (const offset of [-1, 1]) {
    const candidate = atMinutes(around, minutes, offset)
    if (Math.abs(candidate - around) < Math.abs(best - around)) best = candidate
  }
  return best
}

/** The latest moment at `minutes` past local midnight that is not after `now`: today, or else yesterday. */
export function latestClockTime(now: number, minutes: number): number {
  const today = atMinutes(now, minutes, 0)
  return today <= now ? today : atMinutes(now, minutes, -1)
}

/* ── The record ────────────────────────────────────────────────────────── */

export interface FastingDay {
  /** yyyy-MM-dd, local. */
  date: string
  /** The longest fast that ended that day (today: the one under way, so far), in hours. */
  hours: number
  /** That fast reached its goal. */
  atGoal: boolean
}

/**
 * Each day's fast, for the week chart: the longest fast that ended that day,
 * and on today the one under way as it stands.
 */
export function fastingDays(fasts: readonly FastRecord[], days: readonly string[], now: number): FastingDay[] {
  const today = localDayKey(now)
  const best = new Map<string, { ms: number; atGoal: boolean }>()
  for (const fast of fasts) {
    const key = fast.endedAt == null ? today : localDayKey(fast.endedAt)
    const ms = fastDurationMs(fast, now)
    const seen = best.get(key)
    if (!seen || ms > seen.ms) best.set(key, { ms, atGoal: reachedGoal(fast, now) })
  }
  return days.map((date) => {
    const day = best.get(date)
    return { date, hours: day ? day.ms / HOUR_MS : 0, atGoal: day?.atGoal ?? false }
  })
}

/** The local days ending with `now`'s, oldest first. */
export function lastDays(now: number, count: number): string[] {
  const keys: string[] = []
  for (let back = count - 1; back >= 0; back--) keys.push(localDayKey(atMinutes(now, 12 * 60, -back)))
  return keys
}

/**
 * Days in a row with a fast that reached its goal, counting back from today
 * (or from yesterday, while today's fast is still under way or not yet done).
 */
export function fastingStreak(fasts: readonly FastRecord[], now: number): number {
  const done = new Set<string>()
  for (const fast of fasts) if (fast.endedAt != null && reachedGoal(fast, now)) done.add(localDayKey(fast.endedAt))
  let streak = 0
  let back = done.has(localDayKey(now)) ? 0 : 1
  while (done.has(localDayKey(atMinutes(now, 12 * 60, -back)))) {
    streak++
    back++
  }
  return streak
}

export interface FastingSummary {
  /** Finished fasts in the last 7 days. */
  finished7: number
  /** Of those, the ones that reached their goal. */
  atGoal7: number
  /** Their average length, in hours (0 with none). */
  averageHours7: number
  /** The longest finished fast on record, in hours (0 with none). */
  longestHours: number
}

export function fastingSummary(fasts: readonly FastRecord[], now: number): FastingSummary {
  const finished = fasts.filter((fast) => fast.endedAt != null)
  const recent = finished.filter((fast) => now - (fast.endedAt as number) < 7 * DAY_MS)
  const hours = (fast: FastRecord) => fastDurationMs(fast, now) / HOUR_MS
  return {
    finished7: recent.length,
    atGoal7: recent.filter((fast) => reachedGoal(fast, now)).length,
    averageHours7: recent.length ? recent.reduce((sum, fast) => sum + hours(fast), 0) / recent.length : 0,
    longestHours: finished.reduce((most, fast) => Math.max(most, hours(fast)), 0),
  }
}

/* ── Words ─────────────────────────────────────────────────────────────── */

/** "16h 05m", "45m" */
export function formatSpan(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h > 0 ? `${h}h ${pad(m)}m` : `${m}m`
}

/** "3:46:59" (or "46:59" under an hour) */
export function formatCountdown(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}
