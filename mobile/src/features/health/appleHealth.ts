/**
 * Apple Health on the iPhone, read-only. Steps, sleep, workouts, weight and heart rate are read
 * from HealthKit and sent to POST /api/apple-health/sync, which files what no direct connection
 * (Garmin, Google Health, Whoop, Strava) already brings and leaves alone what the member logged
 * or edited by hand. Nothing is ever written to Health: the app asks for read access only, and the
 * build carries no write usage string.
 *
 * HealthKit never says whether reading was allowed (an app can't tell "not allowed" from "no
 * data"), so a metric switched off in Health just comes back empty.
 *
 * On is per profile and per phone. The server keeps the profile's connection (the first sync makes
 * it), and this phone remembers that it is the one sending for that profile, so a profile signed in
 * on two phones doesn't get Health from both, and a profile that never turned it on gets nothing.
 */
import AsyncStorage from "@react-native-async-storage/async-storage"
import type * as HealthKitModule from "@kingstinct/react-native-healthkit"
import type { ObjectTypeIdentifier, QuantityTypeIdentifier, WorkoutProxyTyped } from "@kingstinct/react-native-healthkit"
import { addDays, format, subDays } from "date-fns"
import { Platform } from "react-native"

import { cardioActivityForHealthKit } from "@/lib/apple-health/policy"
import { sleepNights, type SleepSlice } from "@/lib/apple-health/sleep-nights"
import {
  APPLE_HEALTH_METRICS,
  type AppleHealthHeartDay,
  type AppleHealthHeartSample,
  type AppleHealthMetric,
  type AppleHealthOwnership,
  type AppleHealthPayload,
  type AppleHealthSleepNight,
  type AppleHealthStatus,
  type AppleHealthStepsDay,
  type AppleHealthWeight,
  type AppleHealthWorkout,
} from "@/lib/apple-health/types"

import { ApiError, apiJson, getActiveUserId } from "~/api/client"

export const APPLE_HEALTH_PATH = "/api/apple-health"

/** Days the first sync and "Sync now" look back. */
export const FULL_SYNC_DAYS = 30

/** Everything the app asks to read. Workouts' energy and distance types fill a session's calories
 *  and distance where the workout itself doesn't carry them (newer watchOS keeps them as statistics). */
const READ: ObjectTypeIdentifier[] = [
  "HKQuantityTypeIdentifierStepCount",
  "HKCategoryTypeIdentifierSleepAnalysis",
  "HKWorkoutTypeIdentifier",
  "HKQuantityTypeIdentifierActiveEnergyBurned",
  "HKQuantityTypeIdentifierDistanceWalkingRunning",
  "HKQuantityTypeIdentifierDistanceCycling",
  "HKQuantityTypeIdentifierBodyMass",
  "HKQuantityTypeIdentifierHeartRate",
  "HKQuantityTypeIdentifierRestingHeartRate",
  "HKQuantityTypeIdentifierHeartRateVariabilitySDNN",
]

/* ── The library ────────────────────────────────────────────────────────── */

type HealthKit = typeof HealthKitModule
let loaded: HealthKit | null | undefined

/**
 * HealthKit, loaded on first use. The library makes its native object as soon as it is imported,
 * so a binary without it (a development build from before 0.2.0) would crash at launch. Loaded
 * here instead, such a build just has no Apple Health.
 */
function healthKit(): HealthKit | null {
  if (loaded !== undefined) return loaded
  loaded = null
  if (Platform.OS === "ios") {
    try {
      loaded = require("@kingstinct/react-native-healthkit") as HealthKit
    } catch (error) {
      console.warn("[apple-health] HealthKit isn't in this build", error)
    }
  }
  return loaded
}

/** HealthKit, for code that runs only once it was found. */
function hk(): HealthKit {
  const kit = healthKit()
  if (!kit) throw new Error("Apple Health isn't available in this build.")
  return kit
}

/* ── Permission ─────────────────────────────────────────────────────────── */

/** This device has Apple Health (an iPhone; never the web build). */
export function appleHealthAvailable(): boolean {
  if (Platform.OS !== "ios") return false
  try {
    return healthKit()?.isHealthDataAvailable() ?? false
  } catch {
    return false
  }
}

