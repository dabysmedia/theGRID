import "server-only"

import { prisma } from "@/lib/prisma"
import { parseYyyyMmDdToStoredDate } from "@/lib/dateStorage"
import {
  addDaysToYmd,
  DEFAULT_STEPS_TIMEZONE,
  getStepsDayRange,
  resolveStepsTimezone,
  stepsDayKey,
} from "@/lib/steps-day"
import { STRAVA_API } from "@/lib/strava/config"
import {
  mapStravaActivity,
  STRAVA_SOURCE,
  type StravaActivity,
} from "@/lib/strava/activities"
import { getValidStravaAccessToken, StravaAuthError } from "@/lib/strava/tokens"
import { syncGuardKey, tryBeginSync, wearableSyncGuard } from "@/lib/wearables/sync-guard"

const PAGE_SIZE = 200
/** Hard stop so a misbehaving API can't loop forever (200 × 10 = 2000 activities). */
const MAX_PAGES = 10

export type StravaSyncResult = {
  activitiesFetched: number
  cardioUpserted: number
  workoutsUpserted: number
  removed: number
  skippedTypes: Record<string, number>
  rangeStart: string
  rangeEnd: string
}

async function fetchActivitiesSince(token: string, afterEpochSec: number): Promise<StravaActivity[]> {
  const all: StravaActivity[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = new URL(`${STRAVA_API}/athlete/activities`)
    url.searchParams.set("after", String(afterEpochSec))
    url.searchParams.set("per_page", String(PAGE_SIZE))
    url.searchParams.set("page", String(page))
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (res.status === 401) {
      throw new StravaAuthError("Strava rejected the access token. Reconnect Strava.")
    }
    if (res.status === 429) {
      throw new Error("Strava rate limit reached. Sync will retry automatically.")
    }
    if (!res.ok) throw new Error(`Strava activities request failed (HTTP ${res.status}).`)
    const batch = (await res.json().catch(() => null)) as unknown
    if (!Array.isArray(batch)) throw new Error("Strava returned an unexpected activities format.")
    all.push(...(batch as StravaActivity[]))
    if (batch.length < PAGE_SIZE) return all
  }
  return all
}

/**
 * Pulls the member's Strava activities for the last `days` tracking days and
 * lands them as CardioEntry / WorkoutEntry rows keyed by `strava:activity:{id}`,
 * so re-syncs update in place and never double count.
 */
