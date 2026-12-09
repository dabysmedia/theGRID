/**
 * Rules for the app-wide "viewed date" (DateContext.activeDate) — the day the
 * header scrubber is showing. All keys are `YYYY-MM-DD` tracking-day strings,
 * which compare correctly as plain strings.
 *
 * Some screens (the workouts screen: the hub's workouts panel and the
 * `/workouts` live route) are "no-future" scopes: while one is showing, the
 * viewed date may go back for review/backfill but never past today, and leaving
 * the scope returns the view to today. Other screens (calories budgeting, the
 * Community calendar, the planner's own day selection) keep future dates.
 */

const YMD = /^\d{4}-\d{2}-\d{2}$/

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + delta))
  return dt.toISOString().slice(0, 10)
}

/** `date`, pulled back to `today` when a no-future scope is active. */
export function clampViewedDate(date: string, today: string, noFuture: boolean): string {
  if (!YMD.test(date)) return today
  return noFuture && date > today ? today : date
}

/** Step the viewed date by `delta` days, respecting the no-future clamp. */
export function shiftViewedDate(
  date: string,
  delta: number,
  today: string,
  noFuture: boolean,
): string {
  return clampViewedDate(addDaysYmd(date, delta), today, noFuture)
}

/** Whether the forward arrow should be enabled. */
export function canScrubForward(date: string, today: string, noFuture: boolean): boolean {
  return !noFuture || date < today
}

/**
 * Viewed date after the no-future scope turns on or off.
 * Entering clamps a future date to today (a past date is kept so a user who
 * scrubbed back on the overview can open workouts to backfill that day);
 * leaving always returns to today.
 */
export function viewedDateOnScopeChange(
  wasActive: boolean,
  isActive: boolean,
  date: string,
  today: string,
): string {
  if (!wasActive && isActive) return clampViewedDate(date, today, true)
  if (wasActive && !isActive) return today
  return date
}

/**
 * Month selector step (the Community calendar header): the same day-of-month `delta`
 * months away, clamped to that month's last day (Mar 31 → Feb 28). The result never
 * lands after `today`, so switching months can't select a future day (which would open
 * the planning panel); stepping forward is gated by {@link canShiftMonthForward}.
 */
export function shiftViewedMonth(date: string, delta: number, today: string): string {
  if (!YMD.test(date)) return today
  const [y, m, d] = date.split("-").map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + delta + 1, 0)).getUTCDate()
  const target = new Date(Date.UTC(y, m - 1 + delta, Math.min(d, lastDay)))
    .toISOString()
    .slice(0, 10)
  return target > today ? today : target
}

/** Whether the month selector's forward arrow is enabled: never past `today`'s month. */
export function canShiftMonthForward(date: string, today: string): boolean {
  return YMD.test(date) && date.slice(0, 7) < today.slice(0, 7)
}
