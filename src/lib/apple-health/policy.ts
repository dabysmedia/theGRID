/**
 * Apple Health rules, pure (no database), shared by the sync route and its tests.
 *
 * Apple Health is a gap filler. The phone's Health app already collects what a Garmin,
 * Whoop or Fitbit app writes into it, so importing a metric that a direct connection also
 * syncs would count the same steps, night or run twice. So per metric:
 *
 * - A direct connection on the profile owns the metrics it syncs (Garmin: all five; Google
 *   Health: its metrics, steps only while Whoop is connected; Whoop: sleep, workouts, heart
 *   rate and weight; Strava: workouts). Apple Health skips those, and removes what it had
 *   filed for them inside the days it syncs.
 * - Everything else comes from Apple Health.
 * - What the member logged or changed by hand wins over Apple Health (see ingest.ts).
 */

import {
  APPLE_HEALTH_METRICS,
  type AppleHealthHeartDay,
  type AppleHealthHeartSample,
  type AppleHealthMetric,
  type AppleHealthOwnership,
  type AppleHealthPayload,
  type AppleHealthSleepNight,
  type AppleHealthSleepStage,
  type AppleHealthStepsDay,
  type AppleHealthWeight,
  type AppleHealthWorkout,
} from "@/lib/apple-health/types"
import type { CardioActivity } from "@/lib/cardio"

export const APPLE_HEALTH_SOURCE = "apple-health"

/** The furthest back one sync may reach (the app's first sync asks for 30 days). */
export const APPLE_HEALTH_MAX_WINDOW_DAYS = 45

export type DirectConnections = {
  garmin: boolean
  googleHealth: boolean
  whoop: boolean
  strava: boolean
}

const GARMIN: AppleHealthMetric[] = ["steps", "sleep", "workouts", "weight", "heart"]
const GOOGLE: AppleHealthMetric[] = ["steps", "sleep", "workouts", "weight", "heart"]
const WHOOP: AppleHealthMetric[] = ["sleep", "workouts", "weight", "heart"]
const STRAVA: AppleHealthMetric[] = ["workouts"]

