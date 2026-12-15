/**
 * What the iPhone app sends to POST /api/apple-health/sync. Shared by the app (which builds it
 * from HealthKit) and the server (which checks and files it). No server or browser imports here.
 *
 * Days are yyyy-MM-dd in the phone's own time zone:
 * - steps and heart-rate samples use the 5am→5am tracking day, like every other synced source;
 * - sleep uses the calendar day of waking up, weight the calendar day of the weigh-in,
 *   daily heart rate the calendar day.
 */

export type AppleHealthMetric = "steps" | "sleep" | "workouts" | "weight" | "heart"

export const APPLE_HEALTH_METRICS: readonly AppleHealthMetric[] = ["steps", "sleep", "workouts", "weight", "heart"]

export const APPLE_HEALTH_METRIC_LABELS: Record<AppleHealthMetric, string> = {
  steps: "Steps",
  sleep: "Sleep",
  workouts: "Workouts",
  weight: "Weight",
  heart: "Heart rate",
}

export type AppleHealthStepsDay = {
  day: string
  count: number
  /** 24 hourly totals, 05:00 through 04:00 (same order as StepEntry.hourlyJson). */
  hourly?: number[]
}

export type AppleHealthSleepStage = {
  type: "AWAKE" | "LIGHT" | "DEEP" | "REM"
  startTime: string
  endTime: string
}

export type AppleHealthSleepNight = {
  /** Stable for the night: its start time, ISO. */
  id: string
  /** Calendar day of waking up. */
  day: string
  bedtime: string
  wakeTime: string
  /** Minutes asleep (all asleep stages, or "asleep" for sources without stages). */
  asleepMinutes: number
  /** Minutes in bed: bed to wake. */
  inBedMinutes: number
  stages?: AppleHealthSleepStage[]
}

export type AppleHealthWorkout = {
  /** HealthKit's workout UUID. */
  id: string
  /** Tracking day of the start. */
  day: string
  start: string
  end: string
  /** HealthKit activity type name, e.g. "running", "cycling", "traditionalStrengthTraining". */
  activity: string
  /** Active minutes. */
  minutes: number
  calories?: number | null
  distanceMeters?: number | null
  avgHeartRate?: number | null
  /** The app that recorded it (e.g. "Apple Watch", "Strava"), for the session's label. */
  sourceName?: string | null
}

export type AppleHealthWeight = {
  /** Calendar day of the weigh-in. */
  day: string
  kg: number
  time: string
}

export type AppleHealthHeartDay = {
  /** Calendar day. */
  day: string
  restingHeartRate?: number | null
  /** SDNN, as Apple measures it. */
  hrvMs?: number | null
  avg?: number | null
  min?: number | null
  max?: number | null
}

export type AppleHealthHeartSample = {
  /** Bucket start, ISO. */
  time: string
  /** Tracking day of `time`. */
  day: string
  bpm: number
}

export type AppleHealthPayload = {
  /** First and last day the phone looked at (inclusive). Rows the server holds in it and the
   *  phone no longer reports are removed, so a workout deleted in Health goes here too. */
  windowStart: string
  windowEnd: string
  /** The metrics the phone was allowed to read and queried this time. Others are left alone. */
  metrics: AppleHealthMetric[]
  steps?: AppleHealthStepsDay[]
  sleep?: AppleHealthSleepNight[]
  workouts?: AppleHealthWorkout[]
  weight?: AppleHealthWeight[]
  heartDays?: AppleHealthHeartDay[]
  heartSamples?: AppleHealthHeartSample[]
}

/** Per metric: whether Apple Health files it on this profile, and who has it instead. */
export type AppleHealthOwnership = Record<AppleHealthMetric, { imported: boolean; owner: string | null }>

export type AppleHealthMetricResult = {
  imported: boolean
  owner: string | null
  written: number
  /** Skipped because something the member logged by hand (or deleted) wins. */
  keptManual: number
}

/** GET /api/apple-health and the sync's answer. */
export type AppleHealthStatus = {
  connected: boolean
  lastSyncAt: string | null
  lastSyncError: string | null
  ownership: AppleHealthOwnership
  lastResult: Partial<Record<AppleHealthMetric, AppleHealthMetricResult>>
}
