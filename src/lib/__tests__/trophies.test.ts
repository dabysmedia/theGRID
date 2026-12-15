import { describe, expect, it } from "vitest"
import {
  dailyRecords,
  evaluateTrophies,
  FORM_LABEL,
  SERIES_META,
  formatTrophyProgress,
  resolveShowcase,
  sanitizeShowcase,
  SHOWCASE_SIZE,
  trophiesInCaseOrder,
  trophyById,
  TROPHIES,
  type TrophyFacts,
} from "@/lib/trophies"

const NONE: TrophyFacts = {
  checkIns: 0,
  bestStreak: 0,
  bestGoalStreak: 0,
  perfectDays: 0,
  sDays: 0,
  bestARun: 0,
  fullLogDays: 0,
  consistencyScore: 0,
  level: 0,
  runs: 0,
  longestRunKm: 0,
  runMiles: 0,
  rides: 0,
  longestRideKm: 0,
  rideKm: 0,
  rideMinutes: 0,
  bestStepsDay: 0,
  bestStepStreak: 0,
  totalSteps: 0,
  workouts: 0,
  bestLiftWeek: 0,
  nights: 0,
  foodDays: 0,
  journal: 0,
  weighIns: 0,
  habits: 0,
  dayWins: 0,
  weekWins: 0,
  podiumWeeks: 0,
}

const reached = (facts: Partial<TrophyFacts>) =>
  evaluateTrophies({ ...NONE, ...facts })
    .filter((trophy) => trophy.reached)
    .map((trophy) => trophy.id)

describe("trophy catalog", () => {
  it("has unique ids and positive targets", () => {
    expect(new Set(TROPHIES.map((t) => t.id)).size).toBe(TROPHIES.length)
    for (const trophy of TROPHIES) expect(trophy.target).toBeGreaterThan(0)
  })

  it("orders the case by series, then tier", () => {
    const order = trophiesInCaseOrder().map((t) => t.id)
    expect(order.slice(0, 6)).toEqual(["run_first", "run_5k", "run_10k", "run_half", "run_100mi", "run_full"])
    expect(order).toHaveLength(TROPHIES.length)
  })

  it("gives every series a few trophies and mixes the forms", () => {
    for (const series of Object.keys(SERIES_META)) {
      expect(TROPHIES.filter((t) => t.series === series).length).toBeGreaterThanOrEqual(3)
    }
    const forms = new Set(TROPHIES.map((t) => t.form))
    expect(forms.size).toBe(Object.keys(FORM_LABEL).length)
    for (const series of ["run", "ride", "lift", "steps", "log"]) {
      expect(new Set(TROPHIES.filter((t) => t.series === series).map((t) => t.form)).size).toBeGreaterThanOrEqual(3)
    }
  })
})

describe("evaluateTrophies", () => {
  it("earns nothing from nothing", () => {
    expect(reached({})).toEqual([])
  })

  it("awards race medals by the longest single run, with a hair of GPS slack", () => {
    expect(reached({ longestRunKm: 4.995 })).toEqual(["run_5k"])
    expect(reached({ longestRunKm: 4.9 })).toEqual([])
    expect(reached({ longestRunKm: 21.1 })).toEqual(["run_5k", "run_10k", "run_half"])
  })

  it("caps progress at the target once reached and reports it while locked", () => {
    const byId = new Map(evaluateTrophies({ ...NONE, bestStreak: 12 }).map((t) => [t.id, t]))
    expect(byId.get("streak_7")).toMatchObject({ reached: true, current: 7, target: 7 })
    expect(byId.get("streak_30")).toMatchObject({ reached: false, current: 12, target: 30 })
  })

  it("awards rides by the longest ride, the distance and the time", () => {
    expect(reached({ rides: 1 })).toEqual(["ride_first"])
    expect(reached({ rides: 3, longestRideKm: 24.995, rideKm: 60, rideMinutes: 1200 })).toEqual([
      "ride_first",
      "ride_25k",
      "ride_hours",
    ])
  })

  it("awards the everyday logging", () => {
    expect(reached({ foodDays: 7, journal: 10, weighIns: 30, habits: 100 })).toEqual([
      "log_food_7",
      "log_journal_10",
      "log_weigh_30",
      "log_habits_100",
    ])
  })

  it("treats a missing or broken fact as zero", () => {
    expect(reached({ workouts: Number.NaN, nights: -4 })).toEqual([])
  })
})

