import { cardioActivityLabel, cardioDisplayHeartRate } from "@/lib/cardio"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"

/**
 * Cardio over time, for the hub's cardio area: the last seven tracking days
 * next to the daily goal, the week before for comparison, and a four-week
 * view of what kind of cardio it was. Pure — the route hands it the rows.
 */

export const CARDIO_SUMMARY_DAYS = 28
const WEEK_DAYS = 7
const RECENT_SESSIONS = 5

export interface CardioSummaryRow {
  id: string
  /** Tracking day, stored UTC-noon. */
  date: Date | string
  startTime: Date | string
  activityType: string
  displayName: string | null
  minutes: number
  calories: number | null
  distanceMeters: number | null
  avgHeartRate: number | null
  activeZoneMinutes: number | null
}

export interface CardioSummaryDay {
  /** yyyy-MM-dd */
  date: string
  minutes: number
  sessions: number
}

export interface CardioSummarySession {
  id: string
  /** yyyy-MM-dd tracking day */
  date: string
  startTime: string
  activityType: string
  label: string
  minutes: number
  distanceMeters: number | null
  calories: number | null
  avgHeartRate: number | null
}

export interface CardioSummary {
  goalMinutes: number
  week: {
    /** Oldest first; the last entry is the requested day. */
    days: CardioSummaryDay[]
    minutes: number
    sessions: number
    activeDays: number
    goalDays: number
    distanceMeters: number
    calories: number
    /** Minutes-weighted across the sessions that reported one. */
    avgHeartRate: number | null
    zoneMinutes: number
  }
  previousWeekMinutes: number
  month: {
    minutes: number
    sessions: number
    activeDays: number
    distanceMeters: number
    calories: number
    longest: CardioSummarySession | null
    /** Largest share first. */
    byActivity: Array<{ activity: string; label: string; minutes: number; sessions: number; share: number }>
  }
  /** Days in a row with cardio, ending on the requested day (or the day before it). */
  streakDays: number
  /** Most recent first. */
  recent: CardioSummarySession[]
}

const round1 = (value: number) => Math.round(value * 10) / 10

/** yyyy-MM-dd moved by whole days. */
export function shiftDayKey(dayKey: string, days: number): string {
  const [year, month, day] = dayKey.split("-").map(Number)
  return utcCalendarDayKeyFromIso(new Date(Date.UTC(year, month - 1, day + days, 12)))
}

function toSession(row: CardioSummaryRow): CardioSummarySession {
  const start = row.startTime instanceof Date ? row.startTime : new Date(row.startTime)
  return {
    id: row.id,
    date: utcCalendarDayKeyFromIso(row.date),
    startTime: Number.isNaN(start.getTime()) ? "" : start.toISOString(),
    activityType: row.activityType,
    label: row.displayName?.trim() || cardioActivityLabel(row.activityType),
    minutes: round1(row.minutes),
    distanceMeters: row.distanceMeters != null && row.distanceMeters > 0 ? Math.round(row.distanceMeters) : null,
    calories: row.calories != null && row.calories > 0 ? Math.round(row.calories) : null,
    avgHeartRate: cardioDisplayHeartRate(row.avgHeartRate),
  }
}

