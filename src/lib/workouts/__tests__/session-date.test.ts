import { describe, expect, it } from "vitest"
import {
  liveSessionDateForStatusChange,
  liveSessionDayKey,
  liveSessionStoredDate,
} from "@/lib/workouts/session-date"

const NY = "America/New_York"
const dayOf = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null

describe("live workout session date", () => {
  // Regression: Sat Dec 5 2026, Back workout 3:00pm–4:07pm ET was filed on Dec 6.
  const started = new Date("2026-12-05T20:00:00Z") // 3:00pm EST
  const finished = new Date("2026-12-05T21:07:00Z") // 4:07pm EST

  it("files an afternoon session on its local day, not the UTC or next day", () => {
    expect(liveSessionDayKey(started, NY)).toBe("2026-12-05")
    expect(liveSessionStoredDate(started, NY).toISOString()).toBe("2026-12-05T12:00:00.000Z")
    // An evening start that is already the next day in UTC still stays local.
    expect(liveSessionDayKey(new Date("2026-12-06T03:30:00Z"), NY)).toBe("2026-12-05")
  })

  it("re-files a plan scheduled for tomorrow onto the day it is started", () => {
    // The hub was browsing Dec 6 and started that day's planned Back workout.
    const date = liveSessionDateForStatusChange({
      previousStatus: "planned",
      nextStatus: "active",
      startedAt: started.toISOString(),
      existingStartedAt: new Date("2026-12-01T12:00:00Z"),
      now: started,
      timeZone: NY,
    })
    expect(dayOf(date)).toBe("2026-12-05")
  })

  it("pins a finished afternoon session to the day it started", () => {
    const date = liveSessionDateForStatusChange({
      previousStatus: "active",
      nextStatus: "completed",
      existingStartedAt: started,
      now: finished,
      timeZone: NY,
    })
    expect(dayOf(date)).toBe("2026-12-05")
  })

  it("keeps a session finished after midnight but before 5am on the previous tracking day", () => {
    // Started 11:30pm Dec 5 ET, finished 12:45am Dec 6 ET.
    const late = new Date("2026-12-06T04:30:00Z")
    const date = liveSessionDateForStatusChange({
      previousStatus: "active",
      nextStatus: "completed",
      existingStartedAt: late,
      now: new Date("2026-12-06T05:45:00Z"),
      timeZone: NY,
    })
    expect(dayOf(date)).toBe("2026-12-05")
    // Started at 1:15am Dec 6 ET: still the Dec 5 tracking day.
    expect(liveSessionDayKey(new Date("2026-12-06T06:15:00Z"), NY)).toBe("2026-12-05")
    // From 5am on, it is the new day.
    expect(liveSessionDayKey(new Date("2026-12-06T10:00:00Z"), NY)).toBe("2026-12-06")
  })

  it("leaves dates alone for edits that are not a start or finish", () => {
    const base = { existingStartedAt: started, now: finished, timeZone: NY }
    expect(liveSessionDateForStatusChange({ ...base, previousStatus: "active", nextStatus: undefined })).toBeNull()
    expect(liveSessionDateForStatusChange({ ...base, previousStatus: "completed", nextStatus: "completed" })).toBeNull()
    expect(liveSessionDateForStatusChange({ ...base, previousStatus: "planned", nextStatus: "completed" })).toBeNull()
    expect(liveSessionDateForStatusChange({ ...base, previousStatus: "active", nextStatus: "superseded" })).toBeNull()
  })
})
