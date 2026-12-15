import { addDays, subDays } from "date-fns"
import { formatDate, parseLocalDate } from "@/lib/utils"

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * When `vacationResumeDate` is set (yyyy-MM-dd), calorie and weight logging are blocked on
 * calendar days strictly before that date. On the resume date and after, logging is allowed.
 */
export function isVacationBlockingCalendarDay(
  vacationResumeDate: string | null | undefined,
  calendarDayYyyyMmDd: string
): boolean {
  if (!vacationResumeDate || !DATE_RE.test(vacationResumeDate) || !DATE_RE.test(calendarDayYyyyMmDd)) {
    return false
  }
  return calendarDayYyyyMmDd < vacationResumeDate
}

/**
 * Same 7 slots as `/api/dashboard` `last7`: index 0 = `refDay - 6`, … index 6 = `refDay`.
 * `true` = that calendar day is in vacation (calorie UI hidden for that segment).
 */
export function vacationCalorieDayMask(
  vacationResumeDate: string | null | undefined,
  refDayYyyyMmDd: string
): boolean[] {
  if (!DATE_RE.test(refDayYyyyMmDd)) return Array.from({ length: 7 }, () => false)
  const ref = parseLocalDate(refDayYyyyMmDd)
  return Array.from({ length: 7 }, (_, i) => {
    const d = subDays(ref, 6 - i)
    const key = formatDate(d)
    return isVacationBlockingCalendarDay(vacationResumeDate, key)
  })
}

export function normalizeDayKey(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== "string") return null
  const s = raw.trim().slice(0, 10)
  return DATE_RE.test(s) ? s : null
}

/**
 * One stretch of vacation: tracking days from `from` (inclusive) up to `until` (exclusive,
 * the first day back), both yyyy-MM-dd. Those days get no grade or XP, never break a
 * streak, and show as vacation (pink, palm tree) on calendars and crew cards. Logged data
 * on them is still kept and shown.
 */
export interface VacationSpan {
  from: string
  until: string
}

/** The stretch `day` falls in, if any. */
export function vacationSpanOn(
  spans: readonly VacationSpan[] | null | undefined,
  day: string,
): VacationSpan | null {
  if (!spans?.length || !DATE_RE.test(day)) return null
  return spans.find((span) => span.from <= day && day < span.until) ?? null
}

/** True when `day` is a vacation day. */
export function isOnVacation(spans: readonly VacationSpan[] | null | undefined, day: string): boolean {
  return vacationSpanOn(spans, day) != null
}

/** How many days from `from` through `through` (inclusive) are vacation days. */
export function vacationDayCount(
  spans: readonly VacationSpan[] | null | undefined,
  from: string,
  through: string,
): number {
  if (!spans?.length || from > through) return 0
  let total = 0
  for (const span of spans) {
    const start = span.from > from ? span.from : from
    const lastDay = formatDate(subDays(parseLocalDate(span.until), 1))
    const end = lastDay < through ? lastDay : through
    if (start > end) continue
    total += Math.round((parseLocalDate(end).getTime() - parseLocalDate(start).getTime()) / 86_400_000) + 1
  }
  return total
}

/** Only the stretches that touch `from`…`through` (inclusive): what a month's payload needs. */
export function vacationSpansWithin(
  spans: readonly VacationSpan[] | null | undefined,
  from: string,
  through: string,
): VacationSpan[] {
  return (spans ?? []).filter((span) => span.from <= through && span.until > from)
}

/**
 * What setting a vacation window, changing it, or turning vacation off does to the stored
 * stretches. `open` is the stretch not yet over on `today` (running, or planned for later);
 * `window` is the new trip (`from` = first day away, `until` = first day back), or null to
 * turn vacation off.
 * - A trip can start today or later, never in the past.
 * - A trip already under way keeps its start: the days already spent away stay as they were.
 * - Off: a trip under way ends today (today is a normal day again); one that hasn't
 *   started yet, or started today, is removed as if it never was.
 */
export type VacationChange =
  | { kind: "none" }
  | { kind: "invalid"; error: string }
  | { kind: "create"; span: VacationSpan }
  | { kind: "update"; id: string; span: VacationSpan }
  | { kind: "delete"; id: string }

export function planVacationChange(
  open: (VacationSpan & { id: string }) | null,
  today: string,
  window: VacationSpan | null,
): VacationChange {
  if (window == null) {
    if (!open) return { kind: "none" }
    if (open.from >= today) return { kind: "delete", id: open.id }
    return { kind: "update", id: open.id, span: { from: open.from, until: today } }
  }
  if (!DATE_RE.test(window.from) || !DATE_RE.test(window.until)) {
    return { kind: "invalid", error: "Pick the first and last day of your trip." }
  }
  const underway = open != null && open.from < today
  const from = underway ? open.from : window.from
  if (!underway && from < today) return { kind: "invalid", error: "A trip can't start in the past." }
  if (window.until <= today || window.until <= from) {
    return { kind: "invalid", error: "Your last day away can't be before your first." }
  }
  const span = { from, until: window.until }
  return open ? { kind: "update", id: open.id, span } : { kind: "create", span }
}

/** yyyy-MM-dd the day after `day` (a trip's last day away → its first day back). */
export function dayAfter(day: string): string {
  return formatDate(addDays(parseLocalDate(day), 1))
}

/** yyyy-MM-dd the day before `day` (first day back → last day away). */
export function dayBefore(day: string): string {
  return formatDate(subDays(parseLocalDate(day), 1))
}
