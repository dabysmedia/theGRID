import { estimatedMaxHeartRate, resolveCardioAgeYears } from "@/lib/cardio-heart-rate"
import { normalizeZoneKey, zoneStyle, type HeartRateZoneThreshold } from "@/lib/heart-rate-zones"

const MINUTE_MS = 60_000
export const CARDIO_HR_BUCKET_MS = 5 * MINUTE_MS

const ZONES = [
  { key: "LIGHT", label: "Light" },
  { key: "MODERATE", label: "Moderate" },
  { key: "VIGOROUS", label: "Vigorous" },
  { key: "PEAK", label: "Peak" },
] as const

const PROVIDER_ZONE_NAMES: Record<string, string> = {
  OUT_OF_RANGE: "LIGHT",
  BELOW_ZONES: "LIGHT",
  BELOW: "LIGHT",
  FAT_BURN: "MODERATE",
  CARDIO: "VIGOROUS",
}

export type CardioSessionZone = (typeof ZONES)[number] & { minBpm: number; color: string }

export type CardioSessionHeartRate = {
  averageBpm: number
  points: Array<{ t: number; v: number }>
  zones: Array<CardioSessionZone & { minutes: number; percent: number }>
  measuredMinutes: number
}

export function cardioSessionZones(input: {
  thresholdsJson?: string | null
  birthDate?: string | null
  date: string
  restingHeartRate?: number | null
}): CardioSessionZone[] {
  let thresholds: HeartRateZoneThreshold[] = []
  try {
    const parsed: unknown = JSON.parse(input.thresholdsJson ?? "[]")
    if (Array.isArray(parsed)) thresholds = parsed
  } catch {
    // Older records may have missing or malformed thresholds.
  }
  const providerCutoffs = ZONES.slice(1).map(({ key }) =>
    thresholds.find((band) => {
      if (typeof band?.zone !== "string") return false
      const name = normalizeZoneKey(band.zone)
      return (PROVIDER_ZONE_NAMES[name] ?? name) === key
    })?.minBpm,
  )
  const [moderate, vigorous, peak] = providerCutoffs
  const maxHr = estimatedMaxHeartRate(resolveCardioAgeYears(input.birthDate, input.date))
  const rest = input.restingHeartRate ?? 0
  const useReserve = rest > 0 && rest < maxHr
  const cutoffs =
    typeof moderate === "number" && typeof vigorous === "number" && typeof peak === "number" &&
    moderate > 0 && vigorous > moderate && peak > vigorous && Number.isFinite(peak)
      ? [moderate, vigorous, peak]
      : (useReserve ? [0.4, 0.6, 0.85] : [0.5, 0.7, 0.85]).map((fraction) =>
          Math.round(useReserve ? rest + (maxHr - rest) * fraction : maxHr * fraction),
        )

  return ZONES.map((zone, index) => ({
    ...zone,
    minBpm: index === 0 ? 0 : cutoffs[index - 1],
    color: zoneStyle(zone.key).color,
  }))
}

export function cardioSessionZoneForBpm(bpm: number, zones: CardioSessionZone[]): CardioSessionZone {
  return zones.findLast((zone) => bpm >= zone.minBpm) ?? zones[0]
}

export function summarizeCardioSessionHeartRate(
  session: { startTime: Date; endTime: Date; avgHeartRate: number | null; source: string | null },
  samples: Array<{ time: Date; bpm: number; source: string | null }>,
  zones: CardioSessionZone[],
): CardioSessionHeartRate | null {
  const start = session.startTime.getTime()
  const end = session.endTime.getTime()
  const buckets = new Map<number, number>()
  // Manual sessions have synthetic start/end times, so they cannot be matched to samples.
  if (session.source) {
    for (const sample of samples) {
      const time = sample.time.getTime()
      if (sample.source === session.source && time >= start && time < end &&
          Number.isFinite(sample.bpm) && sample.bpm > 0) {
        buckets.set(time, sample.bpm)
      }
    }
  }
  const points = [...buckets].sort(([a], [b]) => a - b).map(([t, v]) => ({ t, v }))
  const minutesByZone = new Map<string, number>()
  let measuredMinutes = 0
  let weightedBpm = 0
  for (const [index, point] of points.entries()) {
    const bucketEnd = Math.min(end, point.t + CARDIO_HR_BUCKET_MS, points[index + 1]?.t ?? end)
    const minutes = (bucketEnd - point.t) / MINUTE_MS
    const { key } = cardioSessionZoneForBpm(point.v, zones)
    minutesByZone.set(key, (minutesByZone.get(key) ?? 0) + minutes)
    measuredMinutes += minutes
    weightedBpm += point.v * minutes
  }

  const reportedAverage = session.avgHeartRate ?? 0
  if (!(reportedAverage > 0) && measuredMinutes === 0) return null
  return {
    averageBpm: Math.round(reportedAverage > 0 ? reportedAverage : weightedBpm / measuredMinutes),
    points,
    measuredMinutes,
    zones: measuredMinutes > 0
      ? zones.map((zone) => {
          const minutes = minutesByZone.get(zone.key) ?? 0
          return { ...zone, minutes, percent: (100 * minutes) / measuredMinutes }
        })
      : [],
  }
}

/**
 * Fewer measured minutes than this share of the session gives no average: a watch that
 * only caught the last few minutes of a ride shouldn't set the HR the grade weights by.
 */
export const MIN_SESSION_HR_COVERAGE = 0.5

/**
 * Time-weighted average bpm of the samples inside a session window, weighted the same
 * way as `summarizeCardioSessionHeartRate` (each sample holds until the next one, at
 * most one 5 minute bucket). Used when a synced session arrives without the provider's
 * own average so the stored `avgHeartRate` (what the grade reads) still gets a value.
 */
export function averageHeartRateFromSamples(
  window: { startTime: Date; endTime: Date },
  samples: Array<{ time: Date; bpm: number }>,
): number | null {
  const start = window.startTime.getTime()
  const end = window.endTime.getTime()
  if (!(end > start)) return null
  const points = samples
    .map((sample) => ({ t: sample.time.getTime(), v: sample.bpm }))
    .filter(({ t, v }) => t >= start && t < end && Number.isFinite(v) && v > 0)
    .sort((a, b) => a.t - b.t)
  let measured = 0
  let weighted = 0
  for (const [index, point] of points.entries()) {
    const bucketEnd = Math.min(end, point.t + CARDIO_HR_BUCKET_MS, points[index + 1]?.t ?? end)
    const span = bucketEnd - point.t
    measured += span
    weighted += point.v * span
  }
  if (measured === 0 || measured < (end - start) * MIN_SESSION_HR_COVERAGE) return null
  return Math.round(weighted / measured)
}