export function buildCardioSummary(
  rows: readonly CardioSummaryRow[],
  { dayKey, goalMinutes }: { dayKey: string; goalMinutes: number },
): CardioSummary {
  const firstDay = shiftDayKey(dayKey, -(CARDIO_SUMMARY_DAYS - 1))
  const sessions = rows
    .filter((row) => Number.isFinite(row.minutes) && row.minutes > 0)
    .map(toSession)
    .filter((session) => session.date >= firstDay && session.date <= dayKey)
    .sort((a, b) => (a.startTime < b.startTime ? 1 : a.startTime > b.startTime ? -1 : 0))

  const byDay = new Map<string, { minutes: number; sessions: number }>()
  for (const session of sessions) {
    const day = byDay.get(session.date) ?? { minutes: 0, sessions: 0 }
    day.minutes += session.minutes
    day.sessions += 1
    byDay.set(session.date, day)
  }

  const days: CardioSummaryDay[] = Array.from({ length: WEEK_DAYS }, (_, index) => {
    const date = shiftDayKey(dayKey, index - (WEEK_DAYS - 1))
    const day = byDay.get(date)
    return { date, minutes: round1(day?.minutes ?? 0), sessions: day?.sessions ?? 0 }
  })
  const weekStart = days[0].date
  const weekSessions = sessions.filter((session) => session.date >= weekStart)
  const previousStart = shiftDayKey(weekStart, -WEEK_DAYS)
  const previousWeekMinutes = sessions
    .filter((session) => session.date >= previousStart && session.date < weekStart)
    .reduce((sum, session) => sum + session.minutes, 0)

  const withHeartRate = weekSessions.filter((session) => session.avgHeartRate != null)
  const heartRateMinutes = withHeartRate.reduce((sum, session) => sum + session.minutes, 0)
  const zoneMinutes = rows
    .filter((row) => {
      const date = utcCalendarDayKeyFromIso(row.date)
      return date >= weekStart && date <= dayKey
    })
    .reduce((sum, row) => sum + (row.activeZoneMinutes != null && row.activeZoneMinutes > 0 ? row.activeZoneMinutes : 0), 0)

  const sum = (list: CardioSummarySession[], pick: (session: CardioSummarySession) => number | null) =>
    list.reduce((total, session) => total + (pick(session) ?? 0), 0)

  const monthMinutes = sum(sessions, (session) => session.minutes)
  const activities = new Map<string, { minutes: number; sessions: number }>()
  for (const session of sessions) {
    const entry = activities.get(session.activityType) ?? { minutes: 0, sessions: 0 }
    entry.minutes += session.minutes
    entry.sessions += 1
    activities.set(session.activityType, entry)
  }

  // A streak still counts while today is open: it may end on yesterday.
  let streakDays = 0
  let cursor = byDay.has(dayKey) ? dayKey : shiftDayKey(dayKey, -1)
  while (byDay.has(cursor) && cursor >= firstDay) {
    streakDays += 1
    cursor = shiftDayKey(cursor, -1)
  }

  return {
    goalMinutes,
    week: {
      days,
      minutes: round1(sum(weekSessions, (session) => session.minutes)),
      sessions: weekSessions.length,
      activeDays: days.filter((day) => day.minutes > 0).length,
      goalDays: days.filter((day) => day.minutes >= goalMinutes).length,
      distanceMeters: Math.round(sum(weekSessions, (session) => session.distanceMeters)),
      calories: Math.round(sum(weekSessions, (session) => session.calories)),
      avgHeartRate:
        heartRateMinutes > 0
          ? Math.round(
              withHeartRate.reduce((total, session) => total + (session.avgHeartRate ?? 0) * session.minutes, 0) /
                heartRateMinutes,
            )
          : null,
      zoneMinutes,
    },
    previousWeekMinutes: round1(previousWeekMinutes),
    month: {
      minutes: round1(monthMinutes),
      sessions: sessions.length,
      activeDays: byDay.size,
      distanceMeters: Math.round(sum(sessions, (session) => session.distanceMeters)),
      calories: Math.round(sum(sessions, (session) => session.calories)),
      longest: sessions.reduce<CardioSummarySession | null>(
        (best, session) => (best == null || session.minutes > best.minutes ? session : best),
        null,
      ),
      byActivity: [...activities.entries()]
        .map(([activity, entry]) => ({
          activity,
          label: cardioActivityLabel(activity),
          minutes: round1(entry.minutes),
          sessions: entry.sessions,
          share: monthMinutes > 0 ? entry.minutes / monthMinutes : 0,
        }))
        .sort((a, b) => b.minutes - a.minutes),
    },
    streakDays,
    recent: sessions.slice(0, RECENT_SESSIONS),
  }
}
