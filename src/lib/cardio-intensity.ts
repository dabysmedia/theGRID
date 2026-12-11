/**
 * What kind of cardio a session was, read from its heart rate: an easy
 * recovery spin, steady low-intensity work (LISS), a sustained tempo effort,
 * threshold work, or intervals (HIIT).
 *
 * Pure, so the day view, the hub's weekly summary and the Community member
 * cards all label the same session the same way.
 *
 * The session zones (`cardioSessionZones`) are the four bands of the person's
 * own heart rate: Light (under ~50% of max, or ~40% of reserve), Moderate (to
 * ~70% / ~60%), Vigorous (to ~85%), and Peak.
 */

export const CARDIO_INTENSITY_KEYS = ["recovery", "liss", "tempo", "threshold", "hiit"] as const

export type CardioIntensityKey = (typeof CARDIO_INTENSITY_KEYS)[number]

export const CARDIO_INTENSITY: Record<CardioIntensityKey, { label: string; color: string; meaning: string }> = {
  recovery: { label: "Recovery", color: "#7dd3fc", meaning: "Easy, mostly light effort" },
  liss: { label: "LISS", color: "#34d399", meaning: "Low-intensity steady state" },
  tempo: { label: "Tempo", color: "#fbbf24", meaning: "Sustained, comfortably hard" },
  threshold: { label: "Threshold", color: "#fb923c", meaning: "Hard and sustained, near your limit" },
  hiit: { label: "HIIT", color: "#f87171", meaning: "Hard intervals with easy recoveries" },
}

/** How a session's type was decided, from best evidence to least. */
export type CardioIntensityBasis = "zones" | "average" | "activity"

export interface CardioIntensity {
  key: CardioIntensityKey
  basis: CardioIntensityBasis
}

export function isCardioIntensityKey(value: unknown): value is CardioIntensityKey {
  return typeof value === "string" && (CARDIO_INTENSITY_KEYS as readonly string[]).includes(value)
}

/**
 * Heart-rate samples have to cover this much of a session (and at least
 * `MIN_MEASURED_MINUTES`) before the time in each zone decides its type;
 * otherwise the session's average heart rate does.
 */
export const MIN_ZONE_COVERAGE = 0.5
export const MIN_MEASURED_MINUTES = 5

/** Shares of measured time in each zone that mark a type (see `classifyCardioIntensity`). */
export const INTENSITY_RULES = {
  /** HIIT: at least this much time at peak … */
  hiitPeak: 0.15,
  /** … and at least this much easy time (light + moderate) between the efforts. */
  hiitEasy: 0.25,
  /** A session logged as HIIT counts as HIIT with this much vigorous + peak time. */
  hiitDeclaredHard: 0.25,
  /** Threshold: this much at peak, or `thresholdHard` vigorous + peak with some peak. */
  thresholdPeak: 0.3,
  thresholdHard: 0.75,
  thresholdHardPeak: 0.1,
  /** Tempo: this much vigorous + peak. */
  tempoHard: 0.4,
  /** Recovery: this much light. Anything easier than tempo otherwise is LISS. */
  recoveryLight: 0.6,
} as const

function shareOf(zones: ReadonlyArray<{ key: string; minutes: number }>, key: string, measured: number): number {
  return (zones.find((zone) => zone.key === key)?.minutes ?? 0) / measured
}

/**
 * The type of one session.
 *
 * - With heart-rate samples over enough of it: time in each zone decides.
 *   Peak spikes with easy time between them is HIIT; long peak or nearly all
 *   hard time is threshold; a large share of hard time is tempo; mostly light
 *   is recovery; the rest (mostly moderate) is LISS.
 * - With only an average heart rate: the zone that average falls in
 *   (light → recovery, moderate → LISS, vigorous → tempo, peak → threshold).
 *   A session logged as HIIT stays HIIT, since an average hides intervals.
 * - With no heart rate at all: only a session logged as HIIT has a type.
 *
 * `zones` are the session's zone bands (with their lower bounds), `heartRate`
 * the summary from `summarizeCardioSessionHeartRate` (null without any heart rate).
 */
export function classifyCardioIntensity({
  activityType,
  minutes,
  averageBpm,
  heartRate,
  zones,
}: {
  activityType: string
  /** Session length, min. */
  minutes: number
  /** Stored average, used when there is no heart-rate summary. */
  averageBpm?: number | null
  heartRate: {
    averageBpm: number
    measuredMinutes: number
    zones: ReadonlyArray<{ key: string; minutes: number }>
  } | null
  zones: ReadonlyArray<{ key: string; minBpm: number }>
}): CardioIntensity | null {
  const declaredHiit = activityType === "hiit"
  const measured = heartRate?.measuredMinutes ?? 0
  const rules = INTENSITY_RULES

  if (
    heartRate &&
    heartRate.zones.length > 0 &&
    measured >= MIN_MEASURED_MINUTES &&
    measured >= minutes * MIN_ZONE_COVERAGE
  ) {
    const light = shareOf(heartRate.zones, "LIGHT", measured)
    const moderate = shareOf(heartRate.zones, "MODERATE", measured)
    const vigorous = shareOf(heartRate.zones, "VIGOROUS", measured)
    const peak = shareOf(heartRate.zones, "PEAK", measured)
    const hard = vigorous + peak
    const key: CardioIntensityKey =
      (declaredHiit && hard >= rules.hiitDeclaredHard) ||
      (peak >= rules.hiitPeak && light + moderate >= rules.hiitEasy)
        ? "hiit"
        : peak >= rules.thresholdPeak || (hard >= rules.thresholdHard && peak >= rules.thresholdHardPeak)
          ? "threshold"
          : hard >= rules.tempoHard
            ? "tempo"
            : light >= rules.recoveryLight
              ? "recovery"
              : "liss"
    return { key, basis: "zones" }
  }

  if (declaredHiit) return { key: "hiit", basis: "activity" }

  const average = heartRate?.averageBpm ?? averageBpm ?? null
  const bound = (key: string) => zones.find((zone) => zone.key === key)?.minBpm
  const moderateFrom = bound("MODERATE")
  const vigorousFrom = bound("VIGOROUS")
  const peakFrom = bound("PEAK")
  if (
    average != null &&
    average > 0 &&
    moderateFrom != null &&
    vigorousFrom != null &&
    peakFrom != null
  ) {
    const key: CardioIntensityKey =
      average >= peakFrom ? "threshold" : average >= vigorousFrom ? "tempo" : average >= moderateFrom ? "liss" : "recovery"
    return { key, basis: "average" }
  }
  return null
}
