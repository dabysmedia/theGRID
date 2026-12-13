/**
 * Sleep stage records and the heart-rate samples the full view reads, with the
 * parser for a night's stored stages (the web app's SleepStageViews.tsx).
 */

export type SleepStageSegment = { type: string; startTime: string; endTime: string }

export type SleepHeartRateSample = { time: string; bpm: number }

function isSegment(value: unknown): value is SleepStageSegment {
  if (typeof value !== "object" || value === null) return false
  const row = value as Record<string, unknown>
  return typeof row.type === "string" && typeof row.startTime === "string" && typeof row.endTime === "string"
}

export function parseStages(json: string | null | undefined): SleepStageSegment[] {
  if (!json) return []
  try {
    const parsed: unknown = JSON.parse(json)
    return Array.isArray(parsed) ? parsed.filter(isSegment) : []
  } catch {
    return []
  }
}