/** iOS will show its permission sheet: never asked yet, or the app now reads something new. */
export async function appleHealthNeedsPermission(): Promise<boolean> {
  try {
    const kit = hk()
    return (await kit.getRequestStatusForAuthorization({ toRead: READ })) !== kit.AuthorizationRequestStatus.unnecessary
  } catch {
    return true
  }
}

/** iOS's own sheet, read access only. Resolves once it closes; iOS never says what was chosen. */
export async function askAppleHealthPermission(): Promise<void> {
  await hk().requestAuthorization({ toRead: READ })
}

/* ── This phone sends for this profile ──────────────────────────────────── */

const hereKey = (userId: string) => `theGRID_appleHealthHere:${userId}`

export async function appleHealthOnHere(userId: string): Promise<boolean> {
  return (await AsyncStorage.getItem(hereKey(userId)).catch(() => null)) === "1"
}

export async function setAppleHealthOnHere(userId: string, on: boolean): Promise<void> {
  await (on ? AsyncStorage.setItem(hereKey(userId), "1") : AsyncStorage.removeItem(hereKey(userId))).catch(() => {})
}

/* ── Days ───────────────────────────────────────────────────────────────── */

/** The tracking day starts at 05:00 local, like every other synced source (src/lib/steps-day.ts). */
const BOUNDARY_HOUR = 5
const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS

const ymd = (d: Date) => format(d, "yyyy-MM-dd")

/** The tracking day a moment belongs to: before 05:00 it is still the day before. */
function trackingDay(d: Date): string {
  return ymd(d.getHours() < BOUNDARY_HOUR ? subDays(d, 1) : d)
}

/** A day's local time (midnight unless an hour is given). */
function localTime(day: string, hour = 0): Date {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d, hour)
}

/** Whole days on from a day; noon keeps it clear of daylight-saving edges. */
function shiftDay(day: string, days: number): string {
  return ymd(addDays(localTime(day, 12), days))
}

const round1 = (n: number) => Math.round(n * 10) / 10

/* ── Reading ────────────────────────────────────────────────────────────── */

type Quantity = { unit: string; quantity: number } | undefined | null

function minutesOf(q: Quantity): number | null {
  if (!q || !Number.isFinite(q.quantity)) return null
  if (q.unit === "s") return q.quantity / 60
  if (q.unit === "min") return q.quantity
  if (q.unit === "hr" || q.unit === "h") return q.quantity * 60
  return null
}

function kcalOf(q: Quantity): number | null {
  if (!q || !Number.isFinite(q.quantity) || q.quantity <= 0) return null
  if (q.unit === "kcal" || q.unit === "Cal") return Math.round(q.quantity)
  if (q.unit === "kJ") return Math.round(q.quantity / 4.184)
  if (q.unit === "cal") return Math.round(q.quantity / 1000)
  return null
}

function metersOf(q: Quantity): number | null {
  if (!q || !Number.isFinite(q.quantity) || q.quantity <= 0) return null
  const per: Record<string, number> = { m: 1, km: 1000, mi: 1609.344, yd: 0.9144, ft: 0.3048 }
  const factor = per[q.unit]
  return factor ? Math.round(q.quantity * factor) : null
}

async function readSteps(windowStart: string, now: Date): Promise<AppleHealthStepsDay[]> {
  const from = localTime(windowStart, BOUNDARY_HOUR)
  // Hour by hour, with Health's own merging of phone and watch (no step is counted twice).
  const rows = await hk().queryStatisticsCollectionForQuantity(
    "HKQuantityTypeIdentifierStepCount",
    ["cumulativeSum"],
    from,
    { hour: 1 },
    { filter: { date: { startDate: from, endDate: now } }, unit: "count" },
  )
  const byDay = new Map<string, number[]>()
  for (const row of rows) {
    const steps = row.sumQuantity?.quantity
    if (!row.startDate || !steps || steps <= 0) continue
    const start = new Date(row.startDate)
    const day = trackingDay(start)
    if (day < windowStart) continue
    const hourly = byDay.get(day) ?? new Array<number>(24).fill(0)
    // Slot 0 is 05:00 (StepEntry.hourlyJson); a repeated hour on the night clocks go back adds up.
    hourly[(start.getHours() - BOUNDARY_HOUR + 24) % 24] += steps
    byDay.set(day, hourly)
  }
  return [...byDay].map(([day, hourly]) => {
    const rounded = hourly.map((n) => Math.round(n))
    return { day, count: rounded.reduce((sum, n) => sum + n, 0), hourly: rounded }
  })
}

