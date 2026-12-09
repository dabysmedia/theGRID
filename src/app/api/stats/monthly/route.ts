import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { startOfMonth, endOfMonth, eachDayOfInterval, format, addDays } from "date-fns"
import { kmToMiles, runKmToStepsFromRun } from "@/lib/units"
import { dailySleepDurationHours } from "@/lib/sleepDuration"
import { resolveUserId, UserError } from "@/lib/current-user"
import {
  DEFAULT_STEPS_TIMEZONE,
  resolveStepsTimezone,
  stepsDayKey,
} from "@/lib/steps-day"
import { isPlausibleWeighIn } from "@/lib/entry-limits"

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const monthParam = req.nextUrl.searchParams.get("month")
    const ref = monthParam
      ? new Date(monthParam + "-01T00:00:00")
      : new Date()

    const start = startOfMonth(ref)
    const end = endOfMonth(ref)
    const days = eachDayOfInterval({ start, end })
    const dayKeys = days.map((d) => format(d, "yyyy-MM-dd"))

    const dateRange = { gte: start, lte: end }

    const weightRange = { gte: start, lte: addDays(end, 2) }

    const [calories, steps, runs, workouts, sleeps, alcohols, bowels, weightData, profile] =
      await Promise.all([
        prisma.calorieEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.stepEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.runEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.workoutEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.sleepEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.alcoholEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.bowelEntry.findMany({ where: { date: dateRange, userId } }),
        prisma.longGoalEntry.findMany({
          where: { date: weightRange, goal: { userId } },
          include: { goal: { select: { category: true, unit: true } } },
        }),
        prisma.user.findUnique({
          where: { id: userId },
          select: { timeZone: true },
        }),
      ])

    // Completed workout sessions count toward training volume alongside legacy entries
    // (mirrors /api/dashboard so the hub and stats agree).
    let workoutSessions: { date: Date }[] = []
    try {
      workoutSessions = await prisma.workoutSession.findMany({
        where: { date: dateRange, status: "completed", userId },
        select: { date: true },
      })
    } catch {
      // Older DBs without the sessions table fall back to legacy entries only.
    }

    function dateKey(d: Date): string {
      return format(d, "yyyy-MM-dd")
    }

    const calByDay = new Map<string, number>()
    for (const e of calories) calByDay.set(dateKey(e.date), (calByDay.get(dateKey(e.date)) ?? 0) + e.calories)

    const stepsByDay = new Map<string, number>()
    for (const e of steps) stepsByDay.set(dateKey(e.date), (stepsByDay.get(dateKey(e.date)) ?? 0) + e.count)
    // Run distance credits steps too (same rule as the Steps page and dashboard).
    for (const e of runs) {
      const k = dateKey(e.date)
      stepsByDay.set(k, (stepsByDay.get(k) ?? 0) + runKmToStepsFromRun(e.distance))
    }

    const runDistByDay = new Map<string, number>()
    const runPaceByDay = new Map<string, number[]>()
    let runCount = 0
    let runTotalDurationMin = 0
    let runTotalMilesForPace = 0
    for (const e of runs) {
      const k = dateKey(e.date)
      runDistByDay.set(k, (runDistByDay.get(k) ?? 0) + kmToMiles(e.distance))
      if (e.distance > 0) runCount++
      if (e.distance > 0 && e.duration > 0) {
        const miles = kmToMiles(e.distance)
        const pace = e.duration / miles
        runTotalDurationMin += e.duration
        runTotalMilesForPace += miles
        if (!runPaceByDay.has(k)) runPaceByDay.set(k, [])
        runPaceByDay.get(k)!.push(pace)
      }
    }

    const workoutsByDay = new Map<string, number>()
    for (const e of workouts) workoutsByDay.set(dateKey(e.date), (workoutsByDay.get(dateKey(e.date)) ?? 0) + 1)
    for (const s of workoutSessions) {
      workoutsByDay.set(dateKey(s.date), (workoutsByDay.get(dateKey(s.date)) ?? 0) + 1)
    }

    const sleepByDay = new Map<string, Array<{ bedtime: Date; wakeTime: Date; minutesAsleep: number | null }>>()
    for (const e of sleeps) {
      const key = dateKey(e.date)
      const bucket = sleepByDay.get(key)
      const row = { bedtime: e.bedtime, wakeTime: e.wakeTime, minutesAsleep: e.minutesAsleep }
      if (bucket) bucket.push(row)
      else sleepByDay.set(key, [row])
    }
    const sleepHoursByDay = new Map<string, number>()
    for (const [key, items] of sleepByDay) {
      sleepHoursByDay.set(key, dailySleepDurationHours(items))
    }

    const alcoholByDay = new Map<string, number>()
    for (const e of alcohols) alcoholByDay.set(dateKey(e.date), (alcoholByDay.get(dateKey(e.date)) ?? 0) + e.units)

    const bowelByDay = new Map<string, number>()
    for (const e of bowels) bowelByDay.set(dateKey(e.date), (bowelByDay.get(dateKey(e.date)) ?? 0) + 1)

    const weightByDay = new Map<string, number>()
    for (const e of weightData) {
      if (e.goal?.category === "bodyweight" && isPlausibleWeighIn(e.value, e.goal.unit)) {
        weightByDay.set(dateKey(e.date), e.value)
      }
    }

    const daily = dayKeys.map((k) => {
      const paces = runPaceByDay.get(k)
      const bestPace = paces && paces.length > 0 ? Math.min(...paces) : null
      const base = new Date(k + "T12:00:00")
      const k1 = format(addDays(base, 1), "yyyy-MM-dd")
      const k2 = format(addDays(base, 2), "yyyy-MM-dd")
      /** Next bodyweight after this day: prefer day +1, else day +2 (for lagged correlation). */
      const weightForward = weightByDay.get(k1) ?? weightByDay.get(k2) ?? null
      return {
        date: k,
        label: format(base, "d"),
        calories: calByDay.get(k) ?? 0,
        steps: stepsByDay.get(k) ?? 0,
        runMiles: Math.round((runDistByDay.get(k) ?? 0) * 100) / 100,
        pace: bestPace ? Math.round(bestPace * 100) / 100 : null,
        workouts: workoutsByDay.get(k) ?? 0,
        sleepHrs: sleepHoursByDay.get(k) != null ? Math.round(sleepHoursByDay.get(k)! * 10) / 10 : null,
        alcohol: alcoholByDay.get(k) ?? 0,
        bowel: bowelByDay.get(k) ?? 0,
        weight: weightByDay.get(k) ?? null,
        weightForward,
      }
    })

    function avg(arr: number[]): number | null {
      if (arr.length === 0) return null
      return Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10
    }
    function total(arr: number[]): number {
      return arr.reduce((a, b) => a + b, 0)
    }

    const calVals = daily.map((d) => d.calories).filter((v) => v > 0)
    const stepVals = daily.map((d) => d.steps).filter((v) => v > 0)
    const runVals = daily.map((d) => d.runMiles).filter((v) => v > 0)
    const paceVals = daily.map((d) => d.pace).filter((v): v is number => v != null)
    const workoutVals = daily.map((d) => d.workouts).filter((v) => v > 0)
    const sleepVals = daily.map((d) => d.sleepHrs).filter((v): v is number => v != null)
    const alcoholVals = daily.map((d) => d.alcohol).filter((v) => v > 0)
    const bowelVals = daily.map((d) => d.bowel).filter((v) => v > 0)
    const weightVals = daily.map((d) => d.weight).filter((v): v is number => v != null)

    // True average pace weights every mile equally (total time / total distance),
    // instead of averaging each day's best pace.
    const trueAvgPace =
      runTotalMilesForPace > 0
        ? Math.round((runTotalDurationMin / runTotalMilesForPace) * 100) / 100
        : null

    const summary = {
      calories: { avg: avg(calVals), total: total(calVals), daysLogged: calVals.length },
      steps: { avg: avg(stepVals), total: total(stepVals), daysLogged: stepVals.length },
      running: {
        totalMiles: Math.round(total(runVals) * 10) / 10,
        runs: runCount,
        daysActive: runVals.length,
        avgPace: trueAvgPace,
        bestPace: paceVals.length > 0 ? Math.round(Math.min(...paceVals) * 100) / 100 : null,
      },
      workouts: { total: total(workoutVals), daysActive: workoutVals.length },
      sleep: { avg: avg(sleepVals), daysLogged: sleepVals.length },
      alcohol: { avg: avg(alcoholVals), total: Math.round(total(alcoholVals) * 10) / 10, daysLogged: alcoholVals.length },
      bowel: { avg: avg(bowelVals), total: total(bowelVals), daysLogged: bowelVals.length },
      weight: {
        start: weightVals.length > 0 ? weightVals[0] : null,
        end: weightVals.length > 0 ? weightVals[weightVals.length - 1] : null,
        change: weightVals.length >= 2 ? Math.round((weightVals[weightVals.length - 1] - weightVals[0]) * 10) / 10 : null,
        daysLogged: weightVals.length,
      },
    }

    // Mid-month views should rate consistency against days that have actually
    // happened, not days that haven't occurred yet.
    const todayKey = stepsDayKey(
      new Date(),
      resolveStepsTimezone(profile?.timeZone ?? DEFAULT_STEPS_TIMEZONE),
    )
    const elapsedKeys = dayKeys.filter((k) => k <= todayKey)
    const daysElapsed = Math.max(1, Math.min(dayKeys.length, elapsedKeys.length))

    return NextResponse.json({
      month: format(start, "yyyy-MM"),
      monthLabel: format(start, "MMMM yyyy"),
      daysInMonth: dayKeys.length,
      daysElapsed,
      isCurrentMonth: todayKey.slice(0, 7) === format(start, "yyyy-MM"),
      daily,
      summary,
    })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to fetch monthly stats" }, { status: 500 })
  }
}
