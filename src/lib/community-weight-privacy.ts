import { addDaysToYmd } from "@/lib/steps-day"
import type { CommunityMonth, CommunityWeight, CommunityWeightTrend } from "@/lib/community"
import { isPlausibleWeighIn } from "@/lib/entry-limits"

/** Days covered by a private member's community weight trend (ending on the trend day). */
export const WEIGHT_TREND_WINDOW_DAYS = 30

const LB_PER_KG = 2.2046226218

function unitKey(unit: string): "lb" | "kg" | string {
  if (/^lbs?$/i.test(unit.trim())) return "lb"
  if (/^kgs?$/i.test(unit.trim())) return "kg"
  return unit.trim().toLowerCase()
}

/** `value` expressed in `unit`, or null when the two units aren't lb/kg-convertible. */
function inUnit(value: number, from: string, to: string): number | null {
  const a = unitKey(from)
  const b = unitKey(to)
  if (a === b) return value
  if (a === "kg" && b === "lb") return value * LB_PER_KG
  if (a === "lb" && b === "kg") return value / LB_PER_KG
  return null
}

/**
 * Change between a member's first and last weigh-in day within the 30 days ending on
 * `endDay` (inclusive). Several entries on one day collapse to that day's last entry, so
 * `weighIns` should be ordered oldest → newest (as the community route queries them).
 * Returns null — no weight info at all — with fewer than two weigh-in days in the window
 * or units that can't be compared.
 */
export function communityWeightTrend(
  weighIns: CommunityWeight[],
  endDay: string,
  windowDays = WEIGHT_TREND_WINDOW_DAYS,
): CommunityWeightTrend | null {
  const startDay = addDaysToYmd(endDay, -(windowDays - 1))
  const byDay = new Map<string, CommunityWeight>()
  for (const entry of weighIns) {
    // Impossible weigh-ins (any source) never anchor either end of the trend.
    if (entry.date < startDay || entry.date > endDay || !isPlausibleWeighIn(entry.value, entry.unit)) {
      continue
    }
    byDay.set(entry.date, entry)
  }
  const days = [...byDay.keys()].sort()
  if (days.length < 2) return null
  const first = byDay.get(days[0])!
  const last = byDay.get(days[days.length - 1])!
  const start = inUnit(first.value, first.unit, last.unit)
  if (start == null) return null
  const change = Math.round((last.value - start) * 10) / 10
  return {
    change: Object.is(change, -0) ? 0 : change,
    unit: last.unit,
    from: first.date,
    to: last.date,
    windowDays,
  }
}

/**
 * Strips every absolute weigh-in value belonging to a weight-private member from a
 * community payload (member `previousWeights` and each day's `weights`) and puts their
 * 30-day trend on the member instead. The viewer's own data is left alone, and members
 * with the setting off are untouched (no new fields), so their payload is unchanged.
 */
export function applyCommunityWeightPrivacy(
  data: CommunityMonth,
  options: {
    viewerId: string
    privateIds: ReadonlySet<string>
    trends: ReadonlyMap<string, CommunityWeightTrend | null>
  },
): CommunityMonth {
  const hidden = new Set([...options.privateIds].filter((id) => id !== options.viewerId))
  if (!hidden.size) return data
  for (const member of data.members) {
    if (!hidden.has(member.id)) continue
    member.previousWeights = []
    member.weightPrivate = true
    member.weightTrend = options.trends.get(member.id) ?? null
  }
  for (const members of Object.values(data.days)) {
    for (const [userId, activity] of Object.entries(members)) {
      if (hidden.has(userId)) activity.weights = []
    }
  }
  return data
}
