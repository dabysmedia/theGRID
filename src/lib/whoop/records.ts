/**
 * Pure mapping from Whoop v2 records to theGRID day records. No I/O here so it
 * can be unit-tested; `sync.ts` does the fetching and writing.
 *
 * Every row is filed on the 5am→5am tracking day in the member's time zone (the
 * same key steps, Strava and Google Health cardio use) and keyed by a stable
 * `whoop:*` external id, so re-syncs update in place and never double count.
 */
import { MIN_CARDIO_SESSION_MINUTES, type CardioActivity } from "@/lib/cardio"
import { computeSleepEfficiency, deriveSleepScore } from "@/lib/sleep-score"
import { stepsDayKey } from "@/lib/steps-day"

export const WHOOP_SOURCE = "whoop"

type ScoreState = "SCORED" | "PENDING_SCORE" | "UNSCORABLE" | string

/** Subset of Whoop's v2 Recovery record that the sync reads. */
export type WhoopRecovery = {
  cycle_id: number | string
  /** UUID of the sleep this recovery was scored from. */
  sleep_id?: string | null
  created_at?: string | null
  score_state?: ScoreState | null
  score?: {
    recovery_score?: number | null
    resting_heart_rate?: number | null
    hrv_rmssd_milli?: number | null
  } | null
}

/** Subset of Whoop's v2 Sleep record that the sync reads. */
export type WhoopSleep = {
  id: string
  start: string
  end: string
  nap?: boolean | null
  score_state?: ScoreState | null
  score?: {
    stage_summary?: {
      total_in_bed_time_milli?: number | null
      total_awake_time_milli?: number | null
      total_light_sleep_time_milli?: number | null
      total_slow_wave_sleep_time_milli?: number | null
      total_rem_sleep_time_milli?: number | null
      disturbance_count?: number | null
    } | null
    sleep_efficiency_percentage?: number | null
  } | null
}

/** Subset of Whoop's v2 Workout record that the sync reads. */
export type WhoopWorkout = {
  id: string
  start: string
  end: string
  sport_name?: string | null
  score_state?: ScoreState | null
  score?: {
    average_heart_rate?: number | null
    kilojoule?: number | null
    distance_meter?: number | null
  } | null
}

