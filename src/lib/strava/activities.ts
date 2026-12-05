/**
 * Pure mapping from Strava activities to theGRID day records. No I/O here so it
 * can be unit-tested; `sync.ts` does the fetching and writing.
 */
import { MIN_CARDIO_SESSION_MINUTES, type CardioActivity } from "@/lib/cardio"
import { stepsDayKey } from "@/lib/steps-day"

export const STRAVA_SOURCE = "strava"

/** Subset of Strava's SummaryActivity that the sync reads. */
export type StravaActivity = {
  id: number | string
  name?: string | null
  /** Newer, finer-grained type (e.g. "GravelRide"); preferred over `type`. */
  sport_type?: string | null
  /** Legacy type (e.g. "Ride"); fallback when sport_type is missing. */
  type?: string | null
  /** UTC ISO timestamp. */
  start_date: string
  /** Seconds in motion, excluding pauses. */
  moving_time?: number | null
  /** Wall-clock seconds from start to finish. */
  elapsed_time?: number | null
  distance?: number | null
  average_heartrate?: number | null
  kilojoules?: number | null
  calories?: number | null
}

/**
 * Strava sport_type → cardio activity. Mirrors the Google Health allow-list in
 * `@/lib/cardio`: walking/hiking stay out (step-driven movement), and strength,
 * mobility and catch-all "Workout" sessions go to the workouts tracker instead.
 * Anything unlisted is skipped and reported rather than guessed at.
 */
const STRAVA_CARDIO_TYPES: Record<string, CardioActivity> = {
  Ride: "cycling",
  MountainBikeRide: "cycling",
  GravelRide: "cycling",
  EBikeRide: "cycling",
  EMountainBikeRide: "cycling",
  VirtualRide: "cycling",
  Velomobile: "cycling",
  Handcycle: "cycling",

  Run: "running",
  TrailRun: "running",
  VirtualRun: "running",

  Swim: "swimming",

  Rowing: "rowing",
  VirtualRow: "rowing",

  Elliptical: "elliptical",
  StairStepper: "stair_stepper",
  HighIntensityIntervalTraining: "hiit",

  Crossfit: "cardio",
  Wheelchair: "cardio",
  Canoeing: "cardio",
  Kayaking: "cardio",
  StandUpPaddling: "cardio",
  Surfing: "cardio",
  NordicSki: "cardio",
  BackcountrySki: "cardio",
  AlpineSki: "cardio",
  Snowboard: "cardio",
  Snowshoe: "cardio",
  RollerSki: "cardio",
  IceSkate: "cardio",
  InlineSkate: "cardio",
  RockClimbing: "cardio",
  Badminton: "cardio",
  Pickleball: "cardio",
  Padel: "cardio",
  Racquetball: "cardio",
  Squash: "cardio",
  Tennis: "cardio",
  Soccer: "cardio",
  Basketball: "cardio",
  Volleyball: "cardio",
  Dance: "cardio",
}

/** Strava types that land as a workout (training) entry, like Garmin's strength sessions. */
const STRAVA_WORKOUT_TYPES: Record<string, string> = {
  WeightTraining: "strength",
  Workout: "workout",
  Yoga: "yoga",
  Pilates: "pilates",
}

export function stravaSportType(activity: Pick<StravaActivity, "sport_type" | "type">): string {
  return (activity.sport_type || activity.type || "").trim()
}

export function stravaExternalId(activityId: number | string): string {
  return `${STRAVA_SOURCE}:activity:${activityId}`
}

export type MappedStravaActivity =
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
  | { kind: "skip"; reason: "type" | "short" | "invalid"; sportType: string }

function finite(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

/**
 * Maps one Strava activity to the record it should become. `dateYmd` is the
 * 5am→5am tracking day in the member's time zone — the same day key steps and
 * Google Health cardio use — so grades bucket it identically.
 */
export function mapStravaActivity(
  activity: StravaActivity,
  timeZone: string | null | undefined,
): MappedStravaActivity {
  const sportType = stravaSportType(activity)
  const start = new Date(activity.start_date)
  const moving = finite(activity.moving_time)
  const elapsed = finite(activity.elapsed_time)
  const activeSeconds = moving != null && moving > 0 ? moving : elapsed
  if (activity.id == null || !Number.isFinite(+start) || activeSeconds == null || activeSeconds <= 0) {
    return { kind: "skip", reason: "invalid", sportType }
  }

  const externalId = stravaExternalId(activity.id)
  const dateYmd = stepsDayKey(start, timeZone)
  const name = activity.name?.trim() || null

  const cardio = STRAVA_CARDIO_TYPES[sportType]
  if (cardio) {
    const minutes = Math.round((activeSeconds / 60) * 10) / 10
    if (minutes < MIN_CARDIO_SESSION_MINUTES) return { kind: "skip", reason: "short", sportType }
    const wallSeconds = elapsed != null && elapsed >= activeSeconds ? elapsed : activeSeconds
    const hr = finite(activity.average_heartrate)
    const kj = finite(activity.kilojoules)
    return {
      kind: "cardio",
      externalId,
      dateYmd,
      data: {
        startTime: start,
        endTime: new Date(+start + wallSeconds * 1000),
        activityType: cardio,
        displayName: name,
        minutes,
        // Summary activities carry kilojoules (rides) rather than calories; Strava's
        // own kcal estimate treats them ~1:1 for cycling.
        calories: finite(activity.calories) ?? (kj != null ? Math.round(kj) : null),
        distanceMeters: finite(activity.distance),
        avgHeartRate: hr != null ? Math.round(hr) : null,
      },
    }
  }

  const workoutType = STRAVA_WORKOUT_TYPES[sportType]
  if (workoutType) {
    return {
      kind: "workout",
      externalId,
      dateYmd,
      data: {
        type: workoutType,
        name: name ?? sportType.replace(/([a-z])([A-Z])/g, "$1 $2"),
        duration: Math.round(activeSeconds / 60),
      },
    }
  }

  return { kind: "skip", reason: "type", sportType: sportType || "Unknown" }
}
