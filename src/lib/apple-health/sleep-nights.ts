/**
 * Turning Apple Health's sleep samples into nights, on the phone (pure, so it is tested here).
 *
 * Health holds one record of the night per app that wrote one: the Watch's (with stages), the
 * iPhone's sleep schedule (in bed only), a sleep app's. Each app's samples are grouped into
 * sleeps (a gap over two hours starts a new one); where two apps recorded the same sleep, the
 * fuller record wins (more time asleep, then the one with stages); and each wake-up day keeps
 * its longest sleep, so a nap the same afternoon stays out.
 */
import type { AppleHealthSleepNight, AppleHealthSleepStage } from "@/lib/apple-health/types"

/** HealthKit's HKCategoryValueSleepAnalysis raw values. */
export const SLEEP_VALUE = {
  inBed: 0,
  asleepUnspecified: 1,
  awake: 2,
  asleepCore: 3,
  asleepDeep: 4,
  asleepREM: 5,
} as const

export type SleepSlice = {
  /** Epoch ms. */
  start: number
  end: number
  value: number
  /** The app that wrote it (bundle id or name). */
  source: string
}

const ASLEEP = new Set<number>([
  SLEEP_VALUE.asleepUnspecified,
  SLEEP_VALUE.asleepCore,
  SLEEP_VALUE.asleepDeep,
  SLEEP_VALUE.asleepREM,
])

const STAGE: Partial<Record<number, AppleHealthSleepStage["type"]>> = {
  [SLEEP_VALUE.awake]: "AWAKE",
  [SLEEP_VALUE.asleepCore]: "LIGHT",
  [SLEEP_VALUE.asleepDeep]: "DEEP",
  [SLEEP_VALUE.asleepREM]: "REM",
}

/** Gaps longer than this split an app's samples into separate sleeps. */
export const NIGHT_GAP_MS = 2 * 60 * 60_000
/** Less sleep than this is noise (a few minutes on the sofa), not a sleep. */
export const MIN_ASLEEP_MS = 20 * 60_000

type Night = { start: number; end: number; asleepMs: number; staged: boolean; slices: SleepSlice[] }

/** Time covered by intervals that may overlap. */
export function coveredMs(slices: { start: number; end: number }[]): number {
  const sorted = [...slices].sort((a, b) => a.start - b.start)
  let total = 0
  let runStart = 0
  let runEnd = -Infinity
  for (const s of sorted) {
    if (s.start > runEnd) {
      if (runEnd > runStart) total += runEnd - runStart
      runStart = s.start
      runEnd = s.end
    } else if (s.end > runEnd) {
      runEnd = s.end
    }
  }
  if (runEnd > runStart) total += runEnd - runStart
  return total
}

function toNight(slices: SleepSlice[]): Night | null {
  const asleepMs = coveredMs(slices.filter((s) => ASLEEP.has(s.value)))
  // In bed and nothing else (the phone's sleep schedule without a watch) says nothing about sleep.
  if (asleepMs < MIN_ASLEEP_MS) return null
  return {
    start: Math.min(...slices.map((s) => s.start)),
    end: Math.max(...slices.map((s) => s.end)),
    asleepMs,
    staged: slices.some((s) => s.value === SLEEP_VALUE.asleepCore || s.value === SLEEP_VALUE.asleepDeep || s.value === SLEEP_VALUE.asleepREM),
    slices,
  }
}

/**
 * The nights to send. `dayOf` gives the phone's local calendar day (yyyy-MM-dd) of a moment;
 * nights whose wake-up day falls outside `firstDay`..`lastDay` are left out.
 */
export function sleepNights(
  samples: readonly SleepSlice[],
  opts: { firstDay: string; lastDay: string; dayOf: (ms: number) => string },
): AppleHealthSleepNight[] {
  const bySource = new Map<string, SleepSlice[]>()
  for (const s of samples) {
    if (!(s.end > s.start)) continue
    const list = bySource.get(s.source) ?? []
    list.push(s)
    bySource.set(s.source, list)
  }

  const nights: Night[] = []
  for (const list of bySource.values()) {
    list.sort((a, b) => a.start - b.start)
    let current: SleepSlice[] = []
    let currentEnd = -Infinity
    for (const slice of list) {
      if (current.length > 0 && slice.start - currentEnd > NIGHT_GAP_MS) {
        const night = toNight(current)
        if (night) nights.push(night)
        current = []
        currentEnd = -Infinity
      }
      current.push(slice)
      currentEnd = Math.max(currentEnd, slice.end)
    }
    const last = current.length > 0 ? toNight(current) : null
    if (last) nights.push(last)
  }

  // Where two apps recorded the same sleep, the fuller record wins.
  nights.sort((a, b) => b.asleepMs - a.asleepMs || Number(b.staged) - Number(a.staged))
  const kept: Night[] = []
  for (const night of nights) {
    if (!kept.some((k) => night.start < k.end && k.start < night.end)) kept.push(night)
  }

  // One sleep per wake-up day: the longest (they are in that order already).
  const byDay = new Map<string, Night>()
  for (const night of kept) {
    const day = opts.dayOf(night.end)
    if (day < opts.firstDay || day > opts.lastDay || byDay.has(day)) continue
    byDay.set(day, night)
  }

  return [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, night]) => {
      const stages = night.staged
        ? night.slices
            .filter((s) => STAGE[s.value] != null)
            .sort((a, b) => a.start - b.start)
            .map((s) => ({
              type: STAGE[s.value] as AppleHealthSleepStage["type"],
              startTime: new Date(s.start).toISOString(),
              endTime: new Date(s.end).toISOString(),
            }))
        : undefined
      return {
        id: new Date(night.start).toISOString(),
        day,
        bedtime: new Date(night.start).toISOString(),
        wakeTime: new Date(night.end).toISOString(),
        asleepMinutes: Math.round(night.asleepMs / 60_000),
        inBedMinutes: Math.round((night.end - night.start) / 60_000),
        stages,
      }
    })
}