async function readSleep(windowStart: string, windowEnd: string, now: Date): Promise<AppleHealthSleepNight[]> {
  // From the evening before the first wake-up day of the window.
  const from = new Date(localTime(windowStart).getTime() - 12 * HOUR_MS)
  const samples = await hk().queryCategorySamples("HKCategoryTypeIdentifierSleepAnalysis", {
    limit: -1,
    ascending: true,
    filter: { date: { startDate: from, endDate: now } },
  })
  const slices: SleepSlice[] = samples.map((sample) => {
    const source = sample.sourceRevision?.source
    return {
      start: new Date(sample.startDate).getTime(),
      end: new Date(sample.endDate).getTime(),
      value: Number(sample.value),
      source: source?.bundleIdentifier || source?.name || "unknown",
    }
  })
  // Grouped into nights, one per wake-up day (src/lib/apple-health/sleep-nights.ts).
  return sleepNights(slices, { firstDay: windowStart, lastDay: shiftDay(windowEnd, 1), dayOf: (ms) => ymd(new Date(ms)) })
}

async function statistic(workout: WorkoutProxyTyped, type: QuantityTypeIdentifier, unit: string) {
  try {
    return await workout.getStatistic(type, unit)
  } catch {
    return undefined
  }
}

async function readWorkouts(windowStart: string, now: Date): Promise<AppleHealthWorkout[]> {
  const from = localTime(windowStart, BOUNDARY_HOUR)
  const workouts = await hk().queryWorkoutSamples({
    limit: -1,
    ascending: true,
    filter: { date: { startDate: from, endDate: now } },
  })
  const out: AppleHealthWorkout[] = []
  for (const workout of workouts) {
    const activity = hk().WorkoutActivityType[workout.workoutActivityType] ?? "other"
    // Cardio only (the server's list): lifting and yoga are logged in theGRID itself, walks are steps.
    const cardio = cardioActivityForHealthKit(activity)
    if (!cardio) continue
    const start = new Date(workout.startDate)
    const end = new Date(workout.endDate)
    const minutes = minutesOf(workout.duration) ?? (end.getTime() - start.getTime()) / 60_000
    if (!(minutes > 0)) continue

    const distanceType: QuantityTypeIdentifier | null =
      cardio === "running" ? "HKQuantityTypeIdentifierDistanceWalkingRunning" : cardio === "cycling" ? "HKQuantityTypeIdentifierDistanceCycling" : null
    const [heart, energy, distance] = await Promise.all([
      statistic(workout, "HKQuantityTypeIdentifierHeartRate", "count/min"),
      workout.totalEnergyBurned ? null : statistic(workout, "HKQuantityTypeIdentifierActiveEnergyBurned", "kcal"),
      workout.totalDistance || !distanceType ? null : statistic(workout, distanceType, "m"),
    ])
    const avgHeartRate = heart?.averageQuantity?.quantity
    out.push({
      id: workout.uuid,
      day: trackingDay(start),
      start: start.toISOString(),
      end: end.toISOString(),
      activity,
      minutes: round1(minutes),
      calories: kcalOf(workout.totalEnergyBurned) ?? kcalOf(energy?.sumQuantity),
      distanceMeters: metersOf(workout.totalDistance) ?? metersOf(distance?.sumQuantity),
      avgHeartRate: avgHeartRate && avgHeartRate > 0 ? Math.round(avgHeartRate) : null,
      sourceName: workout.sourceRevision?.source?.name ?? null,
    })
  }
  return out
}

