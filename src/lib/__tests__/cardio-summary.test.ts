import { describe, expect, it } from "vitest"
import { buildCardioSummary, shiftDayKey, type CardioSummaryRow } from "@/lib/cardio-summary"
import { waterDayTotals } from "@/lib/water"

const TODAY = "2026-12-10"

function row(daysAgo: number, over: Partial<CardioSummaryRow> = {}): CardioSummaryRow {
  const day = shiftDayKey(TODAY, -daysAgo)
  return {
    id: `r${daysAgo}-${over.activityType ?? "cycling"}-${over.minutes ?? 30}`,
    date: new Date(`${day}T12:00:00.000Z`),
    startTime: new Date(`${day}T17:00:00.000Z`),
    activityType: "cycling",
    displayName: null,
    minutes: 30,
    calories: 300,
    distanceMeters: 10_000,
    avgHeartRate: 130,
    activeZoneMinutes: 20,
    ...over,
  }
}

describe("shiftDayKey", () => {
  it("crosses month and year boundaries", () => {
    expect(shiftDayKey("2026-03-01", -1)).toBe("2026-02-28")
    expect(shiftDayKey("2026-12-31", 1)).toBe("2027-01-01")
    expect(shiftDayKey(TODAY, -27)).toBe("2026-11-13")
  })
})

describe("buildCardioSummary", () => {
  it("is empty but well-formed with no sessions", () => {
    const summary = buildCardioSummary([], { dayKey: TODAY, goalMinutes: 30 })
    expect(summary.week.days).toHaveLength(7)
    expect(summary.week.days[6].date).toBe(TODAY)
    expect(summary.week.days[0].date).toBe("2026-12-04")
    expect(summary.week.minutes).toBe(0)
    expect(summary.week.avgHeartRate).toBeNull()
    expect(summary.month.longest).toBeNull()
    expect(summary.month.byActivity).toEqual([])
    expect(summary.streakDays).toBe(0)
    expect(summary.recent).toEqual([])
  })

  it("buckets the last seven days and totals the week", () => {
    const summary = buildCardioSummary(
      [row(0), row(0, { minutes: 15, activityType: "running" }), row(2, { minutes: 45 }), row(6, { minutes: 10 })],
      { dayKey: TODAY, goalMinutes: 30 },
    )
    expect(summary.week.days.map((day) => day.minutes)).toEqual([10, 0, 0, 0, 45, 0, 45])
    expect(summary.week.days[6].sessions).toBe(2)
    expect(summary.week.minutes).toBe(100)
    expect(summary.week.sessions).toBe(4)
    expect(summary.week.activeDays).toBe(3)
    expect(summary.week.goalDays).toBe(2)
    expect(summary.week.distanceMeters).toBe(40_000)
    expect(summary.week.calories).toBe(1200)
    expect(summary.week.zoneMinutes).toBe(80)
  })

  it("keeps the week before separate and ignores anything outside four weeks", () => {
    const summary = buildCardioSummary([row(0), row(7, { minutes: 20 }), row(13, { minutes: 25 }), row(14), row(28), row(-1)], {
      dayKey: TODAY,
      goalMinutes: 30,
    })
    expect(summary.week.minutes).toBe(30)
    expect(summary.previousWeekMinutes).toBe(45)
    expect(summary.month.sessions).toBe(4)
    expect(summary.month.minutes).toBe(105)
  })

  it("weights average heart rate by minutes and skips sessions without one", () => {
    const summary = buildCardioSummary(
      [row(0, { minutes: 60, avgHeartRate: 150 }), row(1, { minutes: 20, avgHeartRate: 110 }), row(2, { avgHeartRate: null }), row(3, { avgHeartRate: 0 })],
      { dayKey: TODAY, goalMinutes: 30 },
    )
    expect(summary.week.avgHeartRate).toBe(140)
  })

  it("ranks the activity mix by minutes with shares that sum to one", () => {
    const summary = buildCardioSummary(
      [row(0, { activityType: "running", minutes: 60 }), row(3), row(9), row(20, { activityType: "rowing", minutes: 10 })],
      { dayKey: TODAY, goalMinutes: 30 },
    )
    expect(summary.month.byActivity.map((entry) => entry.activity)).toEqual(["running", "cycling", "rowing"])
    expect(summary.month.byActivity[1]).toMatchObject({ label: "Cycling", minutes: 60, sessions: 2 })
    expect(summary.month.byActivity.reduce((sum, entry) => sum + entry.share, 0)).toBeCloseTo(1)
    expect(summary.month.longest).toMatchObject({ activityType: "running", minutes: 60, date: TODAY })
  })

  it("counts a streak that ends today or, while today is open, yesterday", () => {
    expect(buildCardioSummary([row(0), row(1), row(2), row(4)], { dayKey: TODAY, goalMinutes: 30 }).streakDays).toBe(3)
    expect(buildCardioSummary([row(1), row(2)], { dayKey: TODAY, goalMinutes: 30 }).streakDays).toBe(2)
    expect(buildCardioSummary([row(2), row(3)], { dayKey: TODAY, goalMinutes: 30 }).streakDays).toBe(0)
  })

  it("lists recent sessions newest first with display names and cleaned fields", () => {
    const summary = buildCardioSummary(
      [row(3), row(0, { displayName: " Evening ride ", distanceMeters: 0, calories: null }), row(1, { activityType: "stair_stepper" })],
      { dayKey: TODAY, goalMinutes: 30 },
    )
    expect(summary.recent.map((session) => session.date)).toEqual([TODAY, "2026-12-09", "2026-12-07"])
    expect(summary.recent[0]).toMatchObject({ label: "Evening ride", distanceMeters: null, calories: null })
    expect(summary.recent[1].label).toBe("Stair stepper")
  })

  it("drops zero-minute rows", () => {
    expect(buildCardioSummary([row(0, { minutes: 0 })], { dayKey: TODAY, goalMinutes: 30 }).month.sessions).toBe(0)
  })
})

describe("waterDayTotals", () => {
  it("sums each requested day and leaves the others at zero", () => {
    const days = ["2026-12-08", "2026-12-09", "2026-12-10"]
    expect(
      waterDayTotals(
        [
          { date: new Date("2026-12-10T12:00:00.000Z"), amountOz: 16 },
          { date: "2026-12-10T12:00:00.000Z", amountOz: 8.5 },
          { date: new Date("2026-12-08T12:00:00.000Z"), amountOz: 32 },
          { date: new Date("2026-12-01T12:00:00.000Z"), amountOz: 99 },
          { date: "not a date", amountOz: 5 },
        ],
        days,
      ),
    ).toEqual([
      { date: "2026-12-08", totalOz: 32 },
      { date: "2026-12-09", totalOz: 0 },
      { date: "2026-12-10", totalOz: 24.5 },
    ])
  })
})
