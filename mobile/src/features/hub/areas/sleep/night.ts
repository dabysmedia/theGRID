/**
 * The night cut into clock hours for the Sleep full view: how much of each
 * hour was spent in bed, in which stage, and the heart rate inside it. Also
 * the reader's usual range for a figure and whether a night beat it. Pure, so
 * the view only draws.
 */
import { startOfHour } from "date-fns"

import type { SleepHeartRateSample, SleepStageSegment } from "./stages"

/** Stages as the view groups them: classic (unstaged) sleep is "ASLEEP"; restless and out of bed count as awake. */
export type NightStage = "DEEP" | "LIGHT" | "ASLEEP" | "REM" | "AWAKE"

export type NightHour = {
  /** Start of the clock hour, in ms. */
  start: number
  /** Minutes of this hour between going to bed and waking: 60, except at the ends. */
  inBed: number
  /** Minutes in each stage within it. */
  minutes: Record<NightStage, number>
  /** The heart rate inside it, when any samples landed there. */
  heart: { low: number; high: number; avg: number } | null
}

const HOUR_MS = 3_600_000
/** A longer "night" is a bad record: drawing it would mean dozens of columns. */
const LONGEST_NIGHT_MS = 20 * HOUR_MS

export function nightStage(type: string): NightStage {
  switch (type.toUpperCase()) {
    case "DEEP":
      return "DEEP"
    case "LIGHT":
      return "LIGHT"
    case "REM":
      return "REM"
    case "AWAKE":
    case "WAKE":
    case "RESTLESS":
    case "OUT_OF_BED":
      return "AWAKE"
    default:
      return "ASLEEP"
  }
}

function emptyMinutes(): Record<NightStage, number> {
  return { DEEP: 0, LIGHT: 0, ASLEEP: 0, REM: 0, AWAKE: 0 }
}

/** The night from going to bed to waking, one entry per clock hour it touches. */
export function nightHours(
  bedtime: string,
  wakeTime: string,
  stages: SleepStageSegment[],
  samples: SleepHeartRateSample[],
): NightHour[] {
  const bed = Date.parse(bedtime)
  const wake = Date.parse(wakeTime)
  if (!Number.isFinite(bed) || !Number.isFinite(wake) || wake <= bed || wake - bed > LONGEST_NIGHT_MS) return []

  const hours: NightHour[] = []
  for (let start = startOfHour(bed).getTime(); start < wake; start += HOUR_MS) {
    const inBed = (Math.min(start + HOUR_MS, wake) - Math.max(start, bed)) / 60_000
    hours.push({ start, inBed, minutes: emptyMinutes(), heart: null })
  }
  const first = hours[0].start

  for (const segment of stages) {
    const from = Math.max(Date.parse(segment.startTime), bed)
    const to = Math.min(Date.parse(segment.endTime), wake)
    if (!(to > from)) continue
    const key = nightStage(segment.type)
    for (let index = Math.floor((from - first) / HOUR_MS); index < hours.length; index++) {
      const hour = hours[index]
      if (hour.start >= to) break
      const overlap = Math.min(to, hour.start + HOUR_MS) - Math.max(from, hour.start)
      if (overlap > 0) hour.minutes[key] += overlap / 60_000
    }
  }

  const beats = hours.map(() => [] as number[])
  for (const sample of samples) {
    const time = Date.parse(sample.time)
    if (!(time >= bed && time <= wake) || !(sample.bpm > 0)) continue
    beats[Math.min(hours.length - 1, Math.floor((time - first) / HOUR_MS))].push(sample.bpm)
  }
  beats.forEach((bpms, index) => {
    if (bpms.length === 0) return
    hours[index].heart = {
      low: Math.min(...bpms),
      high: Math.max(...bpms),
      avg: bpms.reduce((sum, bpm) => sum + bpm, 0) / bpms.length,
    }
  })
  return hours
}

/** One stretch of the night in one stage, in ms. */
export type NightSpan = { start: number; end: number; stage: NightStage }

/**
 * The night as a run of stages from going to bed to waking, for the
 * hypnogram: each record clipped to the night, in order, overlaps trimmed (a
 * later record starts where the one before ends) and touching runs of the
 * same stage joined into one.
 */
export function nightSpans(bedtime: string, wakeTime: string, stages: SleepStageSegment[]): NightSpan[] {
  const bed = Date.parse(bedtime)
  const wake = Date.parse(wakeTime)
  if (!Number.isFinite(bed) || !Number.isFinite(wake) || wake <= bed || wake - bed > LONGEST_NIGHT_MS) return []
  const sorted = stages
    .map((segment) => ({
      start: Math.max(Date.parse(segment.startTime), bed),
      end: Math.min(Date.parse(segment.endTime), wake),
      stage: nightStage(segment.type),
    }))
    .filter((span) => Number.isFinite(span.start) && Number.isFinite(span.end) && span.end > span.start)
    .sort((a, b) => a.start - b.start)
  const spans: NightSpan[] = []
  for (const span of sorted) {
    const previous = spans[spans.length - 1]
    const start = previous ? Math.max(span.start, previous.end) : span.start
    if (span.end <= start) continue
    if (previous && previous.stage === span.stage && start - previous.end <= 60_000) previous.end = span.end
    else spans.push({ start, end: span.end, stage: span.stage })
  }
  return spans
}

/** Minutes in each stage across the night: the record's own totals where it has them, else summed from the hours. */
export function stageTotals(
  entry: { deepMinutes: number | null; lightMinutes: number | null; remMinutes: number | null; awakeMinutes: number | null },
  hours: NightHour[],
): Record<NightStage, number> {
  const summed = emptyMinutes()
  for (const hour of hours) {
    for (const key of Object.keys(summed) as NightStage[]) summed[key] += hour.minutes[key]
  }
  return {
    DEEP: entry.deepMinutes ?? summed.DEEP,
    LIGHT: entry.lightMinutes ?? summed.LIGHT,
    REM: entry.remMinutes ?? summed.REM,
    AWAKE: entry.awakeMinutes ?? summed.AWAKE,
    ASLEEP: summed.ASLEEP,
  }
}

function percentile(sorted: number[], ratio: number): number {
  const index = (sorted.length - 1) * ratio
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

/** The middle half of a figure across earlier nights: the reader's usual. Needs at least three nights. */
export function usualRange(values: (number | null | undefined)[]): [number, number] | null {
  const sorted = values.filter((value): value is number => value != null && Number.isFinite(value)).sort((a, b) => a - b)
  if (sorted.length < 3) return null
  return [percentile(sorted, 0.25), percentile(sorted, 0.75)]
}

export type Versus = "better" | "worse" | null

/** Whether a night's figure beat the usual range, fell short of it, or sat inside it (null). */
export function versusUsual(value: number | null, range: [number, number] | null, higherIsBetter: boolean): Versus {
  if (value == null || !range) return null
  if (value > range[1]) return higherIsBetter ? "better" : "worse"
  if (value < range[0]) return higherIsBetter ? "worse" : "better"
  return null
}

/** "7h 16m", "8h", "45m". */
export function formatHm(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (hours === 0) return `${rest}m`
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
}
