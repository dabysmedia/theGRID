/**
 * Sleep stage types and the small pure helpers the sleep views share. Copied
 * from the web app's src/components/sleep/SleepStageViews.tsx (they live in a
 * component file there, so they cannot be imported).
 */

export type SleepStageSegment = { type: string; startTime: string; endTime: string }

export type SleepStageMinutes = {
  remMinutes?: number | null
  lightMinutes?: number | null
  deepMinutes?: number | null
  awakeMinutes?: number | null
}

export type SleepStageKey = "AWAKE" | "REM" | "LIGHT" | "DEEP"
export type SleepTypicalRanges = Partial<Record<SleepStageKey, [number, number]>>
export type SleepHeartRateSample = { time: string; bpm: number }

export const STAGE_STYLE: Record<SleepStageKey, { label: string; color: string }> = {
  AWAKE: { label: "Awake", color: "#e2e8f0" },
  REM: { label: "REM", color: "#67e8f9" },
  LIGHT: { label: "Light", color: "#60a5fa" },
  DEEP: { label: "Deep", color: "#4f46e5" },
}

export const STAGE_ORDER: SleepStageKey[] = ["AWAKE", "REM", "LIGHT", "DEEP"]

export function asStageKey(value: string): SleepStageKey | null {
  const key = value.toUpperCase()
  return STAGE_ORDER.includes(key as SleepStageKey) ? (key as SleepStageKey) : null
}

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

export function formatSleepMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  return hours > 0 ? `${hours}:${String(mins).padStart(2, "0")}` : `${mins}m`
}
