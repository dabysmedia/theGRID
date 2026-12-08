import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { utcCalendarDayKeyFromIso, utcRangeWhereForCalendarDay } from "@/lib/dateStorage"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"
import { loadCommunityStandings } from "@/lib/community-rankings"
import { dailySleepDurationHours } from "@/lib/sleepDuration"
import { kmToMiles, runKmToStepsFromRun } from "@/lib/units"
import { withoutWalkingCardio } from "@/lib/cardio"
import {
  communityCardioFromEntry,
  communityRecords,
  type CommunityActivity,
  type CommunityMonth,
  type CommunityWeight,
  type CommunityWeightTrend,
} from "@/lib/community"
import {
  applyCommunityWeightPrivacy,
  communityWeightTrend,
  WEIGHT_TREND_WINDOW_DAYS,
} from "@/lib/community-weight-privacy"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const month = req.nextUrl.searchParams.get("month")
    if (!month || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json(
        { error: "Choose a valid calendar month." },
        { status: 400, headers },
      )
    }
    const firstDay = month + "-01"
    const [year, monthNumber] = month.split("-").map(Number)
    // Include the six preceding days so the seven-day check-in works at month boundaries.
    const date = {
      gte: utcRangeWhereForCalendarDay(addDaysToYmd(firstDay, -6)).gte,
      lt: new Date(Date.UTC(year, monthNumber, 1)),
    }
    const owned = { date, userId: { not: null } }
    const [profiles, sessions, legacy, cardio, runs, steps, weights, sleep, calories, cardioPlans] = await Promise.all([
      prisma.user.findMany({
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: {
          id: true,
          name: true,
          avatarColor: true,
          avatarUrl: true,
          timeZone: true,
          createdAt: true,
          weightPrivate: true,
          garminConnection: { select: { lastSyncAt: true, lastError: true } },
          googleHealthConnection: { select: { lastSyncAt: true, lastSyncError: true } },
          stravaConnection: { select: { lastSyncAt: true, lastSyncError: true } },
          whoopConnection: { select: { lastSyncAt: true, lastSyncError: true } },
          longGoals: {
            where: { category: "bodyweight" },
            select: {
              unit: true,
              entries: {
                where: { date: { lt: date.gte } },
                orderBy: [{ date: "desc" }, { createdAt: "desc" }],
                distinct: ["date"],
                take: 2,
                select: { date: true, value: true, createdAt: true },
              },
            },
          },
        },
      }),
      prisma.workoutSession.findMany({
        where: { ...owned, status: { in: ["completed", "planned"] } },
        orderBy: [{ date: "asc" }, { startedAt: "asc" }, { id: "asc" }],
        select: {
          userId: true,
          date: true,
          name: true,
          duration: true,
          status: true,
          exercises: true,
        },
      }),
      prisma.workoutEntry.findMany({
        where: owned,
        select: { userId: true, date: true, name: true, duration: true },
      }),
      // Walks synced as cardio before Dec 7 never show as cardio on member cards.
      prisma.cardioEntry
        .findMany({
          where: { ...owned, deletedAt: null },
          select: {
            userId: true,
            date: true,
            source: true,
            displayName: true,
            activityType: true,
            minutes: true,
            distanceMeters: true,
            avgHeartRate: true,
          },
        })
        .then(withoutWalkingCardio),
      prisma.runEntry.findMany({
        where: owned,
        select: { userId: true, date: true, duration: true, distance: true },
      }),
      prisma.stepEntry.findMany({
        where: owned,
        select: { userId: true, date: true, count: true },
      }),
      prisma.longGoalEntry.findMany({
        where: { date, goal: { category: "bodyweight", userId: { not: null } } },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        select: { date: true, value: true, goal: { select: { userId: true, unit: true } } },
      }),
      prisma.sleepEntry.findMany({
        where: owned,
        select: {
          userId: true,
          date: true,
          bedtime: true,
          wakeTime: true,
          minutesAsleep: true,
          source: true,
        },
      }),
      prisma.calorieEntry.groupBy({ by: ["userId", "date"], where: owned, _sum: { calories: true } }),
      // Planned cardio is display-only (calendar label / member card); never cardio minutes.
      prisma.plannedCardio.findMany({
        where: owned,
        select: { userId: true, date: true, minutes: true },
      }),
    ])

    const days: CommunityMonth["days"] = {}
    function activity(userId: string, storedDate: Date): CommunityActivity {
      const day = utcCalendarDayKeyFromIso(storedDate)
      const members = (days[day] ??= {})
      return (members[userId] ??= {
        training: [],
        cardio: [],
        weights: [],
        steps: null,
        sleepHours: null,
        calories: null,
      })
    }
    const sleepByDay = new Map<CommunityActivity, typeof sleep>()
    for (const row of sleep) {
      if (!row.userId) continue
      const entry = activity(row.userId, row.date)
      const entries = sleepByDay.get(entry) ?? []
      entries.push(row)
      sleepByDay.set(entry, entries)
    }
    for (const [entry, rows] of sleepByDay) {
      entry.sleepHours = dailySleepDurationHours(rows) || null
    }
    for (const row of sessions) {
      activity(row.userId!, row.date).training.push({
        name: row.name,
        minutes: row.duration,
        planned: row.status === "planned",
      })
    }
    for (const row of legacy) {
      activity(row.userId!, row.date).training.push({
        name: row.name,
        minutes: row.duration,
        planned: false,
      })
    }
    for (const row of cardio) {
      activity(row.userId!, row.date).cardio.push(communityCardioFromEntry(row))
    }
    for (const row of cardioPlans) {
      activity(row.userId!, row.date).plannedCardioMinutes = row.minutes
    }
    for (const row of runs) {
      const entry = activity(row.userId!, row.date)
      // Hand-logged runs (RunEntry) have no heart rate field.
      entry.cardio.push({
        name: "Run",
        minutes: row.duration,
        miles: kmToMiles(row.distance),
        avgHeartRate: null,
      })
      entry.steps = (entry.steps ?? 0) + runKmToStepsFromRun(row.distance)
    }
    for (const row of steps) {
      const entry = activity(row.userId!, row.date)
      entry.steps = (entry.steps ?? 0) + row.count
    }
    for (const row of calories) {
      if (!row.userId || row._sum.calories == null) continue
      const entry = activity(row.userId, row.date)
      entry.calories = (entry.calories ?? 0) + row._sum.calories
    }
    for (const row of weights) {
      activity(row.goal.userId!, row.date).weights.push({
        date: utcCalendarDayKeyFromIso(row.date),
        value: row.value,
        unit: row.goal.unit,
      })
    }

    const completed = sessions.filter((row) => row.status === "completed")
    const lifters = [
      ...new Set(
        completed
          .filter((row) => utcCalendarDayKeyFromIso(row.date) >= firstDay)
          .map((row) => row.userId!),
      ),
    ]
    const earlier = lifters.length
      ? await prisma.workoutSession.findMany({
          where: { userId: { in: lifters }, status: "completed", date: { lt: date.gte } },
          orderBy: [{ date: "asc" }, { startedAt: "asc" }, { id: "asc" }],
          select: { userId: true, date: true, exercises: true },
        })
      : []

    const viewerTimeZone = profiles.find((p) => p.id === viewerId)?.timeZone ?? null
    // The viewer's current 5am tracking day in their own timezone (not the server's,
    // which is UTC in production): the same "today" as the panel, the Crew Board teaser
    // and the grade suggestion.
    const today = stepsDayKey(new Date(), viewerTimeZone)
    const lastDay = utcCalendarDayKeyFromIso(new Date(Date.UTC(year, monthNumber, 0)))
    // Weight privacy: other members who opted in get a 30-day trend (ending today, or the
    // viewed month's last day for past months) instead of their weigh-in values.
    const privateIds = new Set(
      profiles.filter((p) => p.weightPrivate && p.id !== viewerId).map((p) => p.id),
    )
    const trends = new Map<string, CommunityWeightTrend | null>()
    if (privateIds.size) {
      const trendEnd = lastDay < today ? lastDay : today
      const trendStart = addDaysToYmd(trendEnd, -(WEIGHT_TREND_WINDOW_DAYS - 1))
      const rows = await prisma.longGoalEntry.findMany({
        where: {
          date: {
            gte: utcRangeWhereForCalendarDay(trendStart).gte,
            lte: utcRangeWhereForCalendarDay(trendEnd).lte,
          },
          goal: { category: "bodyweight", userId: { in: [...privateIds] } },
        },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        select: { date: true, value: true, goal: { select: { userId: true, unit: true } } },
      })
      const byUser = new Map<string, CommunityWeight[]>()
      for (const row of rows) {
        const list = byUser.get(row.goal.userId!) ?? []
        list.push({ date: utcCalendarDayKeyFromIso(row.date), value: row.value, unit: row.goal.unit })
        byUser.set(row.goal.userId!, list)
      }
      for (const id of privateIds) trends.set(id, communityWeightTrend(byUser.get(id) ?? [], trendEnd))
    }

    const data: CommunityMonth = {
      members: profiles.map(
        ({
          id,
          name,
          avatarColor,
          avatarUrl,
          longGoals,
          garminConnection,
          googleHealthConnection,
          stravaConnection,
          whoopConnection,
        }) => {
          const previous = longGoals
            .flatMap((goal) => goal.entries.map((e) => ({ ...e, unit: goal.unit })))
            .sort(
              (a, b) =>
                b.date.getTime() - a.date.getTime() ||
                b.createdAt.getTime() - a.createdAt.getTime(),
            )
          const previousByDay = new Map<string, CommunityActivity["weights"][number]>()
          for (const weight of previous) {
            const date = utcCalendarDayKeyFromIso(weight.date)
            if (!previousByDay.has(date))
              previousByDay.set(date, { date, value: weight.value, unit: weight.unit })
            if (previousByDay.size === 2) break
          }
          return {
            id,
            name,
            avatarColor,
            avatarUrl,
            wearable: garminConnection
              ? {
                  provider: "Garmin",
                  lastSyncAt: garminConnection.lastSyncAt?.toISOString() ?? null,
                  needsAttention: Boolean(garminConnection.lastError),
                }
              : // Whoop before Google Health: a Whoop profile's Google Health link is steps only.
                whoopConnection
                ? {
                    provider: "Whoop",
                    lastSyncAt: whoopConnection.lastSyncAt?.toISOString() ?? null,
                    needsAttention: Boolean(whoopConnection.lastSyncError),
                  }
                : googleHealthConnection
                  ? {
                      provider: "Google Health",
                      lastSyncAt: googleHealthConnection.lastSyncAt?.toISOString() ?? null,
                      needsAttention: Boolean(googleHealthConnection.lastSyncError),
                    }
                  : stravaConnection
                    ? {
                        provider: "Strava",
                        lastSyncAt: stravaConnection.lastSyncAt?.toISOString() ?? null,
                        needsAttention: Boolean(stravaConnection.lastSyncError),
                      }
                    : null,
            previousWeights: [...previousByDay.values()],
          }
        },
      ),
      viewerTimeZone,
      days,
      records: communityRecords([...earlier, ...completed], firstDay),
      standings: await loadCommunityStandings(
        profiles,
        firstDay,
        lastDay,
        today,
      ),
    }
    return NextResponse.json(applyCommunityWeightPrivacy(data, { viewerId, privateIds, trends }), {
      headers,
    })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community GET]", err)
    return NextResponse.json(
      { error: "Could not load community activity." },
      { status: 500, headers },
    )
  }
}
