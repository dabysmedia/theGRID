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

describe("buildCardioSummary session types and zones", () => {
  const bands = [
    { key: "LIGHT", label: "Light", color: "#1", minBpm: 0 },
    { key: "MODERATE", label: "Moderate", color: "#2", minBpm: 95 },
    { key: "VIGOROUS", label: "Vigorous", color: "#3", minBpm: 133 },
    { key: "PEAK", label: "Peak", color: "#4", minBpm: 162 },
  ]

  it("groups this week's sessions by type, easiest first, and leaves older weeks out", () => {
    const summary = buildCardioSummary(
      [
        row(0, { minutes: 20, intensity: { key: "hiit", basis: "zones" } }),
        row(1, { minutes: 40, intensity: { key: "liss", basis: "zones" } }),
        row(3, { minutes: 35, intensity: { key: "liss", basis: "average" } }),
        row(4, { minutes: 25, intensity: null }),
        row(9, { minutes: 60, intensity: { key: "tempo", basis: "zones" } }),
      ],
      { dayKey: TODAY, goalMinutes: 30, zoneBands: bands },
    )
    expect(summary.week.byIntensity.map(({ key, minutes, sessions }) => ({ key, minutes, sessions }))).toEqual([
      { key: "liss", minutes: 75, sessions: 2 },
      { key: "hiit", minutes: 20, sessions: 1 },
    ])
    expect(summary.week.typedMinutes).toBe(95)
    expect(summary.week.sessionList.map((session) => session.intensity)).toEqual(["hiit", "liss", "liss", null])
  })

  it("adds up time in each zone with the zone's bpm range", () => {
    const summary = buildCardioSummary(
      [
        row(0, { zoneMinutes: [{ key: "MODERATE", minutes: 20 }, { key: "VIGOROUS", minutes: 8 }] }),
        row(2, { zoneMinutes: [{ key: "MODERATE", minutes: 12.5 }, { key: "PEAK", minutes: 4 }] }),
      ],
      { dayKey: TODAY, goalMinutes: 30, zoneBands: bands },
    )
    expect(summary.week.zones.map(({ key, minutes, minBpm, maxBpm }) => ({ key, minutes, minBpm, maxBpm }))).toEqual([
      { key: "LIGHT", minutes: 0, minBpm: 0, maxBpm: 94 },
      { key: "MODERATE", minutes: 32.5, minBpm: 95, maxBpm: 132 },
      { key: "VIGOROUS", minutes: 8, minBpm: 133, maxBpm: 161 },
      { key: "PEAK", minutes: 4, minBpm: 162, maxBpm: null },
    ])
  })

  it("has no zone chart without any samples", () => {
    const summary = buildCardioSummary([row(0)], { dayKey: TODAY, goalMinutes: 30, zoneBands: bands })
    expect(summary.week.zones).toEqual([])
    expect(summary.week.byIntensity).toEqual([])
  })

  it("mixes activities over this week only", () => {
    const summary = buildCardioSummary(
      [row(0, { activityType: "rowing", minutes: 30 }), row(1, { minutes: 10 }), row(12, { activityType: "swimming", minutes: 90 })],
      { dayKey: TODAY, goalMinutes: 30 },
    )
    expect(summary.week.byActivity.map((entry) => [entry.activity, entry.share])).toEqual([
      ["rowing", 0.75],
      ["cycling", 0.25],
    ])
  })
})
