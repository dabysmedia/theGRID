import "server-only"

import { prisma } from "@/lib/prisma"
import { parseYyyyMmDdToStoredDate, utcCalendarDayRangeInclusive } from "@/lib/dateStorage"
import {
  addDaysToYmd,
  DEFAULT_STEPS_TIMEZONE,
  getStepsDayRange,
  resolveStepsTimezone,
  stepsDayKey,
} from "@/lib/steps-day"
import { WHOOP_API } from "@/lib/whoop/config"
import {
  mapWhoopRecoveries,
  mapWhoopSleep,
  mapWhoopWorkout,
  WHOOP_SOURCE,
  type MappedWhoopSleep,
  type MappedWhoopVitals,
  type MappedWhoopWorkout,
  type WhoopRecovery,
  type WhoopSleep,
  type WhoopWorkout,
} from "@/lib/whoop/records"
import { getValidWhoopAccessToken, WhoopAuthError } from "@/lib/whoop/tokens"

/** Whoop's collection endpoints cap `limit` at 25. */
const PAGE_SIZE = 25
/** Hard stop so a misbehaving API can't loop forever (25 × 40 = 1000 records per collection). */
const MAX_PAGES = 40
/**
 * Fetch this much earlier than the first tracking day: a sleep filed on day N
 * (by its wake-up) usually started the evening before, and Whoop filters
 * collections by record start.
 */
const FETCH_LEAD_MS = 36 * 3600 * 1000

export type WhoopSyncResult = {
  recoveriesFetched: number
  sleepsFetched: number
  workoutsFetched: number
  vitalsUpserted: number
  sleepUpserted: number
  cardioUpserted: number
  workoutsUpserted: number
  removed: number
  skippedTypes: Record<string, number>
  rangeStart: string
  rangeEnd: string
}

