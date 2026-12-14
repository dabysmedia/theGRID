import { describe, expect, it } from "vitest"
import { garminSyncWindow } from "@/lib/garmin/window"

describe("garminSyncWindow", () => {
  it("covers today east of UTC when the profile has no zone", () => {
    // 08:00 in Sydney on Dec 14 is still Dec 13 in UTC.
    const now = new Date("2026-12-13T21:00:00Z")
    expect(garminSyncWindow(now, null).end).toBe("2026-12-14")
    expect(garminSyncWindow(now, undefined).end).toBe("2026-12-14")
  })

  it("covers today for a profile far ahead of UTC", () => {
    // Kiritimati (UTC+14): 10:00 on Dec 14 local is 20:00 Dec 13 UTC.
    const now = new Date("2026-12-13T20:00:00Z")
    expect(garminSyncWindow(now, "Pacific/Kiritimati")).toEqual({
      start: "2026-12-08",
      end: "2026-12-14",
    })
  })

  it("ends on the profile's today when it has a zone, never later", () => {
    // 20:00 on Dec 12 in Los Angeles is 04:00 Dec 13 UTC.
    const now = new Date("2026-12-13T04:00:00Z")
    expect(garminSyncWindow(now, "America/Los_Angeles")).toEqual({
      start: "2026-12-06",
      end: "2026-12-12",
    })
    expect(garminSyncWindow(new Date("2026-12-13T12:00:00Z"), "Europe/London")).toEqual({
      start: "2026-12-07",
      end: "2026-12-13",
    })
  })

  it("crosses month and year ends", () => {
    // 13:30 on Jan 1 in Kiritimati is 23:30 Dec 31 UTC.
    const now = new Date("2026-12-31T23:30:00Z")
    expect(garminSyncWindow(now, "Pacific/Kiritimati")).toEqual({
      start: "2026-12-26",
      end: "2027-01-01",
    })
    expect(garminSyncWindow(now, "UTC")).toEqual({ start: "2026-12-25", end: "2026-12-31" })
  })
})