/** Which metrics Apple Health files on a profile with these direct connections. */
export function appleHealthOwnership(c: DirectConnections): AppleHealthOwnership {
  // Checked in this order, so the owner named in Settings is stable.
  const owners: [string, AppleHealthMetric[]][] = []
  if (c.garmin) owners.push(["Garmin", GARMIN])
  // With Whoop connected, Google Health syncs steps only (src/lib/wearable-sources.ts).
  if (c.googleHealth) owners.push(["Google Health", c.whoop ? ["steps"] : GOOGLE])
  if (c.whoop) owners.push(["Whoop", WHOOP])
  if (c.strava) owners.push(["Strava", STRAVA])
  const out = {} as AppleHealthOwnership
  for (const metric of APPLE_HEALTH_METRICS) {
    const owner = owners.find(([, metrics]) => metrics.includes(metric))?.[0] ?? null
    out[metric] = { imported: owner == null, owner }
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Workouts

/**
 * HealthKit activity types filed as cardio sessions. Explicit allow-list, like Google's: lifting,
 * yoga and the like are left out on purpose, because theGRID logs those itself (an Apple Watch
 * strength workout next to the theGRID session would count the session twice), and walks and
 * hikes already count as steps.
 */
const HEALTHKIT_ACTIVITY_TO_CARDIO: Record<string, CardioActivity> = {
  running: "running",
  cycling: "cycling",
  handcycling: "cycling",
  stairclimbing: "stair_stepper",
  stairs: "stair_stepper",
  steptraining: "stair_stepper",
  elliptical: "elliptical",
  rowing: "rowing",
  paddlesports: "rowing",
  swimming: "swimming",
  swimbikerun: "cardio",
  highintensityintervaltraining: "hiit",
  mixedcardio: "cardio",
  mixedmetaboliccardiotraining: "cardio",
  cardiodance: "cardio",
  socialdance: "cardio",
  dance: "cardio",
  jumprope: "cardio",
  kickboxing: "cardio",
  boxing: "cardio",
  martialarts: "cardio",
  crosscountryskiing: "cardio",
  downhillskiing: "cardio",
  snowboarding: "cardio",
  skatingsports: "cardio",
  crosstraining: "cardio",
  wheelchairrunpace: "running",
  wheelchairwalkpace: "cardio",
  climbing: "cardio",
  basketball: "cardio",
  soccer: "cardio",
  tennis: "cardio",
  pickleball: "cardio",
  racquetball: "cardio",
  squash: "cardio",
  handball: "cardio",
  hockey: "cardio",
  lacrosse: "cardio",
  rugby: "cardio",
  volleyball: "cardio",
  waterpolo: "cardio",
}

/** The cardio activity for a HealthKit activity name, or null when it isn't filed as cardio. */
export function cardioActivityForHealthKit(activity: string | null | undefined): CardioActivity | null {
  if (!activity) return null
  const key = activity.replace(/^HKWorkoutActivityType/i, "").replace(/[^a-z]/gi, "").toLowerCase()
  return HEALTHKIT_ACTIVITY_TO_CARDIO[key] ?? null
}

/**
 * Health can hold one session twice: the Watch's own and a copy another app (Strava, a gym
 * machine) wrote. When two overlap for more than half of the shorter one, keep the one with more
 * detail (heart rate, then distance), then the longer one.
 */
export function dedupeOverlappingWorkouts<T extends Pick<AppleHealthWorkout, "start" | "end" | "minutes" | "avgHeartRate" | "distanceMeters" | "id">>(
  workouts: T[],
): T[] {
  const detail = (w: T) => (w.avgHeartRate ? 2 : 0) + (w.distanceMeters ? 1 : 0)
  const ranked = [...workouts].sort(
    (a, b) => detail(b) - detail(a) || b.minutes - a.minutes || a.id.localeCompare(b.id),
  )
  const kept: T[] = []
  for (const w of ranked) {
    const s = Date.parse(w.start)
    const e = Date.parse(w.end)
    const clash = kept.some((k) => {
      const ks = Date.parse(k.start)
      const ke = Date.parse(k.end)
      const overlap = Math.min(e, ke) - Math.max(s, ks)
      const shorter = Math.min(e - s, ke - ks)
      return overlap > 0 && shorter > 0 && overlap > shorter / 2
    })
    if (!clash) kept.push(w)
  }
  return kept.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
}

/** Whether two bed→wake spans share any time. */
export function sleepSpansOverlap(a: { bedtime: Date; wakeTime: Date }, b: { bedtime: Date; wakeTime: Date }): boolean {
  return a.bedtime.getTime() < b.wakeTime.getTime() && b.bedtime.getTime() < a.wakeTime.getTime()
}

export function kgToLbs(kg: number): number {
  return Math.round(kg * 2.2046226218 * 10) / 10
}

// ---------------------------------------------------------------------------------------------
// Payload checks. Anything malformed is dropped row by row; a broken payload is refused whole.

export class AppleHealthPayloadError extends Error {}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MAX_ROWS = 500
const MAX_SAMPLES = 2000

function isDay(v: unknown): v is string {
  return typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(v + "T12:00:00Z"))
}

function iso(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 40) return null
  const t = Date.parse(v)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

function num(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null
}

function list(v: unknown, cap: number): unknown[] {
  if (v == null) return []
  if (!Array.isArray(v)) throw new AppleHealthPayloadError("Expected a list.")
  if (v.length > cap) throw new AppleHealthPayloadError("Too many rows in one sync.")
  return v
}

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000)
}

function inWindow(day: string, start: string, end: string): boolean {
  return day >= start && day <= end
}

