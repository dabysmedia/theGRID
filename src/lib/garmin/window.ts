import { addDaysToYmd, localCalendarDayKey } from "@/lib/steps-day"

/**
 * The calendar days a Garmin sync asks for, as YYYY-MM-DD keys (inclusive).
 *
 * Garmin dates its records by the watch's own calendar day. A profile with a
 * saved zone asks for the seven days ending on its today, as it always has.
 *
 * A profile with no zone falls back to the server's (UTC on Railway), so its
 * "today" lagged a member east of UTC until UTC midnight and that day never
 * synced. Without a zone the end is the later of the server's today and UTC
 * tomorrow: no zone is more than 14 h ahead of UTC, so that covers today
 * everywhere. Only zone-less profiles ask for a date that may be in the future;
 * profiles with a zone keep the request Garmin is known to accept.
 */
export function garminSyncWindow(
  now: Date,
  timeZone: string | null | undefined,
): { start: string; end: string } {
  const local = localCalendarDayKey(now, timeZone)
  const start = addDaysToYmd(local, -6)
  if (timeZone) return { start, end: local }
  const utcTomorrow = addDaysToYmd(now.toISOString().slice(0, 10), 1)
  return { start, end: local > utcTomorrow ? local : utcTomorrow }
}
