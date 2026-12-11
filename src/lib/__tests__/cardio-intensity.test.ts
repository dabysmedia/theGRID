import { describe, expect, it } from "vitest"
import { classifyCardioIntensity, isCardioIntensityKey } from "@/lib/cardio-intensity"

const ZONES = [
  { key: "LIGHT", minBpm: 0 },
  { key: "MODERATE", minBpm: 95 },
  { key: "VIGOROUS", minBpm: 133 },
  { key: "PEAK", minBpm: 162 },
]

/** A heart-rate summary with these minutes in light / moderate / vigorous / peak. */
function measured(light: number, moderate: number, vigorous: number, peak: number, averageBpm = 130) {
  const minutes = { LIGHT: light, MODERATE: moderate, VIGOROUS: vigorous, PEAK: peak }
  const total = light + moderate + vigorous + peak
  return {
    averageBpm,
    measuredMinutes: total,
    zones: Object.entries(minutes).map(([key, value]) => ({ key, minutes: value })),
  }
}

const session = (heartRate: ReturnType<typeof measured> | null, extra: { activityType?: string; minutes?: number; averageBpm?: number | null } = {}) =>
  classifyCardioIntensity({
    activityType: extra.activityType ?? "cycling",
    minutes: extra.minutes ?? 40,
    averageBpm: extra.averageBpm,
    heartRate,
    zones: ZONES,
  })

describe("classifyCardioIntensity from time in zones", () => {
  it("calls mostly moderate, little hard time LISS", () => {
    expect(session(measured(5, 30, 5, 0))).toEqual({ key: "liss", basis: "zones" })
  })

  it("calls mostly light recovery", () => {
    expect(session(measured(28, 10, 2, 0))).toEqual({ key: "recovery", basis: "zones" })
  })

  it("calls a large share of vigorous time tempo", () => {
    expect(session(measured(2, 18, 20, 0))).toEqual({ key: "tempo", basis: "zones" })
  })

  it("calls long time at peak, or nearly all hard time with some peak, threshold", () => {
    expect(session(measured(0, 8, 18, 14))).toEqual({ key: "threshold", basis: "zones" })
    expect(session(measured(0, 4, 30, 6))).toEqual({ key: "threshold", basis: "zones" })
  })

  it("calls peak efforts with easy time between them HIIT", () => {
    expect(session(measured(6, 10, 16, 8))).toEqual({ key: "hiit", basis: "zones" })
  })

  it("keeps a session logged as HIIT as HIIT when it had real hard time", () => {
    expect(session(measured(5, 20, 12, 3), { activityType: "hiit" })).toEqual({ key: "hiit", basis: "zones" })
  })

  it("lets the zones overrule a HIIT log that never got hard", () => {
    expect(session(measured(10, 28, 2, 0), { activityType: "hiit" })).toEqual({ key: "liss", basis: "zones" })
  })
})

describe("classifyCardioIntensity without enough samples", () => {
  const thin = measured(0, 0, 4, 0, 150)

  it("uses the average heart rate when samples cover too little of the session", () => {
    expect(session(thin, { minutes: 40 })).toEqual({ key: "tempo", basis: "average" })
  })

  it("places the average in its zone", () => {
    const average = (bpm: number) => session(null, { averageBpm: bpm })?.key
    expect(average(90)).toBe("recovery")
    expect(average(120)).toBe("liss")
    expect(average(140)).toBe("tempo")
    expect(average(170)).toBe("threshold")
  })

  it("keeps a HIIT log as HIIT, since an average hides intervals", () => {
    expect(session(null, { activityType: "hiit", averageBpm: 120 })).toEqual({ key: "hiit", basis: "activity" })
    expect(session(null, { activityType: "hiit" })).toEqual({ key: "hiit", basis: "activity" })
  })

  it("has no type without any heart rate", () => {
    expect(session(null)).toBeNull()
    expect(session(null, { averageBpm: 0 })).toBeNull()
  })

  it("has no type from an average without zone bounds", () => {
    expect(
      classifyCardioIntensity({ activityType: "rowing", minutes: 30, averageBpm: 140, heartRate: null, zones: [] }),
    ).toBeNull()
  })
})

describe("isCardioIntensityKey", () => {
  it("accepts only known keys", () => {
    expect(isCardioIntensityKey("liss")).toBe(true)
    expect(isCardioIntensityKey("LISS")).toBe(false)
    expect(isCardioIntensityKey(null)).toBe(false)
  })
})
