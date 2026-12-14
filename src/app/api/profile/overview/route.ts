import { NextRequest, NextResponse } from "next/server"
import { endOfMonth, format, startOfMonth } from "date-fns"
import { resolveUserId, UserError } from "@/lib/current-user"
import { prisma } from "@/lib/prisma"
import { loadCommunityStandings } from "@/lib/community-rankings"
import { mondayOnOrBefore } from "@/lib/grid-progress"
import { stepsDayKey } from "@/lib/steps-day"
import { dailySleepDurationHours, type SleepTimingLike } from "@/lib/sleepDuration"
import { utcCalendarDayKeyFromIso, utcRangeWhereForCalendarDay } from "@/lib/dateStorage"
import { kmToMiles, runKmToStepsFromRun } from "@/lib/units"
import { parseLocalDate } from "@/lib/utils"
import { withoutWalkingCardio } from "@/lib/cardio"
import { PLAUSIBLE_WEIGH_IN_VALUE_WHERE } from "@/lib/entry-limits"
import { communityScope } from "@/lib/communities/scope"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    // The member's own 5 AM tracking day, not the server clock's.
    const viewer = await prisma.user.findUnique({
      where: { id: userId },
      select: { timeZone: true },
    })
    const today = stepsDayKey(new Date(), viewer?.timeZone)
    const where = { userId, date: { lte: utcRangeWhereForCalendarDay(today).lte } }
    const date = parseLocalDate(today)
    // Ranks are within the community the hub shows.
    const { memberIds } = await communityScope(userId)
    const [
      members,
      steps,
      runs,
      workouts,
      completed,
      cardio,
      sleep,
      calories,
      water,
      habits,
      journal,
      weighIns,
    ] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: memberIds } },
        select: { id: true, createdAt: true, timeZone: true },
      }),
      prisma.stepEntry.aggregate({ where, _sum: { count: true } }),
      prisma.runEntry.findMany({ where, select: { distance: true, duration: true } }),
      prisma.workoutEntry.count({ where }),
      prisma.workoutSession.count({ where: { ...where, status: "completed" } }),
      // Rows, not a SQL sum: walks synced as cardio before Dec 7 must stay out of the total.
      prisma.cardioEntry
        .findMany({
          where: { ...where, deletedAt: null },
          select: { minutes: true, source: true, displayName: true },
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
    const sleepHours = [...nights.values()]
      .map(dailySleepDurationHours)
      .filter((hours) => hours > 0)
    const board = await loadCommunityStandings(
      members,
      format(startOfMonth(date), "yyyy-MM-dd"),
      format(endOfMonth(date), "yyyy-MM-dd"),
      today,
    )

    return NextResponse.json(
      {
        joinedAt: members.find((member) => member.id === userId)?.createdAt.toISOString(),
        stats: {
          steps:
            (steps._sum.count ?? 0) +
            runs.reduce((sum, run) => sum + runKmToStepsFromRun(run.distance), 0),
          workouts: workouts + completed,
          cardioMinutes: Math.round(
            cardio.reduce((sum, row) => sum + row.minutes, 0) + runs.reduce((sum, run) => sum + run.duration, 0),
          ),
          runMiles: kmToMiles(runs.reduce((sum, run) => sum + run.distance, 0)),
          sleepAverage: sleepHours.length
            ? sleepHours.reduce((sum, hours) => sum + hours, 0) / sleepHours.length
            : null,
          nights: sleepHours.length,
          nutritionDays: new Set(calories.map((row) => utcCalendarDayKeyFromIso(row.date))).size,
          waterOz: water._sum.amountOz ?? 0,
          habits,
          journal,
          weighIns,
        },
        // Alone (in no community, or the only member): nobody to rank against.
        ranks:
          memberIds.length > 1
            ? {
                day: board.daily[today]?.[userId]?.rank ?? null,
                week: board.weeks[mondayOnOrBefore(today)]?.[userId]?.rank ?? null,
                month: board.month[userId]?.rank ?? null,
                season: board.accountRanks?.[userId] ?? null,
              }
            : { day: null, week: null, month: null, season: null },
      },
      { headers },
    )
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    console.error("[profile overview] GET", error)
    return NextResponse.json(
      { error: "Could not load your profile stats." },
      { status: 500, headers },
    )
  }
}
