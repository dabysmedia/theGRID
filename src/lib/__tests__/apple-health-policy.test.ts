import { describe, expect, it } from "vitest"
import {
  AppleHealthPayloadError,
  appleHealthOwnership,
  cardioActivityForHealthKit,
  daysInWindow,
  dedupeOverlappingWorkouts,
  kgToLbs,
  parseAppleHealthPayload,
  sleepSpansOverlap,
} from "@/lib/apple-health/policy"

const none = { garmin: false, googleHealth: false, whoop: false, strava: false }
const imported = (o: ReturnType<typeof appleHealthOwnership>) =>
  Object.entries(o)
    .filter(([, v]) => v.imported)
    .map(([k]) => k)
    .sort()

describe("Apple Health ownership", () => {
  it("fills everything when nothing else is connected", () => {
    expect(imported(appleHealthOwnership(none))).toEqual(["heart", "sleep", "steps", "weight", "workouts"])
  })

  it("steps aside entirely for Garmin and for a full Google Health", () => {
    expect(imported(appleHealthOwnership({ ...none, garmin: true }))).toEqual([])
    expect(imported(appleHealthOwnership({ ...none, googleHealth: true }))).toEqual([])
    expect(appleHealthOwnership({ ...none, garmin: true }).sleep.owner).toBe("Garmin")
  })

  it("fills steps for Whoop, which records none", () => {
    const o = appleHealthOwnership({ ...none, whoop: true })
    expect(imported(o)).toEqual(["steps"])
    expect(o.sleep.owner).toBe("Whoop")
  })

  it("files nothing for Whoop plus steps-only Google Health", () => {
    const o = appleHealthOwnership({ ...none, whoop: true, googleHealth: true })
    expect(imported(o)).toEqual([])
    expect(o.steps.owner).toBe("Google Health")
    expect(o.sleep.owner).toBe("Whoop")
  })

  it("leaves only workouts to Strava", () => {
    const o = appleHealthOwnership({ ...none, strava: true })
    expect(imported(o)).toEqual(["heart", "sleep", "steps", "weight"])
    expect(o.workouts.owner).toBe("Strava")
  })
})

describe("HealthKit workouts", () => {
  it("files cardio and leaves lifting, yoga and walks to theGRID and steps", () => {
    expect(cardioActivityForHealthKit("running")).toBe("running")
    expect(cardioActivityForHealthKit("HKWorkoutActivityTypeCycling")).toBe("cycling")
    expect(cardioActivityForHealthKit("highIntensityIntervalTraining")).toBe("hiit")
    expect(cardioActivityForHealthKit("stairClimbing")).toBe("stair_stepper")
    expect(cardioActivityForHealthKit("traditionalStrengthTraining")).toBeNull()
    expect(cardioActivityForHealthKit("functionalStrengthTraining")).toBeNull()
    expect(cardioActivityForHealthKit("yoga")).toBeNull()
    expect(cardioActivityForHealthKit("walking")).toBeNull()
    expect(cardioActivityForHealthKit("hiking")).toBeNull()
    expect(cardioActivityForHealthKit(undefined)).toBeNull()
  })

  it("keeps one of two copies of the same session, the more detailed", () => {
    const watch = { id: "aaaaaaaa-1", start: "2026-12-10T12:00:00Z", end: "2026-12-10T12:40:00Z", minutes: 40, avgHeartRate: 150, distanceMeters: 8000 }
    const strava = { id: "bbbbbbbb-2", start: "2026-12-10T12:01:00Z", end: "2026-12-10T12:41:00Z", minutes: 40, avgHeartRate: null, distanceMeters: 8000 }
    const later = { id: "cccccccc-3", start: "2026-12-10T18:00:00Z", end: "2026-12-10T18:30:00Z", minutes: 30, avgHeartRate: null, distanceMeters: null }
    expect(dedupeOverlappingWorkouts([strava, watch, later]).map((w) => w.id)).toEqual(["aaaaaaaa-1", "cccccccc-3"])
  })

  it("keeps back-to-back sessions that only touch", () => {
    const a = { id: "aaaaaaaa-1", start: "2026-12-10T12:00:00Z", end: "2026-12-10T12:30:00Z", minutes: 30, avgHeartRate: 1, distanceMeters: null }
    const b = { id: "bbbbbbbb-2", start: "2026-12-10T12:28:00Z", end: "2026-12-10T13:00:00Z", minutes: 32, avgHeartRate: 1, distanceMeters: null }
    expect(dedupeOverlappingWorkouts([a, b])).toHaveLength(2)
  })
})

