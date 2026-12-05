import { describe, expect, it } from "vitest"
import {
  canScrubForward,
  clampViewedDate,
  shiftViewedDate,
  viewedDateOnScopeChange,
} from "@/lib/viewed-date"

const TODAY = "2026-12-05"

describe("clampViewedDate", () => {
  it("pulls a future date back to today on the workouts screen", () => {
    expect(clampViewedDate("2026-12-06", TODAY, true)).toBe(TODAY)
    expect(clampViewedDate("2027-01-01", TODAY, true)).toBe(TODAY)
  })

  it("keeps today and past dates on the workouts screen", () => {
    expect(clampViewedDate(TODAY, TODAY, true)).toBe(TODAY)
    expect(clampViewedDate("2026-11-30", TODAY, true)).toBe("2026-11-30")
  })

  it("leaves future dates alone outside a no-future scope", () => {
    expect(clampViewedDate("2026-12-06", TODAY, false)).toBe("2026-12-06")
  })

  it("falls back to today for a malformed key", () => {
    expect(clampViewedDate("garbage", TODAY, false)).toBe(TODAY)
  })
})

describe("shiftViewedDate", () => {
  it("cannot step forward past today on the workouts screen", () => {
    expect(shiftViewedDate(TODAY, 1, TODAY, true)).toBe(TODAY)
  })

  it("steps forward up to today from a past day", () => {
    expect(shiftViewedDate("2026-12-04", 1, TODAY, true)).toBe(TODAY)
  })

  it("steps backward freely, across month and year boundaries", () => {
    expect(shiftViewedDate(TODAY, -1, TODAY, true)).toBe("2026-12-04")
    expect(shiftViewedDate("2026-12-01", -1, TODAY, true)).toBe("2026-11-30")
    expect(shiftViewedDate("2026-01-01", -1, TODAY, true)).toBe("2025-12-31")
  })

  it("still allows forward scrubbing elsewhere", () => {
    expect(shiftViewedDate(TODAY, 1, TODAY, false)).toBe("2026-12-06")
  })
})

describe("canScrubForward", () => {
  it("disables the forward arrow at today on the workouts screen", () => {
    expect(canScrubForward(TODAY, TODAY, true)).toBe(false)
  })

  it("enables it while viewing a past day", () => {
    expect(canScrubForward("2026-12-04", TODAY, true)).toBe(true)
  })

  it("enables it everywhere else", () => {
    expect(canScrubForward(TODAY, TODAY, false)).toBe(true)
  })
})

describe("viewedDateOnScopeChange", () => {
  it("entering the workouts screen on a planned-ahead day snaps to today (the Dec 6 bug)", () => {
    expect(viewedDateOnScopeChange(false, true, "2026-12-06", TODAY)).toBe(TODAY)
  })

  it("entering on a past day keeps it, so a missed entry can be backfilled", () => {
    expect(viewedDateOnScopeChange(false, true, "2026-12-03", TODAY)).toBe("2026-12-03")
  })

  it("leaving the workouts screen returns the view to today", () => {
    expect(viewedDateOnScopeChange(true, false, "2026-12-03", TODAY)).toBe(TODAY)
  })

  it("does nothing when the scope does not change", () => {
    expect(viewedDateOnScopeChange(true, true, "2026-12-03", TODAY)).toBe("2026-12-03")
    expect(viewedDateOnScopeChange(false, false, "2026-12-09", TODAY)).toBe("2026-12-09")
  })
})
