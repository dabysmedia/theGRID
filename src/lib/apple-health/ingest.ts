import "server-only"

import { prisma } from "@/lib/prisma"
import { parseYyyyMmDdToStoredDate } from "@/lib/dateStorage"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"
import { isPlausibleWeighIn } from "@/lib/entry-limits"
import { CARDIO_ACTIVITY_LABELS, MIN_CARDIO_SESSION_MINUTES } from "@/lib/cardio"
import { computeSleepEfficiency, deriveSleepScore } from "@/lib/sleep-score"
import {
  APPLE_HEALTH_SOURCE,
  addDays,
  appleHealthOwnership,
  cardioActivityForHealthKit,
  dedupeOverlappingWorkouts,
  kgToLbs,
  sleepSpansOverlap,
  type DirectConnections,
} from "@/lib/apple-health/policy"
import {
  APPLE_HEALTH_METRICS,
  type AppleHealthMetric,
  type AppleHealthMetricResult,
  type AppleHealthOwnership,
  type AppleHealthPayload,
  type AppleHealthStatus,
} from "@/lib/apple-health/types"

/**
 * Files one sync from the iPhone app. Every metric runs inside the payload's window only:
 *
 * - Metrics a direct connection owns (policy.ts): nothing is filed, and Apple Health rows already
 *   in the window for them are removed, so connecting Garmin later never leaves a double count.
 * - Steps: one row per tracking day (`apple-health:steps:<day>`), with the hourly split. Manual
 *   step logs stay separate and add on top, as they always have ("Log steps" is for steps the
 *   phone didn't see).
 * - Sleep: one row per night. A night the member logged by hand that overlaps it wins: the Apple
 *   night is not filed (and is removed if it was).
 * - Workouts: cardio sessions only (policy.ts), one per HealthKit workout. Deleting a synced
 *   session leaves a tombstone (deletedAt) that the sync never revives.
 * - Weight: the day's last weigh-in. Any other weigh-in that day (typed in, or from another
 *   source) wins, and an Apple weigh-in the member edited becomes theirs and is never overwritten.
 * - Heart rate: a daily row (resting, HRV, average, low, high) and 5-minute samples.
 *
 * Rows Health no longer reports inside the window (a workout deleted in Health) are removed.
 */

const SYNC_NOTE = "Synced from Apple Health"

type Range = { gte: Date; lte: Date }

function windowRange(p: AppleHealthPayload): Range {
  // Stored days are UTC noon; one day of slack past the end covers late-night timezone edges.
  return { gte: parseYyyyMmDdToStoredDate(p.windowStart), lte: parseYyyyMmDdToStoredDate(addDays(p.windowEnd, 1)) }
}

export async function directConnections(userId: string): Promise<DirectConnections> {
  const [garmin, googleHealth, whoop, strava] = await Promise.all([
    prisma.garminConnection.findUnique({ where: { userId }, select: { userId: true } }),
    prisma.googleHealthConnection.findUnique({ where: { userId }, select: { userId: true } }),
    prisma.whoopConnection.findUnique({ where: { userId }, select: { userId: true } }),
    prisma.stravaConnection.findUnique({ where: { userId }, select: { userId: true } }),
  ])
  return { garmin: !!garmin, googleHealth: !!googleHealth, whoop: !!whoop, strava: !!strava }
}

function emptyResult(ownership: AppleHealthOwnership, metric: AppleHealthMetric): AppleHealthMetricResult {
  return { imported: ownership[metric].imported, owner: ownership[metric].owner, written: 0, keptManual: 0 }
}

/** Removes what Apple Health filed for a metric inside the window. */
async function clearMetric(userId: string, metric: AppleHealthMetric, range: Range): Promise<void> {
  const where = { userId, source: APPLE_HEALTH_SOURCE, date: range }
  switch (metric) {
    case "steps":
      await prisma.stepEntry.deleteMany({ where })
      return
    case "sleep":
      await prisma.sleepEntry.deleteMany({ where })
      return
    case "workouts":
      await prisma.cardioEntry.deleteMany({ where })
      return
    case "weight":
      await prisma.longGoalEntry.deleteMany({
        where: { goal: { userId, category: "bodyweight" }, source: APPLE_HEALTH_SOURCE, date: range },
      })
      return
    case "heart":
      await prisma.vitalDailyEntry.deleteMany({ where })
      await prisma.heartRateSample.deleteMany({ where })
      return
  }
}

