import "server-only"

import { prisma } from "@/lib/prisma"
import { utcCalendarDayKeyFromIso, utcCalendarDayRangeInclusive } from "@/lib/dateStorage"
import { localCalendarDayKey } from "@/lib/steps-day"
import { dailySleepDurationHours } from "@/lib/sleepDuration"
import { runKmToStepsFromRun } from "@/lib/units"
import { withoutWalkingCardio } from "@/lib/cardio"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { loadCalorieGoalModes } from "@/lib/calorie-goal-mode-server"
import { resolveCalorieGoalMode } from "@/lib/calorie-goal-mode"
import {
  addDaysYmdSafe,
  emptyDayValues,
  resolveGradeMaxHeartRate,
  TRACK_ORDER,
  type DayValues,
  type ProgressGoals,
  type TrackKey,
} from "@/lib/grid-progress"
import { PLAUSIBLE_WEIGH_IN_VALUE_WHERE } from "@/lib/entry-limits"
import { isOnVacation } from "@/lib/vacation-mode"
import { loadVacations } from "@/lib/vacation-server"

const categories = ["calories", "steps", "sleep", "water", "cardio"] as const
type Profile = { id: string; timeZone: string | null }

export async function loadProgression(profiles: Profile[], from: string, through: string) {
  const userId = { in: profiles.map((profile) => profile.id) }
  const date = utcCalendarDayRangeInclusive(from, through)
  const where = { userId, date }
  const [
    food,
    steps,
    runs,
    workouts,
    sessions,
    cardio,
    sleep,
    water,
    journal,
    weight,
    habits,
    goals,
    calorieModes,
    users,
    vacations,
  ] = await Promise.all([
    prisma.calorieEntry.groupBy({ by: ["userId", "date"], where, _sum: { calories: true } }),
    prisma.stepEntry.groupBy({ by: ["userId", "date", "source"], where, _sum: { count: true } }),
    prisma.runEntry.groupBy({
      by: ["userId", "date"],
      where,
      _sum: { distance: true, duration: true },
    }),
    prisma.workoutEntry.groupBy({
      by: ["userId", "date", "source"],
      where,
      _count: { date: true },
    }),
    prisma.workoutSession.groupBy({
      by: ["userId", "date", "status"],
      where: { ...where, status: { in: ["completed", "planned"] } },
      _count: { date: true },
    }),
    // Per session, not summed: each session's average HR weights its cardio points.
    // Walks synced as cardio before Dec 7 earn no cardio minutes, points or floors.
    prisma.cardioEntry
      .findMany({
        where: { ...where, deletedAt: null },
        select: {
          userId: true,
          date: true,
          source: true,
          displayName: true,
          minutes: true,
          avgHeartRate: true,
        },
      })
      .then(withoutWalkingCardio),
    prisma.sleepEntry.findMany({
      where,
      select: {
        userId: true,
        date: true,
        bedtime: true,
        wakeTime: true,
        minutesAsleep: true,
        source: true,
      },
    }),
    prisma.waterEntry.groupBy({ by: ["userId", "date"], where, _sum: { amountOz: true } }),
    prisma.journalEntry.groupBy({ by: ["userId", "date"], where }),
    prisma.longGoalEntry.findMany({
      where: { date, value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE, goal: { category: "bodyweight", userId } },
      select: { date: true, value: true, source: true, goal: { select: { userId: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.habit.findMany({
      where: { userId },
      select: {
        userId: true,
        archived: true,
        createdAt: true,
        completions: { where: { date }, select: { date: true } },
      },
    }),
    prisma.goal.findMany({
      where: {
        userId,
        category: { in: [...categories] },
        createdAt: { lt: new Date(addDaysYmdSafe(through, 2) + "T00:00:00Z") },
      },
      select: { userId: true, category: true, createdAt: true, target: true, goalType: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    loadCalorieGoalModes(profiles.map((profile) => profile.id)),
    prisma.user.findMany({ where: { id: userId }, select: { id: true, birthDate: true } }),
    loadVacations(profiles),
  ])
  const birthDates = new Map(users.map((user) => [user.id, user.birthDate]))

  const byUser = new Map(
    profiles.map((profile) => [
      profile.id,
      {
        days: new Map<string, DayValues>(),
        goals: [] as typeof goals,
        habits: [] as typeof habits,
        timeZone: profile.timeZone,
        enabledTracks: TRACK_ORDER.filter((track): track is TrackKey => track !== "habits"),
      },
    ]),
  )
  function day(owner: string | null, date: Date) {
    const log = owner ? byUser.get(owner) : undefined
    if (!log) throw new Error("Progression row has no profile")
    const key = utcCalendarDayKeyFromIso(date)
    const record = log.days.get(key) ?? emptyDayValues()
    log.days.set(key, record)
    return record
  }

  for (const row of food) day(row.userId, row.date).calories += row._sum.calories ?? 0
  for (const row of steps) {
    const record = day(row.userId, row.date)
    const count = row._sum.count ?? 0
    record.steps += count
    if (!row.source && count > 0) record.manualCheckIn = true
  }
  for (const row of runs) {
    const record = day(row.userId, row.date)
    record.steps += runKmToStepsFromRun(row._sum.distance ?? 0)
    record.cardioMinutes += row._sum.duration ?? 0
    record.manualCheckIn = true
  }
  for (const row of workouts) {
    const record = day(row.userId, row.date)
    record.workouts += row._count.date
    if (!row.source) record.manualCheckIn = true
  }
  for (const row of sessions) {
    const record = day(row.userId, row.date)
    if (row.status === "planned") {
      record.plannedWorkouts = (record.plannedWorkouts ?? 0) + row._count.date
    } else {
      record.workouts += row._count.date
      record.manualCheckIn = true
    }
  }
  for (const row of cardio) {
    const record = day(row.userId, row.date)
    const minutes = row.minutes ?? 0
    record.cardioMinutes += minutes
    record.cardioSessions = [
      ...(record.cardioSessions ?? []),
      { minutes, avgHeartRate: row.avgHeartRate ?? null },
    ]
    if (!row.source && minutes > 0) record.manualCheckIn = true
  }

  const sleepByDay = new Map<DayValues, typeof sleep>()
  for (const row of sleep) {
    const record = day(row.userId, row.date)
    const entries = sleepByDay.get(record) ?? []
    entries.push(row)
    sleepByDay.set(record, entries)
  }
  for (const [record, entries] of sleepByDay) {
    record.sleepHrs = dailySleepDurationHours(entries)
    if (entries.some((entry) => !entry.source) && record.sleepHrs > 0) record.manualCheckIn = true
  }

  for (const row of water) day(row.userId, row.date).waterOz += row._sum.amountOz ?? 0
  for (const row of journal) day(row.userId, row.date).journal = true
  for (const row of weight) {
    const record = day(row.goal.userId, row.date)
    record.weight = row.value
    if (!row.source && row.value > 0) record.manualCheckIn = true
  }
  for (const habit of habits) {
    if (!habit.userId) continue
    byUser.get(habit.userId)?.habits.push(habit)
    for (const completion of habit.completions) day(habit.userId, completion.date).habitsDone++
  }
  for (const goal of goals) {
    if (goal.userId) byUser.get(goal.userId)?.goals.push(goal)
  }

  return new Map(
    [...byUser].map(([id, log]) => {
      const targetHistory = log.goals.map((goal) => ({
        ...goal,
        effectiveDate: localCalendarDayKey(goal.createdAt, log.timeZone),
      }))
      // Vacation days are not graded: no score, XP, rank or grade, and never a broken streak.
      const away = vacations.get(id) ?? []
      for (const key of [...log.days.keys()]) if (isOnVacation(away, key)) log.days.delete(key)
      const calorieMode = calorieModes.get(id) ?? resolveCalorieGoalMode(null)
      const activeHabits = log.habits.filter((habit) => !habit.archived)
      if (log.habits.length) log.enabledTracks.push("habits")
      for (const [key, record] of log.days) {
        record.habitsTotal = Math.max(
          record.habitsDone,
          activeHabits.filter((habit) => localCalendarDayKey(habit.createdAt, log.timeZone) <= key)
            .length,
        )
      }
      const birthDate = birthDates.get(id) ?? null
      function goalsOn(day: string): ProgressGoals {
        const targets = Object.fromEntries(
          categories.map((category) => {
            const goal = targetHistory.find(
              (row) => row.category === category && row.effectiveDate <= day,
            )
            const target = goal
              ? goal.target / (goal.goalType === "weekly" ? 7 : 1)
              : TRACKING_TARGET_DEFAULTS[category]
            return [
              category,
              category === "calories" ? { target, mode: calorieMode } : { target, direction: "up" },
            ]
          }),
        ) as Omit<ProgressGoals, "maxHeartRate">
        // No stored max-HR column on the profile yet, so this is 220 − age (or no weighting).
        return { ...targets, maxHeartRate: resolveGradeMaxHeartRate({ birthDate, date: day }) }
      }
      return [id, { days: log.days, enabledTracks: log.enabledTracks, goalsOn, vacations: away }] as const
    }),
  )
}
