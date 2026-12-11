import { describe, expect, it } from "vitest"
import {
  WEIGHT_FEED_DAYS,
  compareToUsual,
  doseCycle,
  doseHistory,
  weightFeedWindow,
  weightFeedX,
  weightGoalProgress,
  weightWeeklyChanges,
} from "@/lib/hub-body-feed"
import { addDaysToYmd } from "@/lib/steps-day"
import type { WeightTrendPoint } from "@/lib/weight-trend"

function series(start: string, values: Array<[raw: number | null, average: number]>): WeightTrendPoint[] {
  return values.map(([raw, average], index) => {
    const date = addDaysToYmd(start, index)
    return { date, label: date.slice(5), raw, average }
  })
}

describe("weightFeedWindow", () => {
  it("is empty when there is no series", () => {
    const window = weightFeedWindow([])
    expect(window.points).toEqual([])
    expect(window.change).toBeNull()
    expect(window.low).toBeNull()
    expect(window.weighIns).toBe(0)
  })

  it("keeps only the last 30 calendar days, ending on the latest point", () => {
    const points = series(
      "2026-10-01",
      Array.from({ length: 60 }, (_, index) => [200 - index * 0.1, 200 - index * 0.1] as [number, number]),
    )
    const window = weightFeedWindow(points)
    expect(window.days).toBe(WEIGHT_FEED_DAYS)
    expect(window.to).toBe("2026-11-29")
    expect(window.from).toBe("2026-10-31")
    expect(window.points).toHaveLength(30)
    expect(window.points[0].date).toBe("2026-10-31")
  })

  it("measures the change on the trend, not on single weigh-ins", () => {
    const window = weightFeedWindow(
      series("2026-12-01", [
        [203, 201],
        [null, 200.6],
        [198, 200.2],
        [202.4, 199.9],
      ]),
    )
    expect(window.first).toBe(201)
    expect(window.last).toBe(199.9)
    expect(window.change).toBe(-1.1)
    expect(window.weighIns).toBe(3)
    // The axis has to fit the weigh-ins as well as the smoothed line.
    expect(window.low).toBe(198)
    expect(window.high).toBe(203)
  })

  it("has no change to report from a single day", () => {
    const window = weightFeedWindow(series("2026-12-10", [[197, 197]]))
    expect(window.change).toBeNull()
    expect(window.last).toBe(197)
  })

  it("sorts an unordered series", () => {
    const [a, b, c] = series("2026-12-01", [
      [200, 200],
      [199, 199.5],
      [198, 199],
    ])
    const window = weightFeedWindow([c, a, b])
    expect(window.points.map((point) => point.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"])
    expect(window.change).toBe(-1)
  })
})

describe("weightFeedX", () => {
  const window = { from: "2026-11-11", days: 30 }

  it("runs from the window's first day to its last", () => {
    expect(weightFeedX(window, "2026-11-11")).toBe(0)
    expect(weightFeedX(window, "2026-12-10")).toBe(1)
    expect(weightFeedX(window, "2026-11-26")).toBeCloseTo(15 / 29)
  })

  it("clamps days outside the window", () => {
    expect(weightFeedX(window, "2026-10-01")).toBe(0)
    expect(weightFeedX(window, "2027-01-01")).toBe(1)
  })
})

describe("weightGoalProgress", () => {
  it("reports how far a cut has come", () => {
    expect(weightGoalProgress({ start: 216, current: 197.4, target: 190 })).toEqual({
      fraction: (216 - 197.4) / 26,
      remaining: 7.4,
      covered: 18.6,
      reached: false,
    })
  })

  it("works for gaining too", () => {
    const progress = weightGoalProgress({ start: 150, current: 156, target: 165 })
    expect(progress?.fraction).toBeCloseTo(0.4)
    expect(progress?.remaining).toBe(9)
    expect(progress?.covered).toBe(6)
  })

  it("stops at the goal once it is reached", () => {
    expect(weightGoalProgress({ start: 216, current: 189, target: 190 })).toMatchObject({
      fraction: 1,
      remaining: 0,
      reached: true,
    })
  })

  it("never goes below zero when the weight has moved the wrong way", () => {
    expect(weightGoalProgress({ start: 216, current: 220, target: 190 })).toMatchObject({
      fraction: 0,
      remaining: 30,
      covered: -4,
      reached: false,
    })
  })

  it("is null without a start, a goal, or any distance between them", () => {
    expect(weightGoalProgress({ start: null, current: 197, target: 190 })).toBeNull()
    expect(weightGoalProgress({ start: 216, current: 197, target: null })).toBeNull()
    expect(weightGoalProgress({ start: 216, current: 197, target: 0 })).toBeNull()
    expect(weightGoalProgress({ start: 190, current: 190, target: 190 })).toBeNull()
    expect(weightGoalProgress({ start: 216, current: null, target: 190 })).toBeNull()
  })
})

describe("doseCycle", () => {
  it("counts the days since the last dose", () => {
    expect(doseCycle(5, 7)).toEqual({ interval: 7, elapsed: 2, fraction: 2 / 7, late: 0 })
  })

  it("is full on the due day", () => {
    expect(doseCycle(0, 7)).toEqual({ interval: 7, elapsed: 7, fraction: 1, late: 0 })
  })

  it("stays full and counts the days late once overdue", () => {
    expect(doseCycle(-3, 7)).toEqual({ interval: 7, elapsed: 7, fraction: 1, late: 3 })
  })

  it("is empty on the day of a dose", () => {
    expect(doseCycle(14, 14)).toMatchObject({ elapsed: 0, fraction: 0 })
  })

  it("never divides by a zero interval", () => {
    expect(doseCycle(0, 0)).toEqual({ interval: 1, elapsed: 1, fraction: 1, late: 0 })
  })
})

describe("compareToUsual", () => {
  const hrv = { higherIsBetter: true, tolerance: 5 }
  const resting = { higherIsBetter: false, tolerance: 2 }

  it("reads a higher HRV as better and a lower one as worse", () => {
    expect(compareToUsual(77, [60, 64, 68], hrv)).toEqual({ usual: 64, low: 60, high: 68, delta: 13, verdict: "better" })
    expect(compareToUsual(50, [60, 64, 68], hrv)?.verdict).toBe("worse")
  })

  it("reads a lower resting heart rate as better", () => {
    expect(compareToUsual(51, [55, 56, 57], resting)?.verdict).toBe("better")
    expect(compareToUsual(61, [55, 56, 57], resting)?.verdict).toBe("worse")
  })

  it("calls anything within the tolerance usual", () => {
    expect(compareToUsual(55, [55, 56, 57], resting)).toMatchObject({ delta: -1, verdict: "usual" })
    expect(compareToUsual(58, [55, 56, 57], resting)?.verdict).toBe("usual")
  })

  it("ignores missing days", () => {
    expect(compareToUsual(70, [60, null, undefined, 64, Number.NaN, 68], hrv)?.usual).toBe(64)
  })

  it("has nothing to say without a value or enough history", () => {
    expect(compareToUsual(null, [60, 64, 68], hrv)).toBeNull()
    expect(compareToUsual(70, [60, 64], hrv)).toBeNull()
    expect(compareToUsual(70, [60, 64], { ...hrv, minSamples: 2 })).not.toBeNull()
  })
})

describe("doseHistory", () => {
  const dose = (day: string, doseMg: number) => ({ injectedAt: day + "T09:00:00.000Z", doseMg })

  it("is null with no doses", () => {
    expect(doseHistory([])).toBeNull()
  })

  it("finds the step up and how long the current dose has run", () => {
    // Newest first, the way the hub hands them over.
    const history = doseHistory([
      dose("2026-12-08", 6),
      dose("2026-12-01", 6),
      dose("2026-11-24", 6),
      dose("2026-11-17", 6),
      dose("2026-11-10", 4),
      dose("2026-11-03", 4),
    ])
    expect(history).toMatchObject({ current: 6, steadyFor: 4, previous: 4 })
    expect(history?.since).toBe("2026-11-17T09:00:00.000Z")
    expect(history?.doses.map((entry) => entry.stepped)).toEqual([false, false, true, false, false, false])
  })

  it("reports a dose that has never changed", () => {
    const history = doseHistory([dose("2026-12-01", 2.5), dose("2026-12-08", 2.5)])
    expect(history).toMatchObject({ current: 2.5, steadyFor: 2, previous: null })
    expect(history?.since).toBe("2026-12-01T09:00:00.000Z")
  })

  it("counts only the latest run when the dose went back to an earlier amount", () => {
    const history = doseHistory([dose("2026-11-01", 4), dose("2026-11-08", 6), dose("2026-11-15", 4)])
    expect(history).toMatchObject({ current: 4, steadyFor: 1, previous: 6 })
  })
})

describe("weightWeeklyChanges", () => {
  it("returns nothing for an empty series", () => {
    expect(weightWeeklyChanges([])).toEqual([])
  })

  it("splits the trend into seven-day spans ending on the latest day, oldest first", () => {
    // 29 days, trend falling 0.1 a day from 200.
    const points = series(
      "2026-11-12",
      Array.from({ length: 29 }, (_, day) => [day % 2 ? null : 200 - day * 0.1, 200 - day * 0.1] as [number | null, number]),
    )
    const weeks = weightWeeklyChanges(points, 4)
    expect(weeks.map((week) => week.to)).toEqual(["2026-11-19", "2026-11-26", "2026-12-03", "2026-12-10"])
    expect(weeks[3].from).toBe("2026-12-04")
    expect(weeks.map((week) => week.change)).toEqual([-0.7, -0.7, -0.7, -0.7])
  })

  it("leaves weeks the series does not reach as null", () => {
    const points = series("2026-12-01", [
      [200, 200],
      [null, 199.8],
      [199.5, 199.6],
      [null, 199.5],
      [199.2, 199.3],
      [null, 199.2],
      [199, 199.1],
      [null, 199],
      [198.8, 198.9],
      [null, 198.8],
    ])
    const weeks = weightWeeklyChanges(points, 3)
    expect(weeks.map((week) => week.change)).toEqual([null, null, -0.8])
  })

  it("uses the last known trend for days without a point", () => {
    const points = [
      { date: "2026-12-01", label: "", raw: 200, average: 200 },
      { date: "2026-12-10", label: "", raw: 198, average: 198.5 },
    ]
    expect(weightWeeklyChanges(points, 1)).toEqual([{ from: "2026-12-04", to: "2026-12-10", change: -1.5 }])
  })
})