async function readWeight(windowStart: string, now: Date): Promise<AppleHealthWeight[]> {
  const from = localTime(windowStart)
  const samples = await hk().queryQuantitySamples("HKQuantityTypeIdentifierBodyMass", {
    limit: -1,
    ascending: true,
    unit: "kg",
    filter: { date: { startDate: from, endDate: now } },
  })
  return samples
    .filter((s) => Number.isFinite(s.quantity) && s.quantity > 0)
    .map((s) => {
      const time = new Date(s.startDate)
      return { day: ymd(time), kg: Math.round(s.quantity * 100) / 100, time: time.toISOString() }
    })
}

/** Heart-rate samples are sent for the last two tracking days, in 5-minute averages. */
const SAMPLE_DAYS = 2
const SAMPLE_MINUTES = 5

async function readHeart(
  windowStart: string,
  windowEnd: string,
  now: Date,
): Promise<{ days: AppleHealthHeartDay[]; samples: AppleHealthHeartSample[] }> {
  const from = localTime(windowStart)
  const range = { filter: { date: { startDate: from, endDate: now } } }
  const [resting, hrv, heart] = await Promise.all([
    hk().queryStatisticsCollectionForQuantity("HKQuantityTypeIdentifierRestingHeartRate", ["discreteAverage"], from, { day: 1 }, { ...range, unit: "count/min" }),
    hk().queryStatisticsCollectionForQuantity("HKQuantityTypeIdentifierHeartRateVariabilitySDNN", ["discreteAverage"], from, { day: 1 }, { ...range, unit: "ms" }),
    hk().queryStatisticsCollectionForQuantity(
      "HKQuantityTypeIdentifierHeartRate",
      ["discreteAverage", "discreteMin", "discreteMax"],
      from,
      { day: 1 },
      { ...range, unit: "count/min" },
    ),
  ])

  const days = new Map<string, AppleHealthHeartDay>()
  const dayOf = (start: Date | undefined) => {
    if (!start) return null
    const day = ymd(new Date(start))
    let row = days.get(day)
    if (!row) {
      row = { day }
      days.set(day, row)
    }
    return row
  }
  const value = (q: Quantity) => (q && Number.isFinite(q.quantity) && q.quantity > 0 ? q.quantity : null)
  for (const r of resting) {
    const v = value(r.averageQuantity)
    if (v != null) dayOf(r.startDate)!.restingHeartRate = Math.round(v)
  }
  for (const r of hrv) {
    const v = value(r.averageQuantity)
    if (v != null) dayOf(r.startDate)!.hrvMs = round1(v)
  }
  for (const r of heart) {
    const avg = value(r.averageQuantity)
    if (avg == null) continue
    const row = dayOf(r.startDate)!
    row.avg = Math.round(avg)
    const min = value(r.minimumQuantity)
    const max = value(r.maximumQuantity)
    if (min != null) row.min = Math.round(min)
    if (max != null) row.max = Math.round(max)
  }

  const sampleFrom = localTime(shiftDay(windowEnd, -(SAMPLE_DAYS - 1)), BOUNDARY_HOUR)
  const start = sampleFrom < from ? from : sampleFrom
  const buckets = await hk().queryStatisticsCollectionForQuantity(
    "HKQuantityTypeIdentifierHeartRate",
    ["discreteAverage"],
    start,
    { minute: SAMPLE_MINUTES },
    { filter: { date: { startDate: start, endDate: now } }, unit: "count/min" },
  )
  const samples: AppleHealthHeartSample[] = []
  for (const b of buckets) {
    const bpm = value(b.averageQuantity)
    if (bpm == null || !b.startDate) continue
    const time = new Date(b.startDate)
    samples.push({ time: time.toISOString(), day: trackingDay(time), bpm: Math.round(bpm) })
  }

  return { days: [...days.values()].filter((d) => d.day >= windowStart), samples }
}

/** A Health query that never answers drops its metric instead of holding the sync forever. */
const READ_TIMEOUT_MS = 45_000

function withTimeout<T>(work: Promise<T>, ms: number, reason: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(reason)), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** Reads the asked metrics for the last `days` tracking days. A metric that fails to read is left
 *  out of `metrics`, so the server keeps what it has for it. */
