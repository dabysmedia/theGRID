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
import { DEFAULT_WEIGHT_UNIT } from "@/lib/units"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"
import { WHOOP_API } from "@/lib/whoop/config"
import {
  mapWhoopCycles,
  mapWhoopRecoveries,
  mapWhoopSleep,
  mapWhoopWorkout,
  mergeWhoopVitals,
  normalizeWhoopSport,
  WHOOP_SOURCE,
  whoopRecoveryWakeTime,
  whoopWeightExternalId,
  whoopWeightValue,
  type MappedWhoopSleep,
  type MappedWhoopVitals,
  type MappedWhoopWorkout,
  type WhoopBodyMeasurement,
  type WhoopCycle,
  type WhoopRecovery,
  type WhoopSleep,
  type WhoopWorkout,
} from "@/lib/whoop/records"
import { getValidWhoopAccessToken, WhoopAuthError } from "@/lib/whoop/tokens"
import { isPlausibleWeighIn } from "@/lib/entry-limits"
import { syncGuardKey, tryBeginSync, wearableSyncGuard } from "@/lib/wearables/sync-guard"

/** Default window for background / manual syncs. */
export const WHOOP_DEFAULT_SYNC_DAYS = 30
/** History pulled on connect (and the most any single sync may request). */
export const WHOOP_BACKFILL_DAYS = 365

/** Whoop's collection endpoints cap `limit` at 25. */
const PAGE_SIZE = 25
/**
 * Hard stop so a misbehaving API can't loop forever (25 × 120 = 3000 records per
 * collection) — comfortably above a year of sleeps incl. naps, cycles or workouts.
 */
const MAX_PAGES = 120
/** Whoop rate-limits per minute; wait out a 429 this many times before giving up. */
const MAX_RATE_LIMIT_RETRIES = 2
const MAX_RETRY_WAIT_MS = 30_000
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
  cyclesFetched: number
  vitalsUpserted: number
  sleepUpserted: number
  cardioUpserted: number
  workoutsUpserted: number
  weightUpserted: number
  removed: number
  /** Unrecognised Whoop sports that landed as a generic workout, by sport. */
  genericSports: Record<string, number>
  /** Cardio sessions shorter than MIN_CARDIO_SESSION_MINUTES, by sport (the only workouts not imported). */
  skippedShort: Record<string, number>
  /** Kept for older clients; nothing is skipped by type any more. */
  skippedTypes: Record<string, number>
  rangeStart: string
  rangeEnd: string
}

const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** GET with Whoop auth; waits out a 429 (honouring Retry-After) a couple of times. */
async function whoopGet(token: string, url: URL): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (res.status !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) return res
    const retryAfter = Number(res.headers.get("retry-after"))
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5_000 * (attempt + 1)
    await sleepMs(Math.min(wait, MAX_RETRY_WAIT_MS))
  }
}

/**
 * Pages through a Whoop collection. `optional` collections (scopes the member may
 * have unticked, e.g. read:cycles) come back empty on 403 instead of failing the sync.
 */