async function fileSteps(userId: string, p: AppleHealthPayload, range: Range, r: AppleHealthMetricResult) {
  const kept: string[] = []
  for (const row of p.steps ?? []) {
    const externalId = `${APPLE_HEALTH_SOURCE}:steps:${row.day}`
    const data = {
      date: parseYyyyMmDdToStoredDate(row.day),
      count: row.count,
      hourlyJson: row.hourly ? JSON.stringify(row.hourly) : null,
    }
    const existing = await prisma.stepEntry.findFirst({ where: { userId, externalId }, select: { id: true } })
    if (existing) await prisma.stepEntry.update({ where: { id: existing.id }, data })
    else await prisma.stepEntry.create({ data: { ...data, userId, source: APPLE_HEALTH_SOURCE, externalId } })
    kept.push(externalId)
    r.written++
  }
  await prisma.stepEntry.deleteMany({
    where: { userId, source: APPLE_HEALTH_SOURCE, date: range, externalId: { notIn: kept } },
  })
}

function stageMinutes(stages: { type: string; startTime: string; endTime: string }[], type: string): number | null {
  const ms = stages
    .filter((s) => s.type === type)
    .reduce((sum, s) => sum + Math.max(0, Date.parse(s.endTime) - Date.parse(s.startTime)), 0)
  return stages.length ? Math.round(ms / 60_000) : null
}

async function fileSleep(userId: string, p: AppleHealthPayload, range: Range, r: AppleHealthMetricResult) {
  const manual = await prisma.sleepEntry.findMany({
    where: { userId, source: null, date: { gte: parseYyyyMmDdToStoredDate(addDays(p.windowStart, -1)), lte: range.lte } },
    select: { bedtime: true, wakeTime: true },
  })
  const kept: string[] = []
  for (const night of p.sleep ?? []) {
    const externalId = `${APPLE_HEALTH_SOURCE}:sleep:${night.id}`
    const span = { bedtime: new Date(night.bedtime), wakeTime: new Date(night.wakeTime) }
    if (manual.some((m) => sleepSpansOverlap(m, span))) {
      // The member logged this night themselves: theirs wins (the stale sweep below removes ours).
      r.keptManual++
      continue
    }
    const stages = night.stages ?? []
    const remMinutes = stageMinutes(stages, "REM")
    const lightMinutes = stageMinutes(stages, "LIGHT")
    const deepMinutes = stageMinutes(stages, "DEEP")
    const awakeMinutes = stageMinutes(stages, "AWAKE")
    const efficiency = night.asleepMinutes > 0 ? computeSleepEfficiency(night.asleepMinutes, night.inBedMinutes) : null
    const score = deriveSleepScore({ efficiency, remMinutes, lightMinutes, deepMinutes, awakeMinutes })
    const data = {
      date: parseYyyyMmDdToStoredDate(night.day),
      bedtime: span.bedtime,
      wakeTime: span.wakeTime,
      quality: score != null ? Math.max(1, Math.min(5, Math.round(score / 20))) : 3,
      score,
      remMinutes,
      lightMinutes,
      deepMinutes,
      awakeMinutes,
      minutesAsleep: night.asleepMinutes,
      minutesInSleepPeriod: night.inBedMinutes,
      efficiency,
      stagesJson: JSON.stringify(stages),
      notes: SYNC_NOTE,
    }
    const existing = await prisma.sleepEntry.findFirst({ where: { userId, externalId }, select: { id: true } })
    if (existing) await prisma.sleepEntry.update({ where: { id: existing.id }, data })
    else await prisma.sleepEntry.create({ data: { ...data, userId, source: APPLE_HEALTH_SOURCE, externalId } })
    kept.push(externalId)
    r.written++
  }
  await prisma.sleepEntry.deleteMany({
    where: { userId, source: APPLE_HEALTH_SOURCE, date: range, externalId: { notIn: kept } },
  })
}

