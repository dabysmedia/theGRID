/**
 * Numbers behind the hub feed's Weight and Protocol cards.
 *
 * Pure: the cards hand in what the APIs already return and draw what comes
 * back, so the windowing and the edge cases can be unit-tested.
 */

import { addDaysToYmd } from "@/lib/steps-day"
import type { WeightTrendPoint } from "@/lib/weight-trend"

/** Days the weight card's chart covers. */
export const WEIGHT_FEED_DAYS = 30

export interface WeightFeedWindow {
  /** The series inside the window, oldest first. */
  points: WeightTrendPoint[]
  /** First day of the window, yyyy-MM-dd (the chart's left edge). */
  from: string
  /** Last day of the window, yyyy-MM-dd (the chart's right edge). */
  to: string
  /** Calendar days the window spans (the x-axis length). */
  days: number
  /** Days with a weigh-in. */
  weighIns: number
  /** Trend (smoothed) weight where the window opens and closes. */
  first: number | null
  last: number | null
  /** `last - first`, to one decimal. Negative = lost. */
  change: number | null
  /** Lowest and highest value drawn (weigh-ins and trend), for the y-axis. */
  low: number | null
  high: number | null
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * The last `days` calendar days of the trend series, ending on its latest
 * point. Returns an empty window when there is nothing to draw.
 */
export function weightFeedWindow(
  series: WeightTrendPoint[],
  days: number = WEIGHT_FEED_DAYS,
): WeightFeedWindow {
  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date))
  const latest = sorted[sorted.length - 1]
  if (!latest) {
    return { points: [], from: "", to: "", days, weighIns: 0, first: null, last: null, change: null, low: null, high: null }
  }
  const from = addDaysToYmd(latest.date, -(days - 1))
  const points = sorted.filter((point) => point.date >= from)
  const drawn = points.flatMap((point) => (point.raw != null ? [point.raw, point.average] : [point.average]))
  const first = points[0].average
  const last = latest.average
  return {
    points,
    from,
    to: latest.date,
    days,
    weighIns: points.filter((point) => point.raw != null).length,
    first,
    last,
    change: points.length > 1 ? round1(last - first) : null,
    low: Math.min(...drawn),
    high: Math.max(...drawn),
  }
}

/** Position of `date` inside a window as a 0…1 fraction of its width. */
export function weightFeedX(window: Pick<WeightFeedWindow, "from" | "days">, date: string): number {
  if (!window.from || window.days <= 1) return 1
  const day = (value: string) => {
    const [y, m, d] = value.split("-").map(Number)
    return Date.UTC(y, m - 1, d) / 86_400_000
  }
  return Math.min(1, Math.max(0, (day(date) - day(window.from)) / (window.days - 1)))
}

export interface WeightWeekChange {
  /** First and last day of the week, yyyy-MM-dd. */
  from: string
  to: string
  /** Trend change across the week, to one decimal; null when the series does not reach back that far. */
  change: number | null
}

/**
 * The trend's change over each of the last `weeks` seven-day spans, oldest
 * first, the last one ending on the series' latest day. Uses the smoothed
 * trend, so a single heavy morning does not read as a bad week.
 */
export function weightWeeklyChanges(series: WeightTrendPoint[], weeks = 4): WeightWeekChange[] {
  const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date))
  const latest = sorted[sorted.length - 1]
  if (!latest) return []
  /** The trend on `ymd`: the last point on or before it. */
  const trendOn = (ymd: string) => {
    let found: number | null = null
    for (const point of sorted) {
      if (point.date > ymd) break
      found = point.average
    }
    return found
  }
  const result: WeightWeekChange[] = []
  for (let back = weeks - 1; back >= 0; back--) {
    const to = addDaysToYmd(latest.date, -7 * back)
    const before = addDaysToYmd(to, -7)
    const end = trendOn(to)
    const begin = trendOn(before)
    result.push({
      from: addDaysToYmd(before, 1),
      to,
      change: end != null && begin != null ? round1(end - begin) : null,
    })
  }
  return result
}

export interface WeightGoalProgress {
  /** 0…1 of the way from the starting weight to the goal. */
  fraction: number
  /** Still to go, in the goal's unit, to one decimal. 0 once reached. */
  remaining: number
  /** Covered so far (positive = moved toward the goal). */
  covered: number
  reached: boolean
}