export async function syncStravaForUser(
  userId: string,
  opts?: { days?: number },
): Promise<StravaSyncResult> {
  const days = Math.min(Math.max(Math.round(opts?.days ?? 30) || 30, 1), 90)
  const link = await prisma.stravaConnection.findUnique({
    where: { userId },
    select: { id: true, user: { select: { timeZone: true } } },
  })
  if (!link) throw new StravaAuthError("Strava is not connected.")

  const tz = resolveStepsTimezone(link.user.timeZone ?? DEFAULT_STEPS_TIMEZONE)
  const endKey = stepsDayKey(new Date(), tz)
  const startKey = addDaysToYmd(endKey, -(days - 1))
  const windowStart = getStepsDayRange(startKey, tz).start

  const token = await getValidStravaAccessToken(userId)
  const activities = await fetchActivitiesSince(token, Math.floor(windowStart.getTime() / 1000))

  const skippedTypes: Record<string, number> = {}
  const cardio = new Map<string, Extract<ReturnType<typeof mapStravaActivity>, { kind: "cardio" }>>()
  const workouts = new Map<string, Extract<ReturnType<typeof mapStravaActivity>, { kind: "workout" }>>()
  for (const activity of activities) {
    const mapped = mapStravaActivity(activity, tz)
    if (mapped.kind === "skip") {
      if (mapped.reason === "type") {
        skippedTypes[mapped.sportType] = (skippedTypes[mapped.sportType] ?? 0) + 1
      }
      continue
    }
    if (mapped.dateYmd < startKey || mapped.dateYmd > endKey) continue
    // Map by external id: overlapping pages can repeat an activity.
    if (mapped.kind === "cardio") cardio.set(mapped.externalId, mapped)
    else workouts.set(mapped.externalId, mapped)
  }

  let cardioUpserted = 0
  let workoutsUpserted = 0
  let removed = 0

  await prisma.$transaction(
    async (tx) => {
      // The profile may have disconnected while we were talking to Strava.
      if (!(await tx.stravaConnection.findFirst({ where: { id: link.id }, select: { id: true } }))) {
        throw new StravaAuthError("Strava was disconnected during sync.")
      }

      for (const [externalId, item] of cardio) {
        const existing = await tx.cardioEntry.findUnique({
          where: { userId_externalId: { userId, externalId } },
          select: { id: true, deletedAt: true },
        })
        // Sessions the member deleted in theGRID stay tombstoned.
        if (existing?.deletedAt) continue
        const data = {
          ...item.data,
          date: parseYyyyMmDdToStoredDate(item.dateYmd),
          googleType: null,
          source: STRAVA_SOURCE,
        }
        if (existing) await tx.cardioEntry.update({ where: { id: existing.id }, data })
        else await tx.cardioEntry.create({ data: { ...data, userId, externalId } })
        cardioUpserted++
      }

      for (const [externalId, item] of workouts) {
        const data = { ...item.data, date: parseYyyyMmDdToStoredDate(item.dateYmd) }
        await tx.workoutEntry.upsert({
          where: { userId_externalId: { userId, externalId } },
          create: { ...data, userId, source: STRAVA_SOURCE, externalId },
          update: data,
        })
        workoutsUpserted++
      }

      // Activities deleted on Strava (or re-typed so they now land in the other
      // table) disappear from this window's synced rows. Manual rows are untouched.
      const staleCardio = await tx.cardioEntry.findMany({
        where: { userId, source: STRAVA_SOURCE, startTime: { gte: windowStart } },
        select: { id: true, externalId: true },
      })
      for (const row of staleCardio) {
        if (row.externalId && !cardio.has(row.externalId)) {
          await tx.cardioEntry.delete({ where: { id: row.id } })
          removed++
        }
      }
      const syncedWorkouts = await tx.workoutEntry.findMany({
        where: {
          userId,
          source: STRAVA_SOURCE,
          date: { gte: parseYyyyMmDdToStoredDate(startKey) },
        },
        select: { id: true, externalId: true },
      })
      for (const row of syncedWorkouts) {
        if (row.externalId && !workouts.has(row.externalId)) {
          await tx.workoutEntry.delete({ where: { id: row.id } })
          removed++
        }
      }

      await tx.stravaConnection.update({
        where: { id: link.id },
        data: { lastSyncAt: new Date(), lastSyncError: null },
      })
    },
    { timeout: 30_000 },
  )

  return {
    activitiesFetched: activities.length,
    cardioUpserted,
    workoutsUpserted,
    removed,
    skippedTypes,
    rangeStart: startKey,
    rangeEnd: endKey,
  }
}

export async function recordStravaSyncError(userId: string, error: unknown): Promise<string> {
  const message = error instanceof Error ? error.message : "Strava sync failed."
  await prisma.stravaConnection
    .updateMany({ where: { userId }, data: { lastSyncError: message } })
    .catch(() => {})
  return message
}

/**
 * Background sync for every connected profile (scheduler + cron). A profile
 * whose Strava sync is already running (a manual sync) is skipped.
 */
export async function syncStravaForAllUsers(opts?: { days?: number }) {
  const connections = await prisma.stravaConnection.findMany({ select: { userId: true } })
  const guard = wearableSyncGuard()
  let ok = 0
  let failed = 0
  let skipped = 0
  const results: Array<{ userId: string; ok: boolean; error?: string }> = []
  for (const { userId } of connections) {
    const release = tryBeginSync(guard, syncGuardKey("strava", userId))
    if (!release) {
      skipped++
      continue
    }
    try {
      await syncStravaForUser(userId, opts)
      results.push({ userId, ok: true })
      ok++
    } catch (e) {
      results.push({ userId, ok: false, error: await recordStravaSyncError(userId, e) })
      failed++
    } finally {
      release()
    }
  }
  return { users: connections.length, ok, failed, skipped, results }
}
