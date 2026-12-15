import "server-only"

import { prisma } from "@/lib/prisma"
import { utcCalendarDayKeyFromIso, utcRangeWhereForCalendarDay } from "@/lib/dateStorage"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"
import { loadCommunityStandings } from "@/lib/community-rankings"
import { dailySleepDurationHours } from "@/lib/sleepDuration"
import { kmToMiles, runKmToStepsFromRun } from "@/lib/units"
import { withoutWalkingCardio } from "@/lib/cardio"
import { loadCardioSessionReadings } from "@/lib/cardio-intensity-load"
import {
  communityCardioFromEntry,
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
import { isPlausibleWeighIn, PLAUSIBLE_WEIGH_IN_VALUE_WHERE } from "@/lib/entry-limits"
import { vacationSpansWithin } from "@/lib/vacation-mode"
import { loadVacations } from "@/lib/vacation-server"

/**
 * Builds the Community payload for one calendar month (`month` is "yyyy-MM", already
 * validated with `isCommunityMonth`): every member's day activity (the member-card
 * serializer), standings, and weight privacy applied for `viewerId`.
 *
 * `memberIds` is the community being viewed (`communityScope` in src/lib/communities/scope.ts):
 * only those profiles are loaded, listed or ranked, and `memberId` must be one of them.
 *
 * This is the single serializer behind both `/api/community` (all members) and
 * `/api/community/member-month` (`memberId` set: only that member's profile and activity),
 * so the member month view can never expose more than today's cards do. Standings are always
 * ranked across the community's members (the Leaderboard's ranks), even for a single member's month;
 * `memberMonthFromCommunity` then picks out just that member's grades and standing.
 * Returns null when `memberId` names no profile.
 */
export async function loadCommunityMonth(
  viewerId: string,
  month: string,
  options: { memberIds: readonly string[]; memberId?: string },
): Promise<CommunityMonth | null> {
  const { memberId } = options
  const memberIds = [...options.memberIds]
  // Someone outside the community being viewed: never load them.
  if (memberId && !memberIds.includes(memberId)) return null
  const firstDay = month + "-01"
  const [year, monthNumber] = month.split("-").map(Number)
  // Include the six preceding days so the seven-day check-in works at month boundaries.
  const date = {
    gte: utcRangeWhereForCalendarDay(addDaysToYmd(firstDay, -6)).gte,
    lt: new Date(Date.UTC(year, monthNumber, 1)),
  }
  const owned = { date, userId: memberId ?? { in: memberIds } }
  const [
    allProfiles,
    sessions,
    legacy,
    cardio,
    runs,
    steps,
    weights,
    sleep,
    calories,
    cardioPlans,
    rankingProfiles,
  ] = await Promise.all([
      prisma.user.findMany({
        // A single member's month still loads the viewer, for their timezone ("today").
        where: { id: { in: memberId ? [memberId, viewerId] : memberIds } },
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
                where: { date: { lt: date.gte }, value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE },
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
            id: true,
            userId: true,
            date: true,
            startTime: true,
            endTime: true,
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
        where: {
          date,
          value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE,
          goal: { category: "bodyweight", userId: memberId ?? { in: memberIds } },
        },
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
      // A single member's rank is still against the whole community: the Leaderboard's own
      // ranking set. Only id / timezone / join date (what scoring needs), never another
      // member's profile.
      memberId
        ? prisma.user.findMany({
            where: { id: { in: memberIds } },
            select: { id: true, timeZone: true, createdAt: true },
          })
        : null,
    ])

  const profiles = memberId ? allProfiles.filter((p) => p.id === memberId) : allProfiles
  if (memberId && !profiles.length) return null
  // Defensive: rows are already scoped by the query, but never let another member's row
  // into a single member's payload.
  const included = (userId: string | null): userId is string =>
    userId != null && (!memberId || userId === memberId)

  // A plan that didn't happen is the member's own business: once its day is over (in the
  // member's own tracking day) nobody else sees it. Never a mark against anyone.
  const memberToday = new Map(allProfiles.map((p) => [p.id, stepsDayKey(new Date(), p.timeZone)]))
  const hiddenPastPlan = (userId: string, storedDate: Date) =>
    userId !== viewerId && utcCalendarDayKeyFromIso(storedDate) < (memberToday.get(userId) ?? "")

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
    if (!included(row.userId)) continue
    const entry = activity(row.userId, row.date)
    const entries = sleepByDay.get(entry) ?? []
    entries.push(row)
    sleepByDay.set(entry, entries)
  }
  for (const [entry, rows] of sleepByDay) {
    entry.sleepHours = dailySleepDurationHours(rows) || null
  }
  for (const row of sessions) {
    if (!included(row.userId)) continue
    if (row.status === "planned" && hiddenPastPlan(row.userId, row.date)) continue
    activity(row.userId, row.date).training.push({
      name: row.name,
      minutes: row.duration,
      planned: row.status === "planned",
    })
  }
  for (const row of legacy) {
    if (!included(row.userId)) continue
    activity(row.userId, row.date).training.push({
      name: row.name,
      minutes: row.duration,
      planned: false,
    })
  }
  // Each session's type (LISS, tempo, HIIT, …), read exactly as the owner's own cardio views read it.
  const readings = await loadCardioSessionReadings(cardio.filter((row) => included(row.userId)))
  for (const row of cardio) {
    if (!included(row.userId)) continue
    activity(row.userId, row.date).cardio.push(
      communityCardioFromEntry({ ...row, intensity: readings.get(row.id)?.intensity?.key ?? null }),
    )
  }
  for (const row of cardioPlans) {
    if (!included(row.userId)) continue
    if (hiddenPastPlan(row.userId, row.date)) continue
    activity(row.userId, row.date).plannedCardioMinutes = row.minutes
  }
  for (const row of runs) {
    if (!included(row.userId)) continue
    const entry = activity(row.userId, row.date)
    // Hand-logged runs (RunEntry) have no heart rate field.
    entry.cardio.push({
      name: "Run",
      minutes: row.duration,
      miles: kmToMiles(row.distance),
      avgHeartRate: null,
      intensity: null,
    })
    entry.steps = (entry.steps ?? 0) + runKmToStepsFromRun(row.distance)
  }
  for (const row of steps) {
    if (!included(row.userId)) continue
    const entry = activity(row.userId, row.date)
    entry.steps = (entry.steps ?? 0) + row.count
  }
  for (const row of calories) {
    if (!included(row.userId) || row._sum.calories == null) continue
    const entry = activity(row.userId, row.date)
    entry.calories = (entry.calories ?? 0) + row._sum.calories
  }
  for (const row of weights) {
    if (!included(row.goal.userId) || !isPlausibleWeighIn(row.value, row.goal.unit)) continue
    activity(row.goal.userId, row.date).weights.push({
      date: utcCalendarDayKeyFromIso(row.date),
      value: row.value,
      unit: row.goal.unit,
    })
  }

  const viewerTimeZone = allProfiles.find((p) => p.id === viewerId)?.timeZone ?? null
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
        value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE,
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

  const vacations = await loadVacations(profiles)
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
          .filter((e) => isPlausibleWeighIn(e.value, e.unit))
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
          // Only the stretches this month's calendar and the 7-day strip can show.
          vacations: vacationSpansWithin(vacations.get(id), addDaysToYmd(firstDay, -6), lastDay),
        }
      },
    ),
    viewerTimeZone,
    days,
    standings: await loadCommunityStandings(
      rankingProfiles ?? profiles,
      firstDay,
      lastDay,
      today,
    ),
  }
  return applyCommunityWeightPrivacy(data, { viewerId, privateIds, trends })
}
