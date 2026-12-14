import { addDaysToYmd, localCalendarDayKey } from "@/lib/steps-day"

/**
 * The calendar days a Garmin sync asks for, as YYYY-MM-DD keys (inclusive).
 *
 * Garmin dates its records by the watch's own calendar day, which can be ahead
 * of the profile's zone (a profile with no zone falls back to the server's,
 * UTC on Railway), so ending the window at the profile's today dropped a
 * member's today until UTC midnight east of UTC. The end is the later of the
 * profile's today and UTC tomorrow: no zone is more than 14 h ahead of UTC, so
 * that covers today everywhere. The start stays six days before the profile's
 * today (the last seven days).
 */
export function garminSyncWindow(
  now: Date,
  timeZone: string | null | undefined,
): { start: string; end: string } {
  const local = localCalendarDayKey(now, timeZone)
  const utcTomorrow = addDaysToYmd(now.toISOString().slice(0, 10), 1)
  return {
    start: addDaysToYmd(local, -6),
    end: local > utcTomorrow ? local : utcTomorrow,
  }
}