/** Checks and trims a sync payload. Throws AppleHealthPayloadError when it can't be used at all. */
export function parseAppleHealthPayload(raw: unknown): AppleHealthPayload {
  const body = obj(raw)
  if (!body) throw new AppleHealthPayloadError("Expected a JSON object.")
  const { windowStart, windowEnd } = body
  if (!isDay(windowStart) || !isDay(windowEnd)) throw new AppleHealthPayloadError("windowStart and windowEnd must be yyyy-MM-dd.")
  const span = dayDiff(windowStart, windowEnd)
  if (span < 0 || span > APPLE_HEALTH_MAX_WINDOW_DAYS) throw new AppleHealthPayloadError("The sync window is out of range.")
  const metrics = list(body.metrics, 10).filter((m): m is AppleHealthMetric =>
    (APPLE_HEALTH_METRICS as readonly string[]).includes(m as string),
  )
  // A day a little past the window (a late-night timezone edge) is still the phone's to report.
  const okDay = (d: unknown): d is string => isDay(d) && inWindow(d, windowStart, addDays(windowEnd, 1))

  const steps: AppleHealthStepsDay[] = []
  for (const r of list(body.steps, MAX_ROWS)) {
    const row = obj(r)
    const count = num(row?.count, 0, 300_000)
    if (!row || !okDay(row.day) || count == null) continue
    const hourly = Array.isArray(row.hourly) && row.hourly.length === 24 && row.hourly.every((h) => num(h, 0, 100_000) != null)
      ? (row.hourly as number[]).map((h) => Math.round(h))
      : undefined
    steps.push({ day: row.day, count: Math.round(count), hourly })
  }

  const sleep: AppleHealthSleepNight[] = []
  for (const r of list(body.sleep, MAX_ROWS)) {
    const row = obj(r)
    const bedtime = iso(row?.bedtime)
    const wakeTime = iso(row?.wakeTime)
    const id = iso(row?.id)
    const asleep = num(row?.asleepMinutes, 0, 24 * 60)
    const inBed = num(row?.inBedMinutes, 0, 24 * 60)
    if (!row || !okDay(row.day) || !bedtime || !wakeTime || !id || asleep == null || inBed == null) continue
    if (Date.parse(wakeTime) <= Date.parse(bedtime) || Date.parse(wakeTime) - Date.parse(bedtime) > 24 * 3_600_000) continue
    const stages: AppleHealthSleepStage[] = []
    for (const s of list(row.stages, 2000)) {
      const st = obj(s)
      const type = st?.type
      const startTime = iso(st?.startTime)
      const endTime = iso(st?.endTime)
      if ((type === "AWAKE" || type === "LIGHT" || type === "DEEP" || type === "REM") && startTime && endTime && endTime > startTime) {
        stages.push({ type, startTime, endTime })
      }
    }
    sleep.push({ id, day: row.day, bedtime, wakeTime, asleepMinutes: Math.round(asleep), inBedMinutes: Math.round(inBed), stages })
  }

  const workouts: AppleHealthWorkout[] = []
  for (const r of list(body.workouts, MAX_ROWS)) {
    const row = obj(r)
    const start = iso(row?.start)
    const end = iso(row?.end)
    const minutes = num(row?.minutes, 0, 24 * 60)
    const id = typeof row?.id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(row.id) ? row.id : null
    if (!row || !id || !okDay(row.day) || !start || !end || minutes == null || typeof row.activity !== "string") continue
    if (Date.parse(end) <= Date.parse(start)) continue
    workouts.push({
      id,
      day: row.day,
      start,
      end,
      activity: row.activity.slice(0, 64),
      minutes,
      calories: num(row.calories, 0, 20_000),
      distanceMeters: num(row.distanceMeters, 0, 1_000_000),
      avgHeartRate: num(row.avgHeartRate, 25, 250),
      sourceName: typeof row.sourceName === "string" ? row.sourceName.slice(0, 60) : null,
    })
  }

  const weight: AppleHealthWeight[] = []
  for (const r of list(body.weight, MAX_ROWS)) {
    const row = obj(r)
    const kg = num(row?.kg, 20, 400)
    const time = iso(row?.time)
    if (!row || !okDay(row.day) || kg == null || !time) continue
    weight.push({ day: row.day, kg, time })
  }

  const heartDays: AppleHealthHeartDay[] = []
  for (const r of list(body.heartDays, MAX_ROWS)) {
    const row = obj(r)
    if (!row || !okDay(row.day)) continue
    const day = {
      day: row.day,
      restingHeartRate: num(row.restingHeartRate, 25, 220),
      hrvMs: num(row.hrvMs, 1, 400),
      avg: num(row.avg, 25, 250),
      min: num(row.min, 20, 250),
      max: num(row.max, 25, 260),
    }
    if (day.restingHeartRate == null && day.hrvMs == null && day.avg == null) continue
    heartDays.push(day)
  }

  const heartSamples: AppleHealthHeartSample[] = []
  for (const r of list(body.heartSamples, MAX_SAMPLES)) {
    const row = obj(r)
    const time = iso(row?.time)
    const bpm = num(row?.bpm, 25, 250)
    if (!row || !time || bpm == null || !okDay(row.day)) continue
    heartSamples.push({ time, day: row.day, bpm: Math.round(bpm) })
  }

  return { windowStart, windowEnd, metrics, steps, sleep, workouts, weight, heartDays, heartSamples }
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + "T12:00:00Z")
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Every day from start to end, inclusive. */
export function daysInWindow(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}
