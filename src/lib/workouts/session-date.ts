import { parseYyyyMmDdToStoredDate } from "@/lib/dateStorage"
import { stepsDayKey } from "@/lib/steps-day"

/**
 * The day a live workout belongs to: the 5am→5am tracking day, in the user's
 * timezone, of the moment it started. A session started at 3pm is filed on that
 * day no matter which day the hub/planner was browsing, and one finished after
 * midnight (but before 5am) stays on the previous tracking day.
 */
export function liveSessionDayKey(startedAt: Date, timeZone?: string | null): string {
  return stepsDayKey(startedAt, timeZone)
}

/** {@link liveSessionDayKey} in the UTC-noon storage form used by `WorkoutSession.date`. */
export function liveSessionStoredDate(startedAt: Date, timeZone?: string | null): Date {
  return parseYyyyMmDdToStoredDate(liveSessionDayKey(startedAt, timeZone))
}

function validInstant(value: unknown): Date | null {
  if (value == null || value === "") return null
  const d = value instanceof Date ? value : new Date(String(value))
  return Number.isFinite(d.getTime()) ? d : null
}

/**
 * Date to store when a PUT changes a session's status, or null to leave it alone.
 * Going live (planned → active) and finishing (→ completed from a live session)
 * both pin the date to the tracking day the session started, so a plan scheduled
 * for another day is re-filed on the day it was actually performed.
 */
export function liveSessionDateForStatusChange({
  previousStatus,
  nextStatus,
  startedAt,
  existingStartedAt,
  now,
  timeZone,
}: {
  previousStatus: string
  nextStatus: string | null | undefined
  /** `startedAt` from the request body, if any. */
  startedAt?: unknown
  existingStartedAt: Date
  now: Date
  timeZone?: string | null
}): Date | null {
  const prev = previousStatus.trim().toLowerCase()
  const next = String(nextStatus ?? "").trim().toLowerCase()
  if (!next || next === prev) return null
  if (next === "active") {
    return liveSessionStoredDate(validInstant(startedAt) ?? now, timeZone)
  }
  if (next === "completed" && prev === "active") {
    return liveSessionStoredDate(validInstant(startedAt) ?? existingStartedAt, timeZone)
  }
  return null
}
