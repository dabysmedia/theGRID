import { describe, expect, it } from "vitest"
import {
  cardioDisplayHeartRate,
  cardioLineDetails,
  cardioSessionAverageBpm,
} from "@/lib/cardio"
import { averageHeartRateFromSamples } from "@/lib/cardio-session-heart-rate"
import { communityCardioFromEntry } from "@/lib/community"

describe("cardio line heart rate", () => {
  it("only yields a bpm for a real positive value, never a placeholder zero", () => {
    expect(cardioDisplayHeartRate(127.6)).toBe(128)
    for (const missing of [null, undefined, 0, -5, Number.NaN]) {
      expect(cardioDisplayHeartRate(missing)).toBeNull()
    }
  })

  it("renders minutes and avg bpm on the line, never a stored distance", () => {
    const session = { minutes: 47.2, miles: 0.0412, avgHeartRate: 128 }
    const details = cardioLineDetails(session)
    expect(details).toEqual({ minutes: "47 min", heartRate: "128 bpm" })
    expect(Object.values(details).join(" · ")).not.toMatch(/\bmi\b|0\.04/)
  })

  it("leaves the heart rate off the line when the session has none", () => {
    for (const avgHeartRate of [null, undefined, 0]) {
      expect(cardioLineDetails({ minutes: 47, avgHeartRate }).heartRate).toBeNull()
    }
  })

  it("own cardio list uses the stored average, else the sample-derived one", () => {
    expect(cardioSessionAverageBpm({ avgHeartRate: 131, heartRate: { averageBpm: 120 } })).toBe(131)
    expect(cardioSessionAverageBpm({ avgHeartRate: null, heartRate: { averageBpm: 120 } })).toBe(120)
    expect(cardioSessionAverageBpm({ avgHeartRate: 0 })).toBeNull()
    expect(cardioSessionAverageBpm({ avgHeartRate: null, heartRate: null })).toBeNull()
  })
})

describe("community member-card cardio payload", () => {
  const bike = {
    displayName: null,
    activityType: "stationary_bike",
    minutes: 47,
    distanceMeters: 64,
    avgHeartRate: 128,
  }

  it("includes the average HR when the session has one", () => {
    const line = communityCardioFromEntry(bike)
    expect(line.avgHeartRate).toBe(128)
    expect(line.minutes).toBe(47)
    expect(line.miles).toBeCloseTo(0.04, 2)
  })

  it("keeps the distance in the payload but leaves it off the rendered member-card line", () => {
    const line = communityCardioFromEntry(bike)
    expect(line.miles).not.toBeNull()
    expect(cardioLineDetails(line)).toEqual({ minutes: "47 min", heartRate: "128 bpm" })
  })

  it("carries null (not 0) when the source reported no HR", () => {
    expect(communityCardioFromEntry({ ...bike, avgHeartRate: null }).avgHeartRate).toBeNull()
    expect(communityCardioFromEntry({ ...bike, avgHeartRate: 0 }).avgHeartRate).toBeNull()
  })
})

describe("averageHeartRateFromSamples (Google Health sessions without a summary HR)", () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 5, 18, minute))
  const window = { startTime: at(0), endTime: at(47) }
  const every5 = (bpm: (minute: number) => number) =>
    Array.from({ length: 10 }, (_, i) => ({ time: at(i * 5), bpm: bpm(i * 5) }))

  it("time-weights the samples inside a 47 minute ride", () => {
    // 0..45 every 5 min; the last sample only covers 2 minutes to the end of the session.
    const samples = every5((minute) => (minute < 45 ? 120 : 160))
    expect(averageHeartRateFromSamples(window, samples)).toBe(Math.round((45 * 120 + 2 * 160) / 47))
  })

  it("ignores samples outside the window and non-positive readings", () => {
    const samples = [
      ...every5(() => 130),
      { time: at(-10), bpm: 60 },
      { time: at(50), bpm: 60 },
      { time: at(12), bpm: 0 },
    ]
    expect(averageHeartRateFromSamples(window, samples)).toBe(130)
  })

  it("returns null with no samples or too little of the session covered", () => {
    expect(averageHeartRateFromSamples(window, [])).toBeNull()
    expect(averageHeartRateFromSamples(window, [{ time: at(40), bpm: 150 }])).toBeNull()
    expect(averageHeartRateFromSamples({ startTime: at(5), endTime: at(5) }, every5(() => 120)))
      .toBeNull()
  })
})