describe("Apple Health payload", () => {
  const base = { windowStart: "2026-12-01", windowEnd: "2026-12-14", metrics: ["steps", "sleep", "bogus"] }

  it("keeps good rows and drops bad ones", () => {
    const p = parseAppleHealthPayload({
      ...base,
      steps: [
        { day: "2026-12-14", count: 9000.4, hourly: Array(24).fill(375) },
        { day: "2026-12-14", count: -5 },
        { day: "2025-01-01", count: 100 },
        { day: "2026-12-13", count: 5000, hourly: [1, 2] },
      ],
      sleep: [
        {
          id: "2026-12-13T23:00:00Z",
          day: "2026-12-14",
          bedtime: "2026-12-13T23:00:00Z",
          wakeTime: "2026-12-14T07:00:00Z",
          asleepMinutes: 440,
          inBedMinutes: 480,
          stages: [{ type: "DEEP", startTime: "2026-12-14T00:00:00Z", endTime: "2026-12-14T01:00:00Z" }, { type: "NAP", startTime: "x", endTime: "y" }],
        },
        { id: "2026-12-13T23:00:00Z", day: "2026-12-14", bedtime: "2026-12-14T07:00:00Z", wakeTime: "2026-12-13T23:00:00Z", asleepMinutes: 1, inBedMinutes: 1 },
      ],
      workouts: [{ id: "no", day: "2026-12-14" }],
    })
    expect(p.metrics).toEqual(["steps", "sleep"])
    expect(p.steps).toEqual([
      { day: "2026-12-14", count: 9000, hourly: Array(24).fill(375) },
      { day: "2026-12-13", count: 5000, hourly: undefined },
    ])
    expect(p.sleep).toHaveLength(1)
    expect(p.sleep![0].stages).toHaveLength(1)
    expect(p.workouts).toEqual([])
  })

  it("refuses a payload that can't be used at all", () => {
    expect(() => parseAppleHealthPayload(null)).toThrow(AppleHealthPayloadError)
    expect(() => parseAppleHealthPayload({ windowStart: "x", windowEnd: "2026-12-14" })).toThrow(AppleHealthPayloadError)
    expect(() => parseAppleHealthPayload({ windowStart: "2026-01-01", windowEnd: "2026-12-14", metrics: [] })).toThrow(
      AppleHealthPayloadError,
    )
    expect(() => parseAppleHealthPayload({ ...base, steps: Array(501).fill({ day: "2026-12-14", count: 1 }) })).toThrow(
      AppleHealthPayloadError,
    )
  })
})

describe("helpers", () => {
  it("converts kilograms to pounds at one decimal", () => {
    expect(kgToLbs(80)).toBe(176.4)
  })
  it("lists the days of a window", () => {
    expect(daysInWindow("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"])
  })
  it("tells overlapping nights apart from separate ones", () => {
    const night = { bedtime: new Date("2026-12-13T23:00:00Z"), wakeTime: new Date("2026-12-14T07:00:00Z") }
    expect(sleepSpansOverlap(night, { bedtime: new Date("2026-12-14T06:00:00Z"), wakeTime: new Date("2026-12-14T08:00:00Z") })).toBe(true)
    expect(sleepSpansOverlap(night, { bedtime: new Date("2026-12-14T07:00:00Z"), wakeTime: new Date("2026-12-14T08:00:00Z") })).toBe(false)
  })
})
