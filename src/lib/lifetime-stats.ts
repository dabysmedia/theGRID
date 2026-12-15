import "server-only"

import { prisma } from "@/lib/prisma"
import { dailySleepDurationHours, type SleepTimingLike } from "@/lib/sleepDuration"
import { utcCalendarDayKeyFromIso, utcRangeWhereForCalendarDay } from "@/lib/dateStorage"
import { kmToMiles, runKmToStepsFromRun } from "@/lib/units"
import { MIN_CARDIO_SESSION_MINUTES, withoutWalkingCardio } from "@/lib/cardio"
import { PLAUSIBLE_WEIGH_IN_VALUE_WHERE } from "@/lib/entry-limits"

export type LifetimeStats = {
  steps: number
  workouts: number
  cardioMinutes: number
  runMiles: number
  sleepAverage: number | null
  nights: number
  nutritionDays: number
  waterOz: number
  habits: number
  journal: number
  weighIns: number
  /** Only the trophies read these; the profile's Stats tab leaves them out. */
  records: {
    runs: number
    /** The longest single run, in km. */
    longestRunKm: number
    /** Cycling sessions, indoor and out. */
    rides: number
    /** The longest single ride with a distance, in km. */
    longestRideKm: number
    rideKm: number
    rideMinutes: number
  }
}

/**
 * A profile's all-time totals through `today` (its tracking day, YYYY-MM-DD): the profile's
 * Stats tab and the trophies both read these.
 */
export async function loadLifetimeStats(userId: string, today: string): Promise<LifetimeStats> {
  const where = { userId, date: { lte: utcRangeWhereForCalendarDay(today).lte } }
  const [steps, runs, workouts, completed, cardio, sleep, calories, water, habits, journal, weighIns] =
    await Promise.all([
      prisma.stepEntry.aggregate({ where, _sum: { count: true } }),
      prisma.runEntry.findMany({ where, select: { distance: true, duration: true } }),
      prisma.workoutEntry.count({ where }),
      prisma.workoutSession.count({ where: { ...where, status: "completed" } }),
      // Rows, not a SQL sum: walks synced as cardio before Dec 7 must stay out of the total.
      prisma.cardioEntry
        .findMany({
          where: { ...where, deletedAt: null },
          select: { minutes: true, source: true, displayName: true, activityType: true, distanceMeters: true },
        })
        .then(withoutWalkingCardio),
      prisma.sleepEntry.findMany({
        where,
        select: { date: true, bedtime: true, wakeTime: true, minutesAsleep: true, source: true },
      }),
      prisma.calorieEntry.groupBy({ by: ["date"], where }),
      prisma.waterEntry.aggregate({ where, _sum: { amountOz: true } }),
      prisma.habitCompletion.count({ where: { date: where.date, habit: { userId } } }),
      prisma.journalEntry.count({ where }),
      prisma.longGoalEntry.count({
        where: { date: where.date, value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE, goal: { userId, category: "bodyweight" } },
      }),
    ])

  const nights = new Map<string, SleepTimingLike[]>()
  for (const entry of sleep) {
    const day = utcCalendarDayKeyFromIso(entry.date)
    const entries = nights.get(day) ?? []
    entries.push(entry)
    nights.set(day, entries)
  }
  const sleepHours = [...nights.values()].map(dailySleepDurationHours).filter((hours) => hours > 0)

  // A ride shorter than a few minutes is a watch mistaking a car or a walk for the bike.
  const rides = cardio.filter((row) => row.activityType === "cycling" && row.minutes >= MIN_CARDIO_SESSION_MINUTES)
  const rideKms = rides.map((row) => (row.distanceMeters != null && row.distanceMeters > 0 ? row.distanceMeters / 1000 : 0))

  return {
    steps: (steps._sum.count ?? 0) + runs.reduce((sum, run) => sum + runKmToStepsFromRun(run.distance), 0),
    workouts: workouts + completed,
    cardioMinutes: Math.round(
      cardio.reduce((sum, row) => sum + row.minutes, 0) + runs.reduce((sum, run) => sum + run.duration, 0),
    ),
    runMiles: kmToMiles(runs.reduce((sum, run) => sum + run.distance, 0)),
    sleepAverage: sleepHours.length ? sleepHours.reduce((sum, hours) => sum + hours, 0) / sleepHours.length : null,
    nights: sleepHours.length,
    nutritionDays: new Set(calories.map((row) => utcCalendarDayKeyFromIso(row.date))).size,
    waterOz: water._sum.amountOz ?? 0,
    habits,
    journal,
    weighIns,
    records: {
      runs: runs.length,
      longestRunKm: runs.reduce((best, run) => (run.distance > best ? run.distance : best), 0),
      rides: rides.length,
      longestRideKm: rideKms.reduce((best, km) => Math.max(best, km), 0),
      rideKm: rideKms.reduce((sum, km) => sum + km, 0),
      rideMinutes: Math.round(rides.reduce((sum, row) => sum + row.minutes, 0)),
    },
  }
}