async function fileWorkouts(userId: string, p: AppleHealthPayload, range: Range, r: AppleHealthMetricResult) {
  const kept: string[] = []
  for (const w of dedupeOverlappingWorkouts(p.workouts ?? [])) {
    const activity = cardioActivityForHealthKit(w.activity)
    if (!activity || w.minutes < MIN_CARDIO_SESSION_MINUTES) continue
    const externalId = `${APPLE_HEALTH_SOURCE}:cardio:${w.id}`
    const existing = await prisma.cardioEntry.findFirst({
      where: { userId, externalId },
      select: { id: true, deletedAt: true },
    })
    kept.push(externalId)
    if (existing?.deletedAt) {
      // Deleted by the member: stays deleted.
      r.keptManual++
      continue
    }
    const data = {
      date: parseYyyyMmDdToStoredDate(w.day),
      startTime: new Date(w.start),
      endTime: new Date(w.end),
      activityType: activity,
      displayName: CARDIO_ACTIVITY_LABELS[activity],
      minutes: Math.round(w.minutes * 10) / 10,
      calories: w.calories != null ? Math.round(w.calories) : null,
      distanceMeters: w.distanceMeters ?? null,
      avgHeartRate: w.avgHeartRate != null ? Math.round(w.avgHeartRate) : null,
      notes: w.sourceName ? `${SYNC_NOTE} (${w.sourceName})` : SYNC_NOTE,
    }
    if (existing) await prisma.cardioEntry.update({ where: { id: existing.id }, data })
    else await prisma.cardioEntry.create({ data: { ...data, userId, source: APPLE_HEALTH_SOURCE, externalId } })
    r.written++
  }
  await prisma.cardioEntry.deleteMany({
    where: { userId, source: APPLE_HEALTH_SOURCE, date: range, externalId: { notIn: kept } },
  })
}

async function fileWeight(userId: string, p: AppleHealthPayload, range: Range, r: AppleHealthMetricResult) {
  // The day's last weigh-in.
  const byDay = new Map<string, { kg: number; time: string }>()
  for (const w of p.weight ?? []) {
    const prev = byDay.get(w.day)
    if (!prev || w.time > prev.time) byDay.set(w.day, w)
  }
  let goal = await prisma.longGoal.findFirst({ where: { category: "bodyweight", userId } })
  if (!goal && byDay.size === 0) return
  goal ??= await prisma.longGoal.create({
    data: { name: "Bodyweight", category: "bodyweight", target: 0, unit: "lbs", direction: "down", active: true, userId },
  })
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { vacationResumeDate: true } })
  const kept: string[] = []
  for (const [day, w] of byDay) {
    const externalId = `${APPLE_HEALTH_SOURCE}:weight:${day}`
    kept.push(externalId)
    if (isVacationBlockingCalendarDay(user?.vacationResumeDate ?? null, day)) continue
    const value = kgToLbs(w.kg)
    if (!isPlausibleWeighIn(value)) continue
    const date = parseYyyyMmDdToStoredDate(day)
    const sameDay = await prisma.longGoalEntry.findMany({
      where: { goalId: goal.id, date },
      select: { id: true, source: true, externalId: true },
    })
    const ours = sameDay.find((e) => e.externalId === externalId)
    // Typed in, edited by hand (ours, turned manual), or from another source: theirs wins.
    if (sameDay.some((e) => e !== ours) || (ours && ours.source !== APPLE_HEALTH_SOURCE)) {
      r.keptManual++
      continue
    }
    if (ours) await prisma.longGoalEntry.update({ where: { id: ours.id }, data: { value } })
    else {
      await prisma.longGoalEntry.create({
        data: { goalId: goal.id, date, value, notes: SYNC_NOTE, source: APPLE_HEALTH_SOURCE, externalId },
      })
    }
    r.written++
  }
  await prisma.longGoalEntry.deleteMany({
    where: { goalId: goal.id, source: APPLE_HEALTH_SOURCE, date: range, externalId: { notIn: kept } },
  })
}

