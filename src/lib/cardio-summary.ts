import { cardioActivityLabel, cardioDisplayHeartRate } from "@/lib/cardio"
import {
  CARDIO_INTENSITY,
  CARDIO_INTENSITY_KEYS,
  type CardioIntensity,
  type CardioIntensityKey,
} from "@/lib/cardio-intensity"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"

/**
 * Cardio over time, for the hub's cardio area: the last seven tracking days
 * next to the daily goal, what kind of sessions they were (LISS, tempo, HIIT,
 * … from heart rate, see `classifyCardioIntensity`), time in each heart-rate
 * zone, and a four-week view. Pure — the route hands it the rows (with each
 * session's reading from `loadCardioSessionReadings`).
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
  /** What kind of session it was; null/absent when there is no heart rate to tell. */
  intensity?: CardioIntensity | null
  /** Minutes in each heart-rate zone; empty/absent without samples. */
  zoneMinutes?: Array<{ key: string; minutes: number }>
}

/** A heart-rate zone with the person's bpm range, for labelling the zone chart. */
export interface CardioZoneBand {
  key: string
  label: string
  color: string
  minBpm: number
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
  intensity: CardioIntensityKey | null
  /** Minutes per zone key; {} without samples. */
  zoneMinutes: Record<string, number>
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
    /** This week's sessions, newest first. */
    sessionList: CardioSummarySession[]
    /** Session types this week, in intensity order (easiest first); only types that occurred. */
    byIntensity: Array<{ key: CardioIntensityKey; label: string; color: string; minutes: number; sessions: number }>
    /** Minutes with heart rate in each zone this week, easiest zone first (empty without samples). */
    zones: Array<CardioZoneBand & { minutes: number; maxBpm: number | null }>
    /** Minutes this week that carry a session type. */
    typedMinutes: number
    /** Largest share first. */
    byActivity: Array<{ activity: string; label: string; minutes: number; sessions: number; share: number }>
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
    intensity: row.intensity?.key ?? null,
    zoneMinutes: Object.fromEntries((row.zoneMinutes ?? []).filter((zone) => zone.minutes > 0).map((zone) => [zone.key, round1(zone.minutes)])),
  }
}

/** Minutes per activity, largest share first. */
function activityMix(list: CardioSummarySession[]) {
  const total = list.reduce((sum, session) => sum + session.minutes, 0)
  const activities = new Map<string, { minutes: number; sessions: number }>()
  for (const session of list) {
    const entry = activities.get(session.activityType) ?? { minutes: 0, sessions: 0 }
    entry.minutes += session.minutes
    entry.sessions += 1
    activities.set(session.activityType, entry)
  }
  return [...activities.entries()]
    .map(([activity, entry]) => ({
      activity,
      label: cardioActivityLabel(activity),
      minutes: round1(entry.minutes),
      sessions: entry.sessions,
      share: total > 0 ? entry.minutes / total : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes)
}

export function buildCardioSummary(
  rows: readonly CardioSummaryRow[],
  {
    dayKey,
    goalMinutes,
    zoneBands = [],
  }: {
    dayKey: string
    goalMinutes: number
    /** The person's zones (bpm bounds) for labelling the week's time in zone. */
    zoneBands?: readonly CardioZoneBand[]
  },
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

  const byIntensity = CARDIO_INTENSITY_KEYS.map((key) => {
    const typed = weekSessions.filter((session) => session.intensity === key)
    return {
      key,
      label: CARDIO_INTENSITY[key].label,
      color: CARDIO_INTENSITY[key].color,
      minutes: round1(sum(typed, (session) => session.minutes)),
      sessions: typed.length,
    }
  }).filter((entry) => entry.sessions > 0)
  const zoneTotals = new Map<string, number>()
  for (const session of weekSessions) {
    for (const [key, minutes] of Object.entries(session.zoneMinutes)) {
      zoneTotals.set(key, (zoneTotals.get(key) ?? 0) + minutes)
    }
  }
  const zones =
    zoneTotals.size > 0
      ? zoneBands.map((band, index) => ({
          ...band,
          maxBpm: zoneBands[index + 1]?.minBpm != null ? zoneBands[index + 1].minBpm - 1 : null,
          minutes: round1(zoneTotals.get(band.key) ?? 0),
        }))
      : []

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
      sessionList: weekSessions,
      byIntensity,
      zones,
      typedMinutes: round1(byIntensity.reduce((total, entry) => total + entry.minutes, 0)),
      byActivity: activityMix(weekSessions),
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
      byActivity: activityMix(sessions),
    },
    streakDays,
    recent: sessions.slice(0, RECENT_SESSIONS),
  }
}
