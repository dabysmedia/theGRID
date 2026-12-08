import { describe, expect, it } from "vitest"
import { computeReadinessScore, rhrSubScore } from "@/lib/readiness-score"
import { storedSleepScore } from "@/lib/sleep-score"

describe("rhrSubScore (audit W6)", () => {
  it("is centred at 0.5 on baseline", () => {
    expect(rhrSubScore(60, 60)).toBe(0.5)
  })

  it("gives full credit ~8 bpm below baseline and zero ~8 bpm above", () => {
    expect(rhrSubScore(52, 60)).toBe(1)
    expect(rhrSubScore(68, 60)).toBe(0)
    expect(rhrSubScore(56, 60)).toBeCloseTo(0.75)
    expect(rhrSubScore(64, 60)).toBeCloseTo(0.25)
  })

  it("clamps beyond the 16 bpm span", () => {
    expect(rhrSubScore(40, 60)).toBe(1)
    expect(rhrSubScore(80, 60)).toBe(0)
  })

  it("puts a day at both baselines at 50 readiness, not above it", () => {
    expect(
      computeReadinessScore({
        hrvMs: 50,
        restingHeartRate: 60,
        hrvBaselineSamples: [50],
        rhrBaselineSamples: [60],
      }),
    ).toBe(50)
  })
})

describe("unscored sleep (audit W2/W4)", () => {
  it("never turns the placeholder quality into a score", () => {
    expect(storedSleepScore({ score: null, quality: 3 } as { score: null })).toBeNull()
    expect(storedSleepScore({ score: undefined })).toBeNull()
    expect(storedSleepScore(null)).toBeNull()
    expect(storedSleepScore({ score: 82 })).toBe(82)
    expect(storedSleepScore({ score: Number.NaN })).toBeNull()
  })

  it("drops the sleep term from readiness when the night is unscored", () => {
    const vitals = {
      hrvMs: 50,
      restingHeartRate: 64,
      hrvBaselineSamples: [50],
      rhrBaselineSamples: [60],
    }
    const withoutSleep = computeReadinessScore({ ...vitals, sleepScore: null })
    // HRV 0.5 × 0.4 + RHR 0.25 × 0.3, renormalised over 0.7.
    expect(withoutSleep).toBe(Math.round(((0.5 * 0.4 + 0.25 * 0.3) / 0.7) * 100))
    // The old fallback fed 60 in for the placeholder quality 3; that must not happen.
    expect(withoutSleep).not.toBe(computeReadinessScore({ ...vitals, sleepScore: 60 }))
    expect(computeReadinessScore({ sleepScore: null })).toBeNull()
  })
})