describe("showcase", () => {
  const awards = [
    { trophyId: "first_spark", earnedAt: "2026-12-01T00:00:00.000Z", showcaseSlot: null },
    { trophyId: "run_10k", earnedAt: "2026-12-02T00:00:00.000Z", showcaseSlot: null },
    { trophyId: "s_rank", earnedAt: "2026-12-03T00:00:00.000Z", showcaseSlot: null },
    { trophyId: "streak_7", earnedAt: "2026-12-04T00:00:00.000Z", showcaseSlot: null },
    { trophyId: "retired_trophy", earnedAt: "2026-12-05T00:00:00.000Z", showcaseSlot: null },
  ]

  it("picks the rarest, then newest, when none are pinned", () => {
    expect(resolveShowcase(awards)).toEqual({ ids: ["s_rank", "run_10k", "streak_7"], pinned: false })
  })

  it("keeps the pinned ones in slot order", () => {
    const pinned = awards.map((a) =>
      a.trophyId === "first_spark" ? { ...a, showcaseSlot: 1 } : a.trophyId === "streak_7" ? { ...a, showcaseSlot: 0 } : a,
    )
    expect(resolveShowcase(pinned)).toEqual({ ids: ["streak_7", "first_spark"], pinned: true })
  })

  it("sanitizes a requested showcase to earned, known, unique ids", () => {
    const earned = new Set(["run_5k", "run_10k", "streak_7", "s_rank", "made_up"])
    expect(sanitizeShowcase(["run_5k", "run_5k", "lift_250", "made_up", "streak_7", "s_rank", "run_10k"], earned)).toEqual([
      "run_5k",
      "streak_7",
      "s_rank",
    ])
    expect(sanitizeShowcase([], earned)).toEqual([])
    expect(sanitizeShowcase("run_5k", earned)).toBeNull()
    expect(sanitizeShowcase([1, 2], earned)).toBeNull()
    expect(SHOWCASE_SIZE).toBe(3)
  })
})

describe("formatTrophyProgress", () => {
  it("reads naturally per unit", () => {
    expect(formatTrophyProgress(trophyById("run_10k")!, 6.47)).toBe("6.4 of 10 km")
    expect(formatTrophyProgress(trophyById("streak_30")!, 12)).toBe("12 of 30 days")
    expect(formatTrophyProgress(trophyById("level_5")!, 3)).toBe("Level 3 of 5")
    expect(formatTrophyProgress(trophyById("signal_lock")!, 61.7)).toBe("61% of 80%")
    expect(formatTrophyProgress(trophyById("steps_million")!, 412345)).toBe("412,345 of 1,000,000 steps")
  })
})

describe("dailyRecords", () => {
  const days = (entries: [string, number, number][]) =>
    new Map(entries.map(([day, steps, workouts]) => [day, { steps, workouts }]))

  it("counts 10k-step days in a row, broken by a gap or a short day", () => {
    const records = dailyRecords(
      days([
        ["2026-12-01", 12000, 0],
        ["2026-12-02", 10000, 0],
        ["2026-12-03", 9000, 0],
        ["2026-12-04", 11000, 0],
        ["2026-12-05", 15000, 0],
        ["2026-12-06", 16000, 0],
        ["2026-12-08", 21000, 0],
      ]),
    )
    expect(records).toEqual({ bestStepsDay: 21000, bestStepStreak: 3, bestLiftWeek: 0 })
  })

  it("adds workouts up by Monday-to-Sunday week", () => {
    // 2026-12-07 is a Monday.
    const records = dailyRecords(
      days([
        ["2026-12-06", 0, 2],
        ["2026-12-07", 0, 1],
        ["2026-12-09", 0, 2],
        ["2026-12-13", 0, 1],
        ["2026-12-14", 0, 3],
      ]),
    )
    expect(records.bestLiftWeek).toBe(4)
  })
})