/**
 * How far along the road from `start` to `target` the current weight is.
 * Works for cutting and gaining alike; null when there is no road to measure
 * (no start, no goal, or the two are the same).
 */
export function weightGoalProgress({
  start,
  current,
  target,
}: {
  start: number | null | undefined
  current: number | null | undefined
  target: number | null | undefined
}): WeightGoalProgress | null {
  if (start == null || current == null || target == null) return null
  if (![start, current, target].every(Number.isFinite) || target <= 0 || start === target) return null
  const road = target - start
  const covered = (current - start) / road
  const reached = covered >= 1
  return {
    fraction: Math.min(1, Math.max(0, covered)),
    remaining: reached ? 0 : round1(Math.abs(target - current)),
    covered: round1((current - start) * Math.sign(road)),
    reached,
  }
}

export interface DoseCycle {
  /** Days in one cycle. */
  interval: number
  /** Whole days since the last dose, capped at the interval. */
  elapsed: number
  /** 0…1 through the cycle. */
  fraction: number
  /** Days past due (0 when on time). */
  late: number
}

/**
 * Where a dosing cycle stands, from the days left until the next dose
 * (negative once overdue).
 */
export function doseCycle(daysUntil: number, intervalDays: number): DoseCycle {
  const interval = Math.max(1, Math.round(intervalDays))
  const elapsed = Math.min(interval, Math.max(0, interval - Math.round(daysUntil)))
  return {
    interval,
    elapsed,
    fraction: elapsed / interval,
    late: Math.max(0, -Math.round(daysUntil)),
  }
}

export type UsualVerdict = "better" | "usual" | "worse"

export interface UsualComparison {
  /** Mean of the history, rounded. */
  usual: number
  /** Lowest and highest value in the history: the person's normal range. */
  low: number
  high: number
  /** `value - usual`, rounded. */
  delta: number
  verdict: UsualVerdict
}

/**
 * Where today's value sits against the person's own recent history, so a card
 * can say "13 above your usual" instead of leaving a bare number.
 *
 * `tolerance` is how far from the mean still counts as usual. Null when there
 * is no value or fewer than `minSamples` days to compare it with.
 */
export function compareToUsual(
  value: number | null | undefined,
  history: Array<number | null | undefined>,
  {
    higherIsBetter,
    tolerance,
    minSamples = 3,
  }: { higherIsBetter: boolean; tolerance: number; minSamples?: number },
): UsualComparison | null {
  if (value == null || !Number.isFinite(value)) return null
  const known = history.filter((entry): entry is number => entry != null && Number.isFinite(entry))
  if (known.length < minSamples) return null
  const usual = Math.round(known.reduce((sum, entry) => sum + entry, 0) / known.length)
  const delta = Math.round(value - usual)
  const verdict: UsualVerdict =
    Math.abs(delta) <= tolerance ? "usual" : delta > 0 === higherIsBetter ? "better" : "worse"
  return { usual, low: Math.round(Math.min(...known)), high: Math.round(Math.max(...known)), delta, verdict }
}

export interface DoseHistory {
  /** Oldest first; `stepped` marks a dose that differs from the one before it. */
  doses: Array<{ doseMg: number; injectedAt: string; stepped: boolean }>
  /** The dose being taken now. */
  current: number
  /** Doses in a row at the current amount. */
  steadyFor: number
  /** When the current amount started (first dose of the run). */
  since: string
  /** The amount before the current one; null when it has never changed. */
  previous: number | null
}

/**
 * Reads a list of doses (any order) as a story: what the dose is now, how long
 * it has been that, and what it was before.
 */
export function doseHistory(entries: Array<{ doseMg: number; injectedAt: string }>): DoseHistory | null {
  const sorted = [...entries].sort((a, b) => a.injectedAt.localeCompare(b.injectedAt))
  const latest = sorted[sorted.length - 1]
  if (!latest) return null
  const doses = sorted.map((entry, index) => ({
    doseMg: entry.doseMg,
    injectedAt: entry.injectedAt,
    stepped: index > 0 && entry.doseMg !== sorted[index - 1].doseMg,
  }))
  let start = doses.length - 1
  while (start > 0 && !doses[start].stepped) start -= 1
  return {
    doses,
    current: latest.doseMg,
    steadyFor: doses.length - start,
    since: doses[start].injectedAt,
    previous: start > 0 ? doses[start - 1].doseMg : null,
  }
}