async function fetchCollection<T>(
  token: string,
  path: string,
  start: Date,
  end: Date,
  opts?: { optional?: boolean },
): Promise<T[]> {
  const all: T[] = []
  let nextToken: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(`${WHOOP_API}${path}`)
    url.searchParams.set("limit", String(PAGE_SIZE))
    url.searchParams.set("start", start.toISOString())
    url.searchParams.set("end", end.toISOString())
    if (nextToken) url.searchParams.set("nextToken", nextToken)
    const res = await whoopGet(token, url)
    if (res.status === 401) {
      throw new WhoopAuthError("Whoop rejected the access token. Reconnect Whoop.")
    }
    if (res.status === 403 && opts?.optional) return all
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
 * The member's Whoop body measurement, or null when it's unavailable (scope not
 * granted, nothing set). Never fails the sync: weight is a nice-to-have.
 */
async function fetchBodyMeasurement(token: string): Promise<WhoopBodyMeasurement | null> {
  try {
    const res = await whoopGet(token, new URL(`${WHOOP_API}/user/measurement/body`))
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as WhoopBodyMeasurement | null
    return body && typeof body === "object" ? body : null
  } catch {
    return null
  }
}

/**
 * Pulls the member's Whoop recovery (HRV + resting HR), cycles (day heart-rate
 * avg/max), sleep, workouts and body weight for the last `days` tracking days and
 * lands them in VitalDailyEntry, SleepEntry, CardioEntry / WorkoutEntry and
 * bodyweight LongGoalEntry rows keyed by `whoop:*` external ids, so re-syncs
 * update in place and never double count.
 *
 * Not imported because theGRID has no column for them: recovery SpO2 and skin
 * temperature, sleep respiratory rate, workout max HR / strain / zone durations,
 * cycle strain and kilojoules, and workout calories/HR on WorkoutEntry rows.
 * Whoop's API exposes no step count.
 */
export async function syncWhoopForUser(
  userId: string,
  opts?: { days?: number },
): Promise<WhoopSyncResult> {
  const days = Math.min(
    Math.max(Math.round(opts?.days ?? WHOOP_DEFAULT_SYNC_DAYS) || WHOOP_DEFAULT_SYNC_DAYS, 1),
    WHOOP_BACKFILL_DAYS,
  )
  const link = await prisma.whoopConnection.findUnique({
    where: { userId },
    select: { id: true, user: { select: { timeZone: true, vacationResumeDate: true } } },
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
  const cycles = await fetchCollection<WhoopCycle>(token, "/cycle", fetchStart, fetchEnd, { optional: true })
  const body = await fetchBodyMeasurement(token)

  const inWindow = (dateYmd: string) => dateYmd >= startKey && dateYmd <= endKey

  // Naps and main sleeps are separate rows (own whoop:sleep:<id> keys), so a nap
  // never replaces the night; readers pick the day's primary sleep as the longest
  // (pickPrimarySleepEntry) and add naps to the day's total.
  const sleepEndById = new Map<string, Date>()
  const wakeByCycleId = new Map<string, Date>()
  const sleepRows = new Map<string, MappedWhoopSleep>()
  for (const s of sleeps) {
    const mapped = mapWhoopSleep(s, tz)
    if (!mapped) continue
    sleepEndById.set(s.id, mapped.data.wakeTime)
    if (!s.nap && s.cycle_id != null) wakeByCycleId.set(String(s.cycle_id), mapped.data.wakeTime)
    if (inWindow(mapped.dateYmd)) sleepRows.set(mapped.externalId, mapped)
  }
  // A recovery's cycle lands on the recovery's day. Its scored sleep is the best
  // anchor; with that sleep missing, the recovery's own timestamp still anchors
  // the cycle unless a main sleep already did.
  for (const r of recoveries) {
    if (r.cycle_id == null) continue
    const cycleId = String(r.cycle_id)
    const sleepWake = r.sleep_id ? sleepEndById.get(r.sleep_id) : undefined
    if (sleepWake) wakeByCycleId.set(cycleId, sleepWake)
    else if (!wakeByCycleId.has(cycleId)) {
      const wake = whoopRecoveryWakeTime(r, sleepEndById)
      if (wake) wakeByCycleId.set(cycleId, wake)
    }
  }

  const vitalRows = new Map<string, MappedWhoopVitals>()
  for (const v of mergeWhoopVitals(
    mapWhoopRecoveries(recoveries, sleepEndById, tz),
    mapWhoopCycles(cycles, wakeByCycleId, tz),
  )) {
    if (inWindow(v.dateYmd)) vitalRows.set(v.externalId, v)
  }

  const genericSports: Record<string, number> = {}
  const skippedShort: Record<string, number> = {}
  type Cardio = Extract<MappedWhoopWorkout, { kind: "cardio" }>
  type Workout = Extract<MappedWhoopWorkout, { kind: "workout" }>
  const cardio = new Map<string, Cardio>()
  const workouts = new Map<string, Workout>()
  for (const w of rawWorkouts) {
    const mapped = mapWhoopWorkout(w, tz)
    if (mapped.kind === "skip") {
      if (mapped.reason === "short") skippedShort[mapped.sport] = (skippedShort[mapped.sport] ?? 0) + 1
      continue
    }
    if (!inWindow(mapped.dateYmd)) continue
    if (mapped.kind === "workout" && mapped.generic) {
      const sport = normalizeWhoopSport(w.sport_name) || "unknown"
      genericSports[sport] = (genericSports[sport] ?? 0) + 1
    }
    // Map by external id: overlapping pages can repeat a record.
    if (mapped.kind === "cardio") cardio.set(mapped.externalId, mapped)
    else workouts.set(mapped.externalId, mapped)
  }

  let vitalsUpserted = 0
  let sleepUpserted = 0
  let cardioUpserted = 0
  let workoutsUpserted = 0
  let weightUpserted = 0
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

      // Whoop only has the member's current profile weight (no history), so it lands
      // on today's tracking day — and only when it differs from the last Whoop
      // weight, so an unchanged setting doesn't fake a daily weigh-in. A weigh-in
      // the member logged today (or one from another source) always wins.
      if (body?.weight_kilogram != null && !isVacationBlockingCalendarDay(link.user.vacationResumeDate, endKey)) {
        const goal =
          (await tx.longGoal.findFirst({ where: { category: "bodyweight", userId } })) ??
          (await tx.longGoal.create({
            data: {
              name: "Bodyweight",
              category: "bodyweight",
              target: 0,
              unit: DEFAULT_WEIGHT_UNIT,
              direction: "down",
              active: true,
              userId,
            },
          }))
        const value = whoopWeightValue(body, goal.unit)
        if (value != null && isPlausibleWeighIn(value, goal.unit)) {
          const date = parseYyyyMmDdToStoredDate(endKey)
          const today = await tx.longGoalEntry.findFirst({ where: { goalId: goal.id, date } })
          if (today?.source === WHOOP_SOURCE) {
            if (today.value !== value) {
              await tx.longGoalEntry.update({ where: { id: today.id }, data: { value } })
              weightUpserted++
            }
          } else if (!today) {
            const lastWhoop = await tx.longGoalEntry.findFirst({
              where: { goalId: goal.id, source: WHOOP_SOURCE },
              orderBy: { date: "desc" },
              select: { value: true },
            })
            if (lastWhoop?.value !== value) {
              await tx.longGoalEntry.create({
                data: {
                  goalId: goal.id,
                  date,
                  value,
                  notes: "Synced from Whoop",
                  source: WHOOP_SOURCE,
                  externalId: whoopWeightExternalId(endKey),
                },
              })
              weightUpserted++
            }
          }
        }
      }

      await tx.whoopConnection.update({
        where: { id: link.id },
        data: { lastSyncAt: new Date(), lastSyncError: null },
      })
    },
    // A 365-day backfill writes a few thousand rows.
    { timeout: 120_000 },
  )

  return {
    recoveriesFetched: recoveries.length,
    sleepsFetched: sleeps.length,
    workoutsFetched: rawWorkouts.length,
    cyclesFetched: cycles.length,
    vitalsUpserted,
    sleepUpserted,
    cardioUpserted,
    workoutsUpserted,
    weightUpserted,
    removed,
    genericSports,
    skippedShort,
    skippedTypes: {},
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

/**
 * Background sync for every connected profile (scheduler + cron). A profile
 * whose Whoop sync is already running (a manual sync) is skipped.
 */
export async function syncWhoopForAllUsers(opts?: { days?: number }) {
  const connections = await prisma.whoopConnection.findMany({ select: { userId: true } })
  const guard = wearableSyncGuard()
  let ok = 0
  let failed = 0
  let skipped = 0
  const results: Array<{ userId: string; ok: boolean; error?: string }> = []
  for (const { userId } of connections) {
    const release = tryBeginSync(guard, syncGuardKey("whoop", userId))
    if (!release) {
      skipped++
      continue
    }
    try {
      await syncWhoopForUser(userId, opts)
      results.push({ userId, ok: true })
      ok++
    } catch (e) {
      results.push({ userId, ok: false, error: await recordWhoopSyncError(userId, e) })
      failed++
    } finally {
      release()
    }
  }
  return { users: connections.length, ok, failed, skipped, results }
}
