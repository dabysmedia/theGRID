import { describe, expect, it } from "vitest"

import {
  assembleProgressSnapshot,
  DEFAULT_PROGRESS_GOALS,
  emptyDayValues,
  TRACK_ORDER,
  type DayValues,
} from "@/lib/grid-progress"
import {
  isOnVacation,
  planVacationChange,
  vacationDayCount,
  vacationSpanOn,
  vacationSpansWithin,
} from "@/lib/vacation-mode"

const trip = { from: "2026-12-10", until: "2026-12-14" }

describe("vacation spans", () => {
  it("covers its start day up to (not including) the day back", () => {
    expect(isOnVacation([trip], "2026-12-09")).toBe(false)
    expect(isOnVacation([trip], "2026-12-10")).toBe(true)
    expect(isOnVacation([trip], "2026-12-13")).toBe(true)
    expect(isOnVacation([trip], "2026-12-14")).toBe(false)
    expect(vacationSpanOn([trip], "2026-12-12")).toEqual(trip)
    expect(isOnVacation(undefined, "2026-12-12")).toBe(false)
  })

  it("counts vacation days inside a range", () => {
    expect(vacationDayCount([trip], "2026-12-01", "2026-12-31")).toBe(4)
    expect(vacationDayCount([trip], "2026-12-12", "2026-12-31")).toBe(2)
    expect(vacationDayCount([trip], "2026-12-01", "2026-12-10")).toBe(1)
    expect(vacationDayCount([trip], "2026-12-14", "2026-12-31")).toBe(0)
  })

  it("keeps only the spans touching a range", () => {
    expect(vacationSpansWithin([trip], "2026-12-14", "2026-12-31")).toEqual([])
    expect(vacationSpansWithin([trip], "2026-12-13", "2026-12-31")).toEqual([trip])
    expect(vacationSpansWithin([trip], "2026-11-01", "2026-12-10")).toEqual([trip])
  })
})

describe("planVacationChange", () => {
  const today = "2026-12-14"
  it("sets a trip that starts today or later", () => {
    expect(planVacationChange(null, today, { from: today, until: "2026-12-20" })).toEqual({
      kind: "create",
      span: { from: today, until: "2026-12-20" },
    })
    expect(planVacationChange(null, today, { from: "2026-12-22", until: "2026-12-29" })).toEqual({
      kind: "create",
      span: { from: "2026-12-22", until: "2026-12-29" },
    })
  })
  it("never starts a trip in the past or ends it before it begins", () => {
    expect(planVacationChange(null, today, { from: "2026-12-10", until: "2026-12-20" }).kind).toBe("invalid")
    expect(planVacationChange(null, today, { from: "2026-12-20", until: "2026-12-20" }).kind).toBe("invalid")
  })
  it("moves a planned trip, start and all", () => {
    const planned = { id: "v", from: "2026-12-20", until: "2026-12-27" }
    expect(planVacationChange(planned, today, { from: "2026-12-21", until: "2026-12-30" })).toEqual({
      kind: "update",
      id: "v",
      span: { from: "2026-12-21", until: "2026-12-30" },
    })
  })
  it("keeps the start of a trip already under way", () => {
    const open = { id: "v", from: "2026-12-10", until: "2026-12-20" }
    expect(planVacationChange(open, today, { from: "2026-12-16", until: "2026-12-24" })).toEqual({
      kind: "update",
      id: "v",
      span: { from: "2026-12-10", until: "2026-12-24" },
    })
  })
  it("ends a trip under way today, so past days stay marked", () => {
    const open = { id: "v", from: "2026-12-10", until: "2026-12-20" }
    expect(planVacationChange(open, today, null)).toEqual({
      kind: "update",
      id: "v",
      span: { from: "2026-12-10", until: today },
    })
  })
  it("drops a trip that hasn't started (or began today)", () => {
    expect(planVacationChange({ id: "v", from: today, until: "2026-12-20" }, today, null)).toEqual({
      kind: "delete",
      id: "v",
    })
    expect(planVacationChange({ id: "v", from: "2026-12-20", until: "2026-12-27" }, today, null)).toEqual({
      kind: "delete",
      id: "v",
    })
    expect(planVacationChange(null, today, null)).toEqual({ kind: "none" })
  })
})

describe("progress snapshot on vacation", () => {
  const active = (): DayValues => ({ ...emptyDayValues(), steps: 12000, workouts: 1, manualCheckIn: true })
  const days = new Map<string, DayValues>([
    ["2026-12-08", active()],
    ["2026-12-09", active()],
    ["2026-12-14", active()],
  ])
  const base = {
    rangeStart: "2026-12-01",
    goals: DEFAULT_PROGRESS_GOALS,
    enabledTracks: TRACK_ORDER.filter((key) => key !== "habits"),
    days,
  }

  it("gives a vacation day no grade or XP", () => {
    const snapshot = assembleProgressSnapshot({
      ...base,
      asOf: "2026-12-12",
      through: "2026-12-12",
      currentDay: "2026-12-14",
      isCurrent: false,
      paused: (day) => isOnVacation([trip], day),
    })
    expect(snapshot.today.vacation).toBe(true)
    expect(snapshot.today.grade).toBeNull()
    expect(snapshot.today.xp).toBe(0)
  })

  it("runs the streak straight over vacation days", () => {
    const withTrip = assembleProgressSnapshot({
      ...base,
      asOf: "2026-12-14",
      currentDay: "2026-12-14",
      isCurrent: true,
      paused: (day) => isOnVacation([trip], day),
    })
    const without = assembleProgressSnapshot({
      ...base,
      asOf: "2026-12-14",
      currentDay: "2026-12-14",
      isCurrent: true,
    })
    expect(without.streak.current).toBe(1)
    expect(withTrip.streak.current).toBe(3)
    expect(withTrip.today.vacation).toBeUndefined()
  })
})
