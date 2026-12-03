import { describe, expect, it } from "vitest"
import {
  cardioSessionZoneForBpm,
  cardioSessionZones,
  summarizeCardioSessionHeartRate,
} from "@/lib/cardio-session-heart-rate"

const sessionDate = { date: "2026-07-10", birthDate: "1980-07-10" }

describe("cardio session zone thresholds", () => {
  it("prefers the provider's four zones and assigns cutoff values to the higher zone", () => {
    const zones = cardioSessionZones({
      ...sessionDate,
      restingHeartRate: 74,
      thresholdsJson: JSON.stringify([
        { zone: "FAT_BURN", minBpm: 113 },
        { zone: "VIGOROUS", minBpm: 140 },
        { zone: "PEAK", minBpm: 165 },
      ]),
    })
    expect(zones.map(({ minBpm }) => minBpm)).toEqual([0, 113, 140, 165])
    expect([112, 113, 140, 165, 190].map((bpm) => cardioSessionZoneForBpm(bpm, zones).label))
      .toEqual(["Light", "Moderate", "Vigorous", "Peak", "Peak"])
  })

  it("derives Google's reserve cutoffs from age and resting HR, or uses age alone", () => {
    expect(cardioSessionZones({ ...sessionDate, restingHeartRate: 74 }).map(({ minBpm }) => minBpm))
      .toEqual([0, 114, 134, 159])
    expect(cardioSessionZones({ ...sessionDate, thresholdsJson: "[null]" }).map(({ minBpm }) => minBpm))
      .toEqual([0, 87, 122, 148])
  })
})

describe("cardio session heart rate", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 6, 10, 18, minute))
  const source = "google-health"
  const session = { startTime: at(0), endTime: at(22), source, avgHeartRate: null }
  const zones = cardioSessionZones(sessionDate)
  const sample = (minute: number, bpm: number, from = source) => ({ time: at(minute), bpm, source: from })

  it("uses only matching workout buckets, clips the tail, and excludes gaps from percentages", () => {
    const result = summarizeCardioSessionHeartRate(session, [
      sample(20, 160),
      sample(22, 180),
      sample(15, 145, "other"),
      sample(-5, 150),
      sample(0, 115),
    ], zones)
    expect(result?.points.map(({ v }) => v)).toEqual([115, 160])
    expect(result?.averageBpm).toBe(128)
    expect(result?.measuredMinutes).toBe(7)
    expect(result?.zones.map(({ minutes }) => minutes)).toEqual([0, 5, 0, 2])
    expect(result?.zones[1].percent).toBeCloseTo(500 / 7)
    expect(result?.zones.reduce((total, zone) => total + zone.percent, 0)).toBeCloseTo(100)
  })

  it("prefers the reported average and never infers a chart or zones from it", () => {
    const withAverage = { ...session, avgHeartRate: 147 }
    expect(summarizeCardioSessionHeartRate(withAverage, [sample(0, 100)], zones)?.averageBpm).toBe(147)
    expect(summarizeCardioSessionHeartRate(withAverage, [], zones))
      .toEqual({ averageBpm: 147, points: [], zones: [], measuredMinutes: 0 })
  })

  it("omits heart rate when unavailable and ignores samples near manual log timestamps", () => {
    expect(summarizeCardioSessionHeartRate(session, [], zones)).toBeNull()
    expect(summarizeCardioSessionHeartRate({ ...session, source: null }, [sample(0, 150)], zones)).toBeNull()
  })
})
