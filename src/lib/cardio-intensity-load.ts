import { prisma } from "@/lib/prisma"
import { classifyCardioIntensity, type CardioIntensity } from "@/lib/cardio-intensity"
import {
  cardioSessionZones,
  summarizeCardioSessionHeartRate,
  type CardioSessionZone,
} from "@/lib/cardio-session-heart-rate"
import { utcCalendarDayRangeInclusive } from "@/lib/dateStorage"
import { DEFAULT_STEPS_TIMEZONE, localCalendarDayKey, resolveStepsTimezone } from "@/lib/steps-day"
import { mergeVitalRowsByDay, vitalRowDayKey } from "@/lib/vitals-merge"

/**
 * Server side of `classifyCardioIntensity`: loads what it needs for any number
 * of stored sessions (each owner's birth date, that day's resting heart rate
 * and zone thresholds, and the heart-rate samples inside each session) in a
 * few queries, and reads each session the same way the day view does (same
 * zones, same samples, same day), so a session carries one label everywhere.
 */

export interface CardioIntensityRow {
  id: string
  userId: string | null
  activityType: string
  minutes: number
  startTime: Date
  endTime: Date
  source: string | null
  avgHeartRate: number | null
}

export interface CardioSessionReading {
  intensity: CardioIntensity | null
  /** Minutes in each zone (empty without samples). */
  zones: Array<CardioSessionZone & { minutes: number }>
}

/** Sample windows per query; SQLite caps the number of bound parameters. */
const WINDOWS_PER_QUERY = 120

export async function loadCardioSessionReadings(
  rows: readonly CardioIntensityRow[],
): Promise<Map<string, CardioSessionReading>> {
  const readings = new Map<string, CardioSessionReading>()
  const owned = rows.filter((row): row is CardioIntensityRow & { userId: string } => row.userId != null)
  if (owned.length === 0) return readings

  const userIds = [...new Set(owned.map((row) => row.userId))]
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, birthDate: true, timeZone: true },
  })
  const userById = new Map(users.map((user) => [user.id, user]))
  // The day each session falls on, in its owner's timezone (as the day view keys its vitals).
  const dayOf = (row: (typeof owned)[number]) =>
    localCalendarDayKey(
      row.startTime,
      resolveStepsTimezone(userById.get(row.userId)?.timeZone ?? DEFAULT_STEPS_TIMEZONE),
    )

  const daysByUser = new Map<string, string[]>()
  for (const row of owned) {
    const days = daysByUser.get(row.userId) ?? []
    days.push(dayOf(row))
    daysByUser.set(row.userId, days)
  }
  const vitalRows = await prisma.vitalDailyEntry.findMany({
    where: {
      OR: [...daysByUser.entries()].map(([userId, days]) => {
        const sorted = [...days].sort()
        return { userId, date: utcCalendarDayRangeInclusive(sorted[0], sorted[sorted.length - 1]) }
      }),
    },
    select: { userId: true, date: true, restingHeartRate: true, thresholdsJson: true, updatedAt: true },
  })
  const vitals = new Map<string, (typeof vitalRows)[number]>()
  for (const userId of userIds) {
    for (const row of mergeVitalRowsByDay(vitalRows.filter((entry) => entry.userId === userId))) {
      vitals.set(`${userId}:${vitalRowDayKey(row)}`, row)
    }
  }

  // Manual sessions have synthetic times and are never matched to samples.
  const sampled = owned.filter((row) => row.source && row.endTime > row.startTime)
  const samples: Array<{ userId: string | null; time: Date; bpm: number; source: string | null }> = []
  for (let index = 0; index < sampled.length; index += WINDOWS_PER_QUERY) {
    const batch = sampled.slice(index, index + WINDOWS_PER_QUERY)
    samples.push(
      ...(await prisma.heartRateSample.findMany({
        where: { OR: batch.map((row) => ({ userId: row.userId, time: { gte: row.startTime, lt: row.endTime } })) },
        select: { userId: true, time: true, bpm: true, source: true },
      })),
    )
  }
  const samplesByUser = new Map<string, typeof samples>()
  for (const sample of samples) {
    if (!sample.userId) continue
    const list = samplesByUser.get(sample.userId) ?? []
    list.push(sample)
    samplesByUser.set(sample.userId, list)
  }

  for (const row of owned) {
    const date = dayOf(row)
    const daily = vitals.get(`${row.userId}:${date}`)
    const zones = cardioSessionZones({
      date,
      birthDate: userById.get(row.userId)?.birthDate,
      thresholdsJson: daily?.thresholdsJson,
      restingHeartRate: daily?.restingHeartRate,
    })
    const heartRate = summarizeCardioSessionHeartRate(row, samplesByUser.get(row.userId) ?? [], zones)
    readings.set(row.id, {
      intensity: classifyCardioIntensity({
        activityType: row.activityType,
        minutes: row.minutes,
        averageBpm: row.avgHeartRate,
        heartRate,
        zones,
      }),
      zones: heartRate?.zones ?? [],
    })
  }
  return readings
}

/** The zone bands (with bpm bounds) for one person on one day, for labelling a zone chart. */
export async function loadCardioZoneBands(userId: string, dayKey: string): Promise<CardioSessionZone[]> {
  const [user, vitalRows] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { birthDate: true } }),
    prisma.vitalDailyEntry.findMany({
      where: { userId, date: utcCalendarDayRangeInclusive(dayKey, dayKey) },
      select: { date: true, restingHeartRate: true, thresholdsJson: true, updatedAt: true },
    }),
  ])
  const daily = mergeVitalRowsByDay(vitalRows)[0]
  return cardioSessionZones({
    date: dayKey,
    birthDate: user?.birthDate,
    thresholdsJson: daily?.thresholdsJson,
    restingHeartRate: daily?.restingHeartRate,
  })
}