async function fileHeart(userId: string, p: AppleHealthPayload, r: AppleHealthMetricResult) {
  for (const d of p.heartDays ?? []) {
    const externalId = `${APPLE_HEALTH_SOURCE}:vitals:${d.day}`
    const data = {
      date: parseYyyyMmDdToStoredDate(d.day),
      restingHeartRate: d.restingHeartRate != null ? Math.round(d.restingHeartRate) : null,
      hrvMs: d.hrvMs ?? null,
      hrAvg: d.avg != null ? Math.round(d.avg) : null,
      hrMin: d.min != null ? Math.round(d.min) : null,
      hrMax: d.max != null ? Math.round(d.max) : null,
    }
    const existing = await prisma.vitalDailyEntry.findFirst({ where: { userId, externalId }, select: { id: true } })
    if (existing) await prisma.vitalDailyEntry.update({ where: { id: existing.id }, data })
    else await prisma.vitalDailyEntry.create({ data: { ...data, userId, source: APPLE_HEALTH_SOURCE, externalId } })
    r.written++
  }
  // Samples: the days sent are replaced whole, as Google Health does.
  const samples = p.heartSamples ?? []
  const days = [...new Set(samples.map((s) => s.day))]
  if (days.length) {
    await prisma.heartRateSample.deleteMany({
      where: { userId, source: APPLE_HEALTH_SOURCE, date: { in: days.map(parseYyyyMmDdToStoredDate) } },
    })
    const seen = new Set<string>()
    const rows = samples
      .filter((s) => !seen.has(s.time) && seen.add(s.time))
      .map((s) => ({
        userId,
        date: parseYyyyMmDdToStoredDate(s.day),
        time: new Date(s.time),
        bpm: s.bpm,
        source: APPLE_HEALTH_SOURCE,
        externalId: `${APPLE_HEALTH_SOURCE}:hr-sample:${s.time}`,
      }))
    for (let i = 0; i < rows.length; i += 500) await prisma.heartRateSample.createMany({ data: rows.slice(i, i + 500) })
  }
}

const inFlight = new Set<string>()

export class AppleHealthBusyError extends Error {}

/** Files one payload. Throws AppleHealthBusyError when this profile's last sync is still running. */
export async function syncAppleHealth(userId: string, p: AppleHealthPayload): Promise<AppleHealthStatus> {
  if (inFlight.has(userId)) throw new AppleHealthBusyError("A sync is already running.")
  inFlight.add(userId)
  try {
    const ownership = appleHealthOwnership(await directConnections(userId))
    const range = windowRange(p)
    const result: Partial<Record<AppleHealthMetric, AppleHealthMetricResult>> = {}
    let error: string | null = null
    for (const metric of APPLE_HEALTH_METRICS) {
      const r = emptyResult(ownership, metric)
      result[metric] = r
      try {
        if (!ownership[metric].imported) {
          await clearMetric(userId, metric, range)
          continue
        }
        // The phone couldn't read it (not allowed in Health, or not asked): leave what's there.
        if (!p.metrics.includes(metric)) continue
        if (metric === "steps") await fileSteps(userId, p, range, r)
        else if (metric === "sleep") await fileSleep(userId, p, range, r)
        else if (metric === "workouts") await fileWorkouts(userId, p, range, r)
        else if (metric === "weight") await fileWeight(userId, p, range, r)
        else await fileHeart(userId, p, r)
      } catch (err) {
        console.error(`[apple-health] ${metric} failed for ${userId}`, err)
        error = `${metric} could not be saved`
      }
    }
    await prisma.appleHealthConnection.upsert({
      where: { userId },
      create: { userId, lastSyncAt: new Date(), lastSyncError: error, lastResultJson: JSON.stringify(result) },
      update: { lastSyncAt: new Date(), lastSyncError: error, lastResultJson: JSON.stringify(result) },
    })
    return { connected: true, lastSyncAt: new Date().toISOString(), lastSyncError: error, ownership, lastResult: result }
  } finally {
    inFlight.delete(userId)
  }
}

export async function appleHealthStatus(userId: string): Promise<AppleHealthStatus> {
  const [connection, connections] = await Promise.all([
    prisma.appleHealthConnection.findUnique({ where: { userId } }),
    directConnections(userId),
  ])
  let lastResult: AppleHealthStatus["lastResult"] = {}
  try {
    lastResult = connection ? JSON.parse(connection.lastResultJson) : {}
  } catch {
    lastResult = {}
  }
  return {
    connected: !!connection,
    lastSyncAt: connection?.lastSyncAt?.toISOString() ?? null,
    lastSyncError: connection?.lastSyncError ?? null,
    ownership: appleHealthOwnership(connections),
    lastResult,
  }
}

/** Turning Apple Health off stops syncing; what it filed stays, like every other source. */
export async function disconnectAppleHealth(userId: string): Promise<void> {
  await prisma.appleHealthConnection.deleteMany({ where: { userId } })
}