export async function readAppleHealth(days: number, wanted: readonly AppleHealthMetric[]): Promise<AppleHealthPayload> {
  const now = new Date()
  const windowEnd = trackingDay(now)
  const windowStart = shiftDay(windowEnd, -(Math.min(Math.max(Math.round(days), 1), 45) - 1))
  const payload: AppleHealthPayload = { windowStart, windowEnd, metrics: [] }

  const readers: Record<AppleHealthMetric, () => Promise<void>> = {
    steps: async () => {
      payload.steps = await readSteps(windowStart, now)
    },
    sleep: async () => {
      payload.sleep = await readSleep(windowStart, windowEnd, now)
    },
    workouts: async () => {
      payload.workouts = await readWorkouts(windowStart, now)
    },
    weight: async () => {
      payload.weight = await readWeight(windowStart, now)
    },
    heart: async () => {
      const heart = await readHeart(windowStart, windowEnd, now)
      payload.heartDays = heart.days
      payload.heartSamples = heart.samples
    },
  }
  const read = await Promise.all(
    wanted.map(async (metric) => {
      try {
        await withTimeout(readers[metric](), READ_TIMEOUT_MS, `reading ${metric} took too long`)
        return metric
      } catch (error) {
        console.warn(`[apple-health] could not read ${metric}`, error)
        return null
      }
    }),
  )
  payload.metrics = read.filter((m): m is AppleHealthMetric => m != null)
  return payload
}

/* ── Syncing ────────────────────────────────────────────────────────────── */

let running: Promise<AppleHealthStatus> | null = null

/**
 * Read Apple Health and send it. Metrics another connection owns (per `ownership`, when known)
 * aren't read at all: the server clears Apple's copy of those anyway. One sync at a time.
 */
export function syncAppleHealthNow(days: number, ownership?: AppleHealthOwnership): Promise<AppleHealthStatus> {
  if (running) return running
  const userId = getActiveUserId()
  running = (async () => {
    const wanted = APPLE_HEALTH_METRICS.filter((m) => !ownership || ownership[m].imported)
    const payload = await readAppleHealth(days, wanted)
    // Switched profile while reading: this phone's Health isn't the new profile's to receive.
    if (!userId || getActiveUserId() !== userId) throw new ApiError("The profile changed during the sync.", 409, "profile-changed")
    return apiJson<AppleHealthStatus>(`${APPLE_HEALTH_PATH}/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  })().finally(() => {
    running = null
  })
  return running
}

/** Automatic syncs come at most this often (foregrounds); a pull down the hub always syncs. */
const AUTO_EVERY_MS = 15 * 60_000
const lastAuto = new Map<string, number>()

/**
 * The automatic sync (the app coming to the foreground, a pull down the hub): only where this
 * phone sends this profile's Apple Health. Never throws; true when something was sent.
 */
export async function syncAppleHealthIfOn(options: { force?: boolean } = {}): Promise<boolean> {
  const userId = getActiveUserId()
  if (!userId || !appleHealthAvailable() || !(await appleHealthOnHere(userId))) return false
  const last = lastAuto.get(userId) ?? 0
  if (!options.force && Date.now() - last < AUTO_EVERY_MS) return false
  lastAuto.set(userId, Date.now())
  try {
    const status = await apiJson<AppleHealthStatus>(`${APPLE_HEALTH_PATH}?_=${Date.now()}`)
    if (!status.connected) {
      // Turned off from somewhere else (the web, another phone): this phone stops too.
      await setAppleHealthOnHere(userId, false)
      return false
    }
    const sinceDays = status.lastSyncAt ? (Date.now() - Date.parse(status.lastSyncAt)) / DAY_MS : Infinity
    // A few days covers last night and edits made in Health since; after a long gap, catch up.
    const days = sinceDays < 2 ? 3 : Math.min(FULL_SYNC_DAYS, Math.ceil(sinceDays) + 2)
    await syncAppleHealthNow(days, status.ownership)
    return true
  } catch (error) {
    // A server without Apple Health (404), another sync running (409), or offline: next time.
    if (!(error instanceof ApiError)) console.warn("[apple-health] sync failed", error)
    return false
  }
}
