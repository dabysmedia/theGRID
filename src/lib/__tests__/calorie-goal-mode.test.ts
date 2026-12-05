import { describe, expect, it } from "vitest"
import {
  calorieDayState,
  calorieDayStatusLine,
  calorieMissFraction,
  defaultCalorieGoalMode,
  isCalorieGoalHit,
  parseCalorieGoalMode,
  resolveCalorieGoalMode,
} from "@/lib/calorie-goal-mode"

describe("resolveCalorieGoalMode", () => {
  it("uses the stored mode when it is valid", () => {
    expect(resolveCalorieGoalMode("bulk", { calorieGoalDirection: "down" })).toBe("bulk")
    expect(resolveCalorieGoalMode("maintain", { bodyweightGoalDirection: "down" })).toBe("maintain")
  })

  it("ignores junk stored values", () => {
    expect(parseCalorieGoalMode("lean")).toBeNull()
    expect(resolveCalorieGoalMode("lean", {})).toBe("maintain")
  })

  it("defaults from the bodyweight goal first, then the calorie goal direction", () => {
    expect(defaultCalorieGoalMode({ bodyweightGoalDirection: "down" })).toBe("cut")
    expect(defaultCalorieGoalMode({ bodyweightGoalDirection: "up", calorieGoalDirection: "down" })).toBe(
      "bulk",
    )
    // Carlos-style setup: a saved "down" calorie goal (a ceiling) with no weight goal → cut.
    expect(defaultCalorieGoalMode({ calorieGoalDirection: "down" })).toBe("cut")
    expect(defaultCalorieGoalMode({ calorieGoalDirection: "up" })).toBe("bulk")
  })

  it("falls back to maintenance when nothing implies a direction", () => {
    expect(defaultCalorieGoalMode()).toBe("maintain")
    expect(resolveCalorieGoalMode(null, { calorieGoalDirection: null })).toBe("maintain")
  })
})

describe("isCalorieGoalHit", () => {
  it("never counts an empty log", () => {
    for (const mode of ["cut", "bulk", "maintain"] as const) {
      expect(isCalorieGoalHit(0, 2000, mode)).toBe(false)
    }
  })

  it("judges each mode in its own direction", () => {
    expect(isCalorieGoalHit(1200, 2000, "cut")).toBe(true)
    expect(isCalorieGoalHit(2050, 2000, "cut")).toBe(false)
    expect(isCalorieGoalHit(2050, 2000, "bulk")).toBe(true)
    expect(isCalorieGoalHit(1990, 2000, "bulk")).toBe(false)
    expect(isCalorieGoalHit(2100, 2000, "maintain")).toBe(true)
    expect(isCalorieGoalHit(1900, 2000, "maintain")).toBe(true)
    expect(isCalorieGoalHit(2101, 2000, "maintain")).toBe(false)
    expect(isCalorieGoalHit(1899, 2000, "maintain")).toBe(false)
  })
})

describe("calorieMissFraction", () => {
  it("measures distance onto the failure side only", () => {
    expect(calorieMissFraction(1500, 2000, "cut")).toBe(0)
    expect(calorieMissFraction(2200, 2000, "cut")).toBeCloseTo(0.1, 9)
    expect(calorieMissFraction(2500, 2000, "bulk")).toBe(0)
    expect(calorieMissFraction(1800, 2000, "bulk")).toBeCloseTo(0.1, 9)
    expect(calorieMissFraction(2100, 2000, "maintain")).toBe(0)
    expect(calorieMissFraction(2300, 2000, "maintain")).toBeCloseTo(0.1, 9)
    expect(calorieMissFraction(1700, 2000, "maintain")).toBeCloseTo(0.1, 9)
  })
})

describe("calorie day readout", () => {
  it("only flags a failure on the mode's failure side", () => {
    expect(calorieDayState(2300, 2000, "cut")).toBe("fail")
    expect(calorieDayState(2300, 2000, "bulk")).toBe("hit")
    expect(calorieDayState(2300, 2000, "maintain")).toBe("fail")
    expect(calorieDayState(1000, 2000, "bulk")).toBe("pending")
    expect(calorieDayState(1960, 2000, "maintain")).toBe("hit")
  })

  it("words the status line for the mode", () => {
    expect(calorieDayStatusLine(2300, 2000, "cut")).toBe("300 cal over target")
    expect(calorieDayStatusLine(1500, 2000, "cut")).toBe("500 cal left today")
    expect(calorieDayStatusLine(2300, 2000, "bulk")).toBe("Target hit · 300 cal over")
    expect(calorieDayStatusLine(1500, 2000, "bulk")).toBe("500 cal to go")
    expect(calorieDayStatusLine(2050, 2000, "maintain")).toBe("On target · 50 cal over")
    expect(calorieDayStatusLine(2300, 2000, "maintain")).toBe("300 cal over target")
  })
})
