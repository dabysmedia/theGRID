import { describe, expect, it } from "vitest"
import {
  canScrubForward,
  canShiftMonthForward,
  clampViewedDate,
  shiftViewedDate,
  shiftViewedMonth,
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

describe("shiftViewedMonth (Community month selector)", () => {
  it("keeps the day of month when switching to a past month", () => {
    expect(shiftViewedMonth("2026-11-20", -1, TODAY)).toBe("2026-10-20")
    expect(shiftViewedMonth("2026-10-20", 1, TODAY)).toBe("2026-11-20")
  })

  it("clamps a day the new month doesn't have to its last day", () => {
    expect(shiftViewedMonth("2026-03-31", -1, TODAY)).toBe("2026-02-28")
    expect(shiftViewedMonth("2024-03-31", -1, TODAY)).toBe("2024-02-29")
    expect(shiftViewedMonth("2026-10-31", 1, TODAY)).toBe("2026-11-30")
  })

  it("crosses year boundaries", () => {
    expect(shiftViewedMonth("2026-01-15", -1, TODAY)).toBe("2025-12-15")
    expect(shiftViewedMonth("2025-12-15", 1, TODAY)).toBe("2026-01-15")
  })

  it("never lands on a future day (that would open the planner)", () => {
    // Nov 20 → Dec 20 is after today (Dec 5): stop at today instead.
    expect(shiftViewedMonth("2026-11-20", 1, TODAY)).toBe(TODAY)
    // From a future month the day scrubber reached, stepping back lands on today at most.
    expect(shiftViewedMonth("2027-02-10", -1, TODAY)).toBe(TODAY)
    expect(shiftViewedMonth("2026-11-03", 1, TODAY)).toBe("2026-12-03")
  })

  it("falls back to today for a malformed key", () => {
    expect(shiftViewedMonth("garbage", -1, TODAY)).toBe(TODAY)
  })
})

describe("canShiftMonthForward", () => {
  it("allows moving forward only from months before today's", () => {
    expect(canShiftMonthForward("2026-11-30", TODAY)).toBe(true)
    expect(canShiftMonthForward("2025-12-31", TODAY)).toBe(true)
    expect(canShiftMonthForward("2026-12-01", TODAY)).toBe(false)
    expect(canShiftMonthForward(TODAY, TODAY)).toBe(false)
    expect(canShiftMonthForward("2026-12-20", TODAY)).toBe(false)
    expect(canShiftMonthForward("2027-01-01", TODAY)).toBe(false)
  })
})
