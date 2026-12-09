import { describe, expect, it } from "vitest"
import {
  PLAUSIBLE_WEIGH_IN_VALUE_WHERE,
  isPlausibleWeighIn,
  plausibleWeighIns,
  validateAlcoholEntry,
  validateCalorieEntry,
  validateRunEntry,
  validateSleepEntry,
  validateStepsEntry,
  validateWeighIn,
  withPlausibleBodyweightEntries,
} from "@/lib/entry-limits"
import { communityWeightTrend } from "@/lib/community-weight-privacy"
import {
  buildWeightTrendSeries,
  resolveRecordLow,
  shouldUpdateStoredRecordLow,
  summarizeWeightTrend,
  type WeightLog,
} from "@/lib/weight-trend"
import { computeWeightRate } from "@/lib/weight-projection"

describe("validateWeighIn", () => {
  it("accepts weights across the generous 50–1000 lb range, inclusive", () => {
    for (const value of [50, 95.5, 220, 480, 1000]) {
      expect(validateWeighIn(value)).toEqual({ ok: true, value })
    }
    expect(validateWeighIn(" 220.4 ")).toEqual({ ok: true, value: 220.4 })
  })

  it("rejects the fat-fingered 219,999 lb weigh-in with a readable message", () => {
    expect(validateWeighIn("219999")).toEqual({
      ok: false,
      error: "Weight must be between 50 and 1000 lbs.",
    })
  })

  it("rejects impossible and non-numeric values", () => {
    for (const raw of [0, -180, 49.9, 1000.1, 2200, Infinity]) {
      expect(validateWeighIn(raw).ok).toBe(false)
    }
    expect(validateWeighIn("")).toEqual({ ok: false, error: "Enter a weight." })
    expect(validateWeighIn("abc")).toEqual({ ok: false, error: "Enter a weight." })
    expect(validateWeighIn(null)).toEqual({ ok: false, error: "Enter a weight." })
  })

  it("checks kg goals against the same range in kilograms", () => {
    expect(validateWeighIn(100, "kg")).toEqual({ ok: true, value: 100 })
    expect(validateWeighIn(23, "kg").ok).toBe(true) // ≈ 50.7 lb
    expect(validateWeighIn(22, "kg")).toEqual({
      ok: false,
      error: "Weight must be between 22.7 and 453.5 kg.",
    })
    expect(validateWeighIn(500, "kg").ok).toBe(false) // ≈ 1102 lb
  })
})

describe("isPlausibleWeighIn / filters", () => {
  it("treats non-numbers as impossible", () => {
    expect(isPlausibleWeighIn(NaN)).toBe(false)
    expect(isPlausibleWeighIn("220")).toBe(false)
    expect(isPlausibleWeighIn(undefined)).toBe(false)
  })

  it("plausibleWeighIns drops only the impossible rows", () => {
    const rows = [{ value: 221 }, { value: 219999 }, { value: 220 }, { value: 0 }]
    expect(plausibleWeighIns(rows, "lbs")).toEqual([{ value: 221 }, { value: 220 }])
  })

  it("strips impossible entries from bodyweight goals only", () => {
    const goals = [
      { category: "bodyweight", unit: "lbs", entries: [{ value: 220 }, { value: 219999 }] },
      { category: "custom", unit: "pages", entries: [{ value: 219999 }] },
    ]
    expect(withPlausibleBodyweightEntries(goals)).toEqual([
      { category: "bodyweight", unit: "lbs", entries: [{ value: 220 }] },
      { category: "custom", unit: "pages", entries: [{ value: 219999 }] },
    ])
  })

  it("the loose DB pre-filter keeps every valid lb or kg weigh-in", () => {
    const { gte, lte } = PLAUSIBLE_WEIGH_IN_VALUE_WHERE
    expect(gte).toBeLessThanOrEqual(50 / 2.2046226218)
    expect(lte).toBe(1000)
    expect(219999).toBeGreaterThan(lte)
  })
})