function finite(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

function instant(v: unknown): Date | null {
  if (typeof v !== "string" || !v) return null
  const d = new Date(v)
  return Number.isFinite(+d) ? d : null
}

function milliToMinutes(v: unknown): number | null {
  const n = finite(v)
  return n == null || n < 0 ? null : Math.round(n / 60_000)
}

export const whoopVitalsExternalId = (dateYmd: string) => `${WHOOP_SOURCE}:vitals:${dateYmd}`
export const whoopSleepExternalId = (id: string) => `${WHOOP_SOURCE}:sleep:${id}`
export const whoopWorkoutExternalId = (id: string) => `${WHOOP_SOURCE}:workout:${id}`

// ---------------------------------------------------------------------------
// Recovery → VitalDailyEntry
// ---------------------------------------------------------------------------

export type MappedWhoopVitals = {
  externalId: string
  dateYmd: string
  /** Wake time the day was derived from; used to keep the latest recovery when two land on one day. */
  wakeTime: Date
  data: { restingHeartRate: number | null; hrvMs: number | null }
}

/**
 * Maps scored recoveries to one vitals row per tracking day. A recovery is filed
 * on the day of the wake-up it was scored from (its sleep's end), which is the
 * same day the matching sleep row lands on. `sleepEndById` joins recovery →
 * sleep; a recovery whose sleep wasn't fetched falls back to its created_at.
 */
export function mapWhoopRecoveries(
  recoveries: WhoopRecovery[],
  sleepEndById: Map<string, Date>,
  timeZone: string | null | undefined,
): MappedWhoopVitals[] {
  const byDay = new Map<string, MappedWhoopVitals>()
  for (const r of recoveries) {
    if (r.score_state !== "SCORED" || !r.score) continue
    const rhr = finite(r.score.resting_heart_rate)
    const hrv = finite(r.score.hrv_rmssd_milli)
    const data = {
      restingHeartRate: rhr != null && rhr > 0 ? Math.round(rhr) : null,
      hrvMs: hrv != null && hrv > 0 ? Math.round(hrv * 10) / 10 : null,
    }
    if (data.restingHeartRate == null && data.hrvMs == null) continue
    const wakeTime = (r.sleep_id ? sleepEndById.get(r.sleep_id) : undefined) ?? instant(r.created_at)
    if (!wakeTime) continue
    const dateYmd = stepsDayKey(wakeTime, timeZone)
    const prev = byDay.get(dateYmd)
    if (prev && prev.wakeTime >= wakeTime) continue
    byDay.set(dateYmd, { externalId: whoopVitalsExternalId(dateYmd), dateYmd, wakeTime, data })
  }
  return [...byDay.values()]
}

// ---------------------------------------------------------------------------
// Sleep → SleepEntry
// ---------------------------------------------------------------------------

export type MappedWhoopSleep = {
  externalId: string
  dateYmd: string
  data: {
    bedtime: Date
    wakeTime: Date
    quality: number
    score: number | null
    remMinutes: number | null
    lightMinutes: number | null
    deepMinutes: number | null
    awakeMinutes: number | null
    minutesAsleep: number | null
    minutesInSleepPeriod: number | null
    interruptionCount: number | null
    efficiency: number | null
    stagesJson: string
    notes: string
  }
}

/**
 * Maps a Whoop sleep (night or nap) to a SleepEntry filed on the tracking day of
 * its wake-up, matching how Google Health files sleep on the wake day. Unscored
 * sleeps still land with their times so duration counts; stages fill in on the
 * next sync once Whoop scores them. Score uses the same derivation as Google
 * Health (`deriveSleepScore`) so sleep grades compare across members.
 */
export function mapWhoopSleep(
  sleep: WhoopSleep,
  timeZone: string | null | undefined,
): MappedWhoopSleep | null {
  const bedtime = instant(sleep.start)
  const wakeTime = instant(sleep.end)
  if (!sleep.id || !bedtime || !wakeTime || wakeTime <= bedtime) return null

  const scored = sleep.score_state === "SCORED" ? sleep.score : null
  const stages = scored?.stage_summary ?? null
  const remMinutes = milliToMinutes(stages?.total_rem_sleep_time_milli)
  const lightMinutes = milliToMinutes(stages?.total_light_sleep_time_milli)
  const deepMinutes = milliToMinutes(stages?.total_slow_wave_sleep_time_milli)
  const awakeMinutes = milliToMinutes(stages?.total_awake_time_milli)
  const minutesInSleepPeriod = milliToMinutes(stages?.total_in_bed_time_milli)
  const hasStages = remMinutes != null || lightMinutes != null || deepMinutes != null
  const minutesAsleep = hasStages ? (remMinutes ?? 0) + (lightMinutes ?? 0) + (deepMinutes ?? 0) : null

  const reportedEfficiency = finite(scored?.sleep_efficiency_percentage)
  const efficiency =
    reportedEfficiency != null && reportedEfficiency >= 0
      ? Math.min(100, Math.round(reportedEfficiency * 10) / 10)
      : minutesAsleep != null && minutesAsleep > 0
        ? computeSleepEfficiency(
            minutesAsleep,
            minutesInSleepPeriod ?? Math.round((+wakeTime - +bedtime) / 60_000),
          )
        : null
  const score = deriveSleepScore({ efficiency, remMinutes, lightMinutes, deepMinutes, awakeMinutes })
  const disturbances = finite(stages?.disturbance_count)

  return {
    externalId: whoopSleepExternalId(sleep.id),
    dateYmd: stepsDayKey(wakeTime, timeZone),
    data: {
      bedtime,
      wakeTime,
      quality: score != null ? Math.max(1, Math.min(5, Math.round(score / 20))) : 3,
      score,
      remMinutes,
      lightMinutes,
      deepMinutes,
      awakeMinutes,
      minutesAsleep,
      minutesInSleepPeriod,
      interruptionCount: disturbances != null && disturbances >= 0 ? Math.round(disturbances) : null,
      efficiency,
      stagesJson: "[]",
      notes: sleep.nap ? "Nap synced from Whoop" : "Synced from Whoop",
    },
  }
}

// ---------------------------------------------------------------------------
// Workout → CardioEntry / WorkoutEntry
// ---------------------------------------------------------------------------

/**
 * Whoop sport_name → cardio activity. Mirrors the Strava and Google Health
 * allow-lists: walking/hiking stay out (step-driven movement), strength and
 * mobility go to the workouts tracker, and Whoop's recovery activities (sauna,
 * ice bath, meditation…) — which arrive on the workouts endpoint — are skipped
 * along with anything else unlisted.
 */
const WHOOP_CARDIO_SPORTS: Record<string, CardioActivity> = {
  cycling: "cycling",
  mountain_biking: "cycling",
  spin: "cycling",
  spinning: "cycling",
  assault_bike: "cycling",
  stationary_bike: "cycling",

  running: "running",
  track_field: "running",
  trail_running: "running",
  treadmill: "running",

  swimming: "swimming",
  rowing: "rowing",
  elliptical: "elliptical",
  stairmaster: "stair_stepper",
  stair_climber: "stair_stepper",
  hiit: "hiit",

  functional_fitness: "cardio",
  jumping_rope: "cardio",
  jump_rope: "cardio",
  boxing: "cardio",
  kickboxing: "cardio",
  martial_arts: "cardio",
  jiu_jitsu: "cardio",
  wrestling: "cardio",
  fencing: "cardio",
  basketball: "cardio",
  soccer: "cardio",
  football: "cardio",
  rugby: "cardio",
  lacrosse: "cardio",
  ice_hockey: "cardio",
  field_hockey: "cardio",
  hockey: "cardio",
  handball: "cardio",
  volleyball: "cardio",
  ultimate: "cardio",
  tennis: "cardio",
  squash: "cardio",
  racquetball: "cardio",
  badminton: "cardio",
  pickleball: "cardio",
  padel: "cardio",
  paddle_tennis: "cardio",
  table_tennis: "cardio",
  skiing: "cardio",
  cross_country_skiing: "cardio",
  snowboarding: "cardio",
  ice_skating: "cardio",
  inline_skating: "cardio",
  skateboarding: "cardio",
  kayaking: "cardio",
  canoeing: "cardio",
  paddleboarding: "cardio",
  surfing: "cardio",
  water_polo: "cardio",
  rock_climbing: "cardio",
  climbing: "cardio",
  dance: "cardio",
  dancing: "cardio",
  obstacle_course_racing: "cardio",
  triathlon: "cardio",
  duathlon: "cardio",
  wheelchair_pushing: "cardio",
}

/** Whoop sports that land as a workout (training) entry, like Strava's strength sessions. */
const WHOOP_WORKOUT_SPORTS: Record<string, string> = {
  weightlifting: "strength",
  powerlifting: "strength",
  strength_trainer: "strength",
  strength_training: "strength",
  bodybuilding: "strength",
  yoga: "yoga",
  hot_yoga: "yoga",
  pilates: "pilates",
  barre: "pilates",
  /** Whoop's generic "Activity" — same as Strava's catch-all "Workout". */
  activity: "workout",
}

/** "Track & Field" → "track_field", "Hiking/Rucking" → "hiking_rucking". */
export function normalizeWhoopSport(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
}

function prettySport(name: string | null | undefined): string | null {
  const raw = (name ?? "").trim()
  if (!raw) return null
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export type MappedWhoopWorkout =
  | {
      kind: "cardio"
      externalId: string
      dateYmd: string
      data: {
        startTime: Date
        endTime: Date
        activityType: CardioActivity
        displayName: string | null
        minutes: number
        calories: number | null
        distanceMeters: number | null
        avgHeartRate: number | null
      }
    }
  | {
      kind: "workout"
      externalId: string
      dateYmd: string
      data: { type: string; name: string; duration: number }
    }
  | { kind: "skip"; reason: "type" | "short" | "invalid"; sport: string }

/** kJ of energy expended → kcal. (Whoop's kilojoule is metabolic, not mechanical work like Strava's.) */
const KJ_PER_KCAL = 4.184

export function mapWhoopWorkout(
  workout: WhoopWorkout,
  timeZone: string | null | undefined,
): MappedWhoopWorkout {
  const sport = normalizeWhoopSport(workout.sport_name)
  const start = instant(workout.start)
  const end = instant(workout.end)
  if (!workout.id || !start || !end || end <= start) {
    return { kind: "skip", reason: "invalid", sport }
  }

  const externalId = whoopWorkoutExternalId(workout.id)
  const dateYmd = stepsDayKey(start, timeZone)
  const seconds = (+end - +start) / 1000
  const name = prettySport(workout.sport_name)

  const cardio = WHOOP_CARDIO_SPORTS[sport]
  if (cardio) {
    const minutes = Math.round((seconds / 60) * 10) / 10
    if (minutes < MIN_CARDIO_SESSION_MINUTES) return { kind: "skip", reason: "short", sport }
    const score = workout.score_state === "SCORED" ? workout.score : null
    const kj = finite(score?.kilojoule)
    const hr = finite(score?.average_heart_rate)
    const distance = finite(score?.distance_meter)
    return {
      kind: "cardio",
      externalId,
      dateYmd,
      data: {
        startTime: start,
        endTime: end,
        activityType: cardio,
        displayName: name,
        minutes,
        calories: kj != null && kj > 0 ? Math.round(kj / KJ_PER_KCAL) : null,
        distanceMeters: distance != null && distance > 0 ? distance : null,
        avgHeartRate: hr != null && hr > 0 ? Math.round(hr) : null,
      },
    }
  }

  const workoutType = WHOOP_WORKOUT_SPORTS[sport]
  if (workoutType) {
    return {
      kind: "workout",
      externalId,
      dateYmd,
      data: { type: workoutType, name: name ?? "Workout", duration: Math.round(seconds / 60) },
    }
  }

  return { kind: "skip", reason: "type", sport: sport || "unknown" }
}
