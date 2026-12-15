import "server-only"

import { prisma } from "@/lib/prisma"
import { addDaysYmdSafe, COMMUNITY_START, computeStreaks } from "@/lib/grid-progress"
import { loadCommunityStandings } from "@/lib/community-rankings"
import { communityScope } from "@/lib/communities/scope"
import { loadLifetimeStats } from "@/lib/lifetime-stats"
import { loadUserProgress, progressSnapshotFor, scoredDays } from "@/lib/progress-snapshot-server"
import {
  dailyRecords,
  evaluateTrophies,
  resolveShowcase,
  sanitizeShowcase,
  SHOWCASE_SIZE,
  trophiesInCaseOrder,
  type TrophyCase,
  type TrophyFacts,
} from "@/lib/trophies"

/** Everything the trophy rules read, for one profile, worked out from its logs. */
export async function loadTrophyFacts(userId: string): Promise<TrophyFacts> {
  const progress = await loadUserProgress(userId)
  const { currentDay } = progress
  const [lifetime, crew] = await Promise.all([loadLifetimeStats(userId, currentDay), loadCrewWins(userId, currentDay)])
  const snapshot = progressSnapshotFor(progress, currentDay)
  const scores = scoredDays(progress)
  const signalLock = snapshot.milestones.find((milestone) => milestone.id === "consistency_80")
  const aRun = computeStreaks(scores, currentDay, true, (day) => day.grade === "A" || day.grade === "S")

  const daily = dailyRecords(progress.log?.days ?? new Map())
  const { records } = lifetime

  return {
    checkIns: scores.filter((day) => day.checkIn).length,
    bestStreak: snapshot.streak.best,
    bestGoalStreak: snapshot.goalStreak.best,
    perfectDays: scores.filter((day) => day.perfect).length,
    sDays: scores.filter((day) => day.grade === "S").length,
    bestARun: aRun.best,
    fullLogDays: scores.filter((day) => day.fullLog).length,
    // The milestone already holds the rule (80% of the days since joining, once a week has passed).
    consistencyScore: signalLock?.earned ? 80 : Math.min(79, (signalLock?.progress ?? 0) * 80),
    level: snapshot.level.level,
    runs: records.runs,
    longestRunKm: records.longestRunKm,
    runMiles: lifetime.runMiles,
    rides: records.rides,
    longestRideKm: records.longestRideKm,
    rideKm: records.rideKm,
    rideMinutes: records.rideMinutes,
    ...daily,
    totalSteps: lifetime.steps,
    workouts: lifetime.workouts,
    nights: lifetime.nights,
    foodDays: lifetime.nutritionDays,
    journal: lifetime.journal,
    weighIns: lifetime.weighIns,
    habits: lifetime.habits,
    ...crew,
  }
}

/**
 * Finished days and weeks the profile won (or placed in) in the community the hub shows. Only
 * finished ones: today's lead can still be lost. Awards are kept once earned, so a lead held in a
 * community the member later leaves still counts.
 */
async function loadCrewWins(userId: string, today: string) {
  const none = { dayWins: 0, weekWins: 0, podiumWeeks: 0 }
  if (today <= COMMUNITY_START) return none
  const { memberIds } = await communityScope(userId)
  if (memberIds.length < 2) return none
  const members = await prisma.user.findMany({
    where: { id: { in: memberIds } },
    select: { id: true, createdAt: true, timeZone: true },
  })
  const yesterday = addDaysYmdSafe(today, -1)
  const board = await loadCommunityStandings(members, COMMUNITY_START, yesterday, today)
  let dayWins = 0
  for (const [day, ranks] of Object.entries(board.daily)) {
    if (day >= today || Object.keys(ranks).length < 2) continue
    if (ranks[userId]?.rank === 1) dayWins++
  }
  let weekWins = 0
  let podiumWeeks = 0
  for (const [monday, ranks] of Object.entries(board.weeks)) {
    if (addDaysYmdSafe(monday, 6) >= today) continue
    const size = Object.keys(ranks).length
    const rank = ranks[userId]?.rank
    if (rank == null) continue
    if (rank === 1 && size >= 2) weekWins++
    if (rank <= 3 && size >= 3) podiumWeeks++
  }
  return { dayWins, weekWins, podiumWeeks }
}

/**
 * Works out the profile's trophies, records any newly earned (a trophy once earned stays earned),
 * and answers the whole case: every trophy's state and the showcase.
 */
export async function syncTrophyCase(userId: string): Promise<TrophyCase> {
  const [facts, stored] = await Promise.all([
    loadTrophyFacts(userId),
    prisma.trophyAward.findMany({ where: { userId } }),
  ])
  const have = new Set(stored.map((award) => award.trophyId))
  const reached = evaluateTrophies(facts)
  const fresh = reached.filter((trophy) => trophy.reached && !have.has(trophy.id))
  if (fresh.length) {
    // One at a time: SQLite has no skipDuplicates, and two loads at once must not both fail.
    for (const trophy of fresh) {
      await prisma.trophyAward.upsert({
        where: { userId_trophyId: { userId, trophyId: trophy.id } },
        create: { userId, trophyId: trophy.id },
        update: {},
      })
    }
  }
  const awards = fresh.length ? await prisma.trophyAward.findMany({ where: { userId } }) : stored
  return caseFrom(awards, new Map(reached.map((trophy) => [trophy.id, trophy])))
}

type AwardRow = { trophyId: string; earnedAt: Date; seenAt: Date | null; showcaseSlot: number | null }

function caseFrom(awards: AwardRow[], progress: Map<string, { current: number; target: number }>): TrophyCase {
  const byId = new Map(awards.map((award) => [award.trophyId, award]))
  const showcase = resolveShowcase(
    awards.map((award) => ({ ...award, earnedAt: award.earnedAt.toISOString() })),
  )
  return {
    trophies: trophiesInCaseOrder().map((trophy) => {
      const award = byId.get(trophy.id)
      const reached = progress.get(trophy.id)
      return {
        id: trophy.id,
        earned: award != null,
        earnedAt: award?.earnedAt.toISOString() ?? null,
        isNew: award != null && award.seenAt == null,
        current: award ? trophy.target : (reached?.current ?? 0),
        target: trophy.target,
      }
    }),
    showcase: showcase.ids,
    showcasePinned: showcase.pinned,
  }
}

/** Pins `ids` (earned ones, at most three, in order) to the showcase; the rest come off it. */
export async function setShowcase(userId: string, requested: unknown): Promise<string[] | null> {
  const awards = await prisma.trophyAward.findMany({ where: { userId }, select: { trophyId: true } })
  const ids = sanitizeShowcase(requested, new Set(awards.map((award) => award.trophyId)))
  if (ids == null) return null
  await prisma.$transaction([
    prisma.trophyAward.updateMany({ where: { userId, showcaseSlot: { not: null } }, data: { showcaseSlot: null } }),
    ...ids.map((trophyId, slot) =>
      prisma.trophyAward.update({ where: { userId_trophyId: { userId, trophyId } }, data: { showcaseSlot: slot } }),
    ),
  ])
  return ids.slice(0, SHOWCASE_SIZE)
}

/** Marks earned trophies as opened, so they stop showing as new. */
export async function markTrophiesSeen(userId: string, ids: unknown): Promise<void> {
  if (!Array.isArray(ids)) return
  const trophyIds = ids.filter((id): id is string => typeof id === "string").slice(0, 100)
  if (!trophyIds.length) return
  await prisma.trophyAward.updateMany({
    where: { userId, trophyId: { in: trophyIds }, seenAt: null },
    data: { seenAt: new Date() },
  })
}
