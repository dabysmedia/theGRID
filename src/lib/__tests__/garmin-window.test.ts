import { describe, expect, it } from "vitest"
import { garminSyncWindow } from "@/lib/garmin/window"

describe("garminSyncWindow", () => {
  it("covers today east of UTC even when the profile has no zone (server zone is UTC)", () => {
    // 08:00 in Sydney on Dec 14 is still Dec 13 in UTC.
    const now = new Date("2026-12-13T21:00:00Z")
    const { end } = garminSyncWindow(now, null)
    expect(end >= "2026-12-14").toBe(true)
    expect(garminSyncWindow(now, "UTC").end).toBe("2026-12-14")
  })

  it("covers today for a profile far ahead of UTC", () => {
    // Kiritimati (UTC+14): 10:00 on Dec 14 local is 20:00 Dec 13 UTC.
    const now = new Date("2026-12-13T20:00:00Z")
    const { start, end } = garminSyncWindow(now, "Pacific/Kiritimati")
    expect(end).toBe("2026-12-14")
    expect(start).toBe("2026-12-08")
  })

  it("ends no earlier than UTC tomorrow for a profile behind UTC, and starts six days before its today", () => {
    // 20:00 on Dec 12 in Los Angeles is 04:00 Dec 13 UTC.
    const now = new Date("2026-12-13T04:00:00Z")
    expect(garminSyncWindow(now, "America/Los_Angeles")).toEqual({
      start: "2026-12-06",
      end: "2026-12-14",
    })
  })

  it("keeps the seven-day start on the profile's today", () => {
    const now = new Date("2026-12-13T12:00:00Z")
    expect(garminSyncWindow(now, "Europe/London")).toEqual({
      start: "2026-12-07",
      end: "2026-12-14",
    })
  })

  it("crosses month and year ends", () => {
    const now = new Date("2026-12-31T23:30:00Z")
    expect(garminSyncWindow(now, "UTC")).toEqual({ start: "2026-12-25", end: "2027-01-01" })
  })
})