describe("other manual entries", () => {
  it("steps: allows big days, rejects impossible counts", () => {
    expect(validateStepsEntry(85_000)).toBeNull()
    expect(validateStepsEntry(200_000)).toBeNull()
    expect(validateStepsEntry(2_000_000)).toMatch(/at most 200,000/)
    expect(validateStepsEntry(0)).not.toBeNull()
  })

  it("runs: allows ultramarathons, rejects impossible distance or duration", () => {
    expect(validateRunEntry(160.9, 1700)).toBeNull() // 100 mi in ~28 h
    expect(validateRunEntry(5000, 30)).toMatch(/distance/)
    expect(validateRunEntry(10, 100_000)).toMatch(/duration/)
    expect(validateRunEntry(0, 30)).not.toBeNull()
  })

  it("sleep: allows overnight entries sent as same-day times, rejects > 24 h or bad dates", () => {
    // The log dialog sends bedtime 22:30 and wake 06:30 on the same date.
    expect(validateSleepEntry(new Date("2026-12-08T22:30:00Z"), new Date("2026-12-08T06:30:00Z"))).toBeNull()
    expect(validateSleepEntry(new Date("2026-12-08T22:00:00Z"), new Date("2026-12-09T13:00:00Z"))).toBeNull()
    expect(validateSleepEntry(new Date("2026-12-01T22:00:00Z"), new Date("2026-12-09T06:00:00Z"))).toMatch(/24 hours/)
    expect(validateSleepEntry(new Date("nope"), new Date("2026-12-09T06:00:00Z"))).not.toBeNull()
  })

  it("alcohol: allows a heavy night, rejects impossible quantities", () => {
    expect(validateAlcoholEntry(12, 24)).toBeNull()
    expect(validateAlcoholEntry(5000, 1)).toMatch(/Drinks/)
    expect(validateAlcoholEntry(1, 5000)).toMatch(/units/)
    expect(validateAlcoholEntry(NaN, 1)).not.toBeNull()
  })

  it("calories: allows a feast, rejects impossible energy or macros", () => {
    expect(validateCalorieEntry(8000, { protein: 300, carbs: 900, fat: 400 })).toBeNull()
    expect(validateCalorieEntry(0)).toBeNull()
    expect(validateCalorieEntry(250_000)).toMatch(/at most 20,000/)
    expect(validateCalorieEntry(500, { protein: 50_000 })).toMatch(/^Protein/)
    expect(validateCalorieEntry(-5)).not.toBeNull()
  })
})

describe("weight trends ignore an impossible weigh-in", () => {
  const real: WeightLog[] = [
    { date: "2026-11-12", value: 222.4 },
    { date: "2026-11-19", value: 221.6 },
    { date: "2026-11-26", value: 220.8 },
    { date: "2026-12-03", value: 220.4 },
    { date: "2026-12-08", value: 220 },
  ]
  // The fat-fingered entry, wedged between real weigh-ins on its own day.
  const poisoned: WeightLog[] = [...real.slice(0, 1), { date: "2026-11-14", value: 219999 }, ...real.slice(1)]

  it("community 30-day trend is the same as if the bad row never existed", () => {
    const toCommunity = (logs: WeightLog[]) => logs.map((l) => ({ ...l, unit: "lbs" }))
    const clean = communityWeightTrend(toCommunity(real), "2026-12-09")
    expect(communityWeightTrend(toCommunity(poisoned), "2026-12-09")).toEqual(clean)
    expect(clean?.change).toBe(-2.4)

    // Even when the bad row is the window's first weigh-in (the reported -219,779 case).
    const badFirst = toCommunity([{ date: "2026-11-11", value: 219999 }, ...real])
    expect(communityWeightTrend(badFirst, "2026-12-09")?.change).toBe(-2.4)
  })

  it("smoothed series, summary and record low skip the bad row", () => {
    const cleanPoints = buildWeightTrendSeries(real)
    const points = buildWeightTrendSeries(poisoned)
    expect(points).toEqual(cleanPoints)
    expect(Math.max(...points.map((p) => p.average))).toBeLessThan(230)

    const insight = summarizeWeightTrend(points, resolveRecordLow(poisoned, null), poisoned.at(-1)!)
    expect(insight.currentAverage).toBe(summarizeWeightTrend(cleanPoints, null, real.at(-1)!).currentAverage)
    expect(insight.recordLow).toBe(220)
  })

  it("an impossible low never becomes (or stays) the stored record", () => {
    expect(resolveRecordLow(real, { value: 2.2, date: "2026-11-01" })).toEqual({ value: 220, date: "2026-12-08" })
    expect(shouldUpdateStoredRecordLow({ value: 220, date: "2026-12-08" }, { date: "2026-12-09", value: 0.5 })).toBe(false)
  })

  it("weight-loss rate is unaffected", () => {
    expect(computeWeightRate(poisoned, 30, "2026-12-09")).toEqual(computeWeightRate(real, 30, "2026-12-09"))
  })
})