async function fetchCollection<T>(
  token: string,
  path: string,
  start: Date,
  end: Date,
): Promise<T[]> {
  const all: T[] = []
  let nextToken: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${WHOOP_API}${path}`)
    url.searchParams.set("limit", String(PAGE_SIZE))
    url.searchParams.set("start", start.toISOString())
    url.searchParams.set("end", end.toISOString())
    if (nextToken) url.searchParams.set("nextToken", nextToken)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (res.status === 401) {
      throw new WhoopAuthError("Whoop rejected the access token. Reconnect Whoop.")
    }
    if (res.status === 403) {
      throw new WhoopAuthError("Whoop denied access to some data. Reconnect Whoop and allow every permission.")
    }
    if (res.status === 429) {
      throw new Error("Whoop rate limit reached. Sync will retry automatically.")
    }
    if (!res.ok) throw new Error(`Whoop ${path} request failed (HTTP ${res.status}).`)
    const body = (await res.json().catch(() => null)) as { records?: unknown; next_token?: unknown } | null
    if (!body || !Array.isArray(body.records)) {
      throw new Error("Whoop returned an unexpected data format.")
    }
    all.push(...(body.records as T[]))
    const next = typeof body.next_token === "string" && body.next_token ? body.next_token : null
    if (!next || next === nextToken) return all
    nextToken = next
  }
  return all
}

/**
 * Pulls the member's Whoop recovery (HRV + resting HR), sleep and workouts for
 * the last `days` tracking days and lands them in VitalDailyEntry, SleepEntry
 * and CardioEntry / WorkoutEntry rows keyed by `whoop:*` external ids, so
 * re-syncs update in place and never double count.
 */
export async function syncWhoopForUser(
  userId: string,
  opts?: { days?: number },
): Promise<WhoopSyncResult> {
  const days = Math.min(Math.max(Math.round(opts?.days ?? 30) || 30, 1), 90)
  const link = await prisma.whoopConnection.findUnique({
    where: { userId },
    select: { id: true, user: { select: { timeZone: true } } },
  })
  if (!link) throw new WhoopAuthError("Whoop is not connected.")

  const tz = resolveStepsTimezone(link.user.timeZone ?? DEFAULT_STEPS_TIMEZONE)
  const now = new Date()
  const endKey = stepsDayKey(now, tz)
  const startKey = addDaysToYmd(endKey, -(days - 1))
  const windowStart = getStepsDayRange(startKey, tz).start
  const fetchStart = new Date(windowStart.getTime() - FETCH_LEAD_MS)
  const fetchEnd = new Date(now.getTime() + 60_000)

  const token = await getValidWhoopAccessToken(userId)
  // Sequential, not parallel: Whoop's per-minute rate limit is shared across members.
  const sleeps = await fetchCollection<WhoopSleep>(token, "/activity/sleep", fetchStart, fetchEnd)
  const recoveries = await fetchCollection<WhoopRecovery>(token, "/recovery", fetchStart, fetchEnd)
  const rawWorkouts = await fetchCollection<WhoopWorkout>(token, "/activity/workout", fetchStart, fetchEnd)

  const inWindow = (dateYmd: string) => dateYmd >= startKey && dateYmd <= endKey

  const sleepEndById = new Map<string, Date>()
  const sleepRows = new Map<string, MappedWhoopSleep>()
  for (const s of sleeps) {
    const mapped = mapWhoopSleep(s, tz)
    if (!mapped) continue
    sleepEndById.set(s.id, mapped.data.wakeTime)
    if (inWindow(mapped.dateYmd)) sleepRows.set(mapped.externalId, mapped)
  }

  const vitalRows = new Map<string, MappedWhoopVitals>()
  for (const v of mapWhoopRecoveries(recoveries, sleepEndById, tz)) {
    if (inWindow(v.dateYmd)) vitalRows.set(v.externalId, v)
  }

  const skippedTypes: Record<string, number> = {}
  type Cardio = Extract<MappedWhoopWorkout, { kind: "cardio" }>
  type Workout = Extract<MappedWhoopWorkout, { kind: "workout" }>
  const cardio = new Map<string, Cardio>()
  const workouts = new Map<string, Workout>()
  for (const w of rawWorkouts) {
    const mapped = mapWhoopWorkout(w, tz)
    if (mapped.kind === "skip") {
      if (mapped.reason === "type") skippedTypes[mapped.sport] = (skippedTypes[mapped.sport] ?? 0) + 1
      continue
    }
    if (!inWindow(mapped.dateYmd)) continue
    // Map by external id: overlapping pages can repeat a record.
    if (mapped.kind === "cardio") cardio.set(mapped.externalId, mapped)
    else workouts.set(mapped.externalId, mapped)
  }

  let vitalsUpserted = 0
  let sleepUpserted = 0
  let cardioUpserted = 0
  let workoutsUpserted = 0
  let removed = 0

  await prisma.$transaction(
    async (tx) => {
      // The profile may have disconnected while we were talking to Whoop.
      if (!(await tx.whoopConnection.findFirst({ where: { id: link.id }, select: { id: true } }))) {
        throw new WhoopAuthError("Whoop was disconnected during sync.")
      }
      const unique = (externalId: string) => ({ userId_externalId: { userId, externalId } })

      for (const [externalId, item] of vitalRows) {
        const data = { ...item.data, date: parseYyyyMmDdToStoredDate(item.dateYmd) }
        await tx.vitalDailyEntry.upsert({
          where: unique(externalId),
          create: { ...data, userId, source: WHOOP_SOURCE, externalId },
          update: data,
        })
        vitalsUpserted++
      }

      for (const [externalId, item] of sleepRows) {
        const data = { ...item.data, date: parseYyyyMmDdToStoredDate(item.dateYmd) }
        await tx.sleepEntry.upsert({
          where: unique(externalId),
          create: { ...data, userId, source: WHOOP_SOURCE, externalId },
          update: data,
        })
        sleepUpserted++
      }

      for (const [externalId, item] of cardio) {
        const existing = await tx.cardioEntry.findUnique({
          where: unique(externalId),
          select: { id: true, deletedAt: true },
        })
        // Sessions the member deleted in theGRID stay tombstoned.
        if (existing?.deletedAt) continue
        const data = {
          ...item.data,
          date: parseYyyyMmDdToStoredDate(item.dateYmd),
          googleType: null,
          source: WHOOP_SOURCE,
        }
        if (existing) await tx.cardioEntry.update({ where: { id: existing.id }, data })
        else await tx.cardioEntry.create({ data: { ...data, userId, externalId } })
        cardioUpserted++
      }

      for (const [externalId, item] of workouts) {
        const data = { ...item.data, date: parseYyyyMmDdToStoredDate(item.dateYmd) }
        await tx.workoutEntry.upsert({
          where: unique(externalId),
          create: { ...data, userId, source: WHOOP_SOURCE, externalId },
          update: data,
        })
        workoutsUpserted++
      }

      // Records deleted on Whoop (or re-typed / re-filed onto another day) disappear
      // from this window's synced rows. Manual and other-source rows are untouched.
      const windowDates = utcCalendarDayRangeInclusive(startKey, endKey)
      const staleVitals = await tx.vitalDailyEntry.findMany({
        where: { userId, source: WHOOP_SOURCE, date: windowDates },
        select: { id: true, externalId: true },
      })
      for (const row of staleVitals) {
        if (row.externalId && !vitalRows.has(row.externalId)) {
          await tx.vitalDailyEntry.delete({ where: { id: row.id } })
          removed++
        }
      }
      const staleSleep = await tx.sleepEntry.findMany({
        where: { userId, source: WHOOP_SOURCE, wakeTime: { gte: windowStart } },
        select: { id: true, externalId: true },
      })
      for (const row of staleSleep) {
        if (row.externalId && !sleepRows.has(row.externalId)) {
          await tx.sleepEntry.delete({ where: { id: row.id } })
          removed++
        }
      }
      const staleCardio = await tx.cardioEntry.findMany({
        where: { userId, source: WHOOP_SOURCE, startTime: { gte: windowStart } },
        select: { id: true, externalId: true },
      })
      for (const row of staleCardio) {
        if (row.externalId && !cardio.has(row.externalId)) {
          await tx.cardioEntry.delete({ where: { id: row.id } })
          removed++
        }
      }
      const staleWorkouts = await tx.workoutEntry.findMany({
        where: { userId, source: WHOOP_SOURCE, date: { gte: parseYyyyMmDdToStoredDate(startKey) } },
        select: { id: true, externalId: true },
      })
      for (const row of staleWorkouts) {
        if (row.externalId && !workouts.has(row.externalId)) {
          await tx.workoutEntry.delete({ where: { id: row.id } })
          removed++
        }
      }

      await tx.whoopConnection.update({
        where: { id: link.id },
        data: { lastSyncAt: new Date(), lastSyncError: null },
      })
    },
    { timeout: 30_000 },
  )

  return {
    recoveriesFetched: recoveries.length,
    sleepsFetched: sleeps.length,
    workoutsFetched: rawWorkouts.length,
    vitalsUpserted,
    sleepUpserted,
    cardioUpserted,
    workoutsUpserted,
    removed,
    skippedTypes,
    rangeStart: startKey,
    rangeEnd: endKey,
  }
}

export async function recordWhoopSyncError(userId: string, error: unknown): Promise<string> {
  const message = error instanceof Error ? error.message : "Whoop sync failed."
  await prisma.whoopConnection
    .updateMany({ where: { userId }, data: { lastSyncError: message } })
    .catch(() => {})
  return message
}

/** Background sync for every connected profile (scheduler + cron). */
export async function syncWhoopForAllUsers(opts?: { days?: number }) {
  const connections = await prisma.whoopConnection.findMany({ select: { userId: true } })
  let ok = 0
  let failed = 0
  const results: Array<{ userId: string; ok: boolean; error?: string }> = []
  for (const { userId } of connections) {
    try {
      await syncWhoopForUser(userId, opts)
      results.push({ userId, ok: true })
      ok++
    } catch (e) {
      results.push({ userId, ok: false, error: await recordWhoopSyncError(userId, e) })
      failed++
    }
  }
  return { users: connections.length, ok, failed, results }
}
