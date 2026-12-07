import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { pickPrimarySleepEntry } from "@/lib/sleepDuration"
import {
  mapWhoopCycles,
  mapWhoopRecoveries,
  mergeWhoopVitals,
  whoopRecoveryWakeTime,
  whoopVitalsDayKey,
  whoopWeightValue,
  mapWhoopSleep,
  mapWhoopWorkout,
  normalizeWhoopSport,
  whoopSleepExternalId,
  whoopVitalsExternalId,
  whoopWorkoutExternalId,
} from "@/lib/whoop/records"
import { isWhoopConfigured, missingWhoopScopes, readWhoopConfig, WHOOP_SCOPES } from "@/lib/whoop/config"
import { createWhoopOAuthState, parseWhoopOAuthState } from "@/lib/whoop/oauth-state"

const NY = "America/New_York"
const MIN = 60_000

describe("mapWhoopWorkout", () => {
  it("lands a run as running cardio on the tracking day, converting kJ to kcal", () => {
    const mapped = mapWhoopWorkout(
      {
        id: "w-1",
        sport_name: "running",
        start: "2026-11-10T14:00:00.000Z", // 9:00 local
        end: "2026-11-10T14:45:00.000Z",
        score_state: "SCORED",
        score: { average_heart_rate: 151.4, kilojoule: 2092, distance_meter: 8000 },
      },
      NY,
    )
    expect(mapped).toMatchObject({
      kind: "cardio",
      externalId: "whoop:workout:w-1",
      dateYmd: "2026-11-10",
      data: {
        activityType: "running",
        displayName: "Running",
        minutes: 45,
        calories: 500,
        distanceMeters: 8000,
        avgHeartRate: 151,
      },
    })
  })

  it("puts a 2am session on the previous tracking day (5am→5am, same as steps)", () => {
    const mapped = mapWhoopWorkout(
      { id: "w-2", sport_name: "Cycling", start: "2026-11-11T07:00:00Z", end: "2026-11-11T07:40:00Z" },
      NY,
    )
    expect(mapped.kind === "cardio" && mapped.dateYmd).toBe("2026-11-10")
  })

  it("keeps times but drops score fields on unscored workouts", () => {
    const mapped = mapWhoopWorkout(
      {
        id: "w-3",
        sport_name: "rowing",
        start: "2026-11-10T14:00:00Z",
        end: "2026-11-10T14:20:00Z",
        score_state: "PENDING_SCORE",
        score: { kilojoule: 999 },
      },
      NY,
    )
    expect(mapped).toMatchObject({ kind: "cardio", data: { activityType: "rowing", calories: null } })
  })

  it("maps strength and yoga to workouts", () => {
    expect(
      mapWhoopWorkout(
        { id: "w-4", sport_name: "Weightlifting", start: "2026-11-10T22:00:00Z", end: "2026-11-10T23:00:00Z" },
        NY,
      ),
    ).toMatchObject({
      kind: "workout",
      externalId: "whoop:workout:w-4",
      dateYmd: "2026-11-10",
      data: { type: "strength", name: "Weightlifting", duration: 60 },
    })
    expect(
      mapWhoopWorkout(
        { id: "w-5", sport_name: "yoga", start: "2026-11-10T22:00:00Z", end: "2026-11-10T22:30:00Z" },
        NY,
      ),
    ).toMatchObject({ kind: "workout", data: { type: "yoga" } })
  })

  it("files hikes and rucks as cardio sessions with duration and calories; skips plain walks", () => {
    const base = {
      id: "x",
      start: "2026-11-10T14:00:00Z",
      end: "2026-11-10T14:45:00Z",
      score_state: "SCORED",
      score: { kilojoule: 836.8, average_heart_rate: 104.6, distance_meter: 4000 },
    }
    expect(mapWhoopWorkout({ ...base, sport_name: "Hiking/Rucking" }, NY)).toEqual({
      kind: "cardio",
      externalId: "whoop:workout:x",
      dateYmd: "2026-11-10",
      data: {
        startTime: new Date("2026-11-10T14:00:00Z"),
        endTime: new Date("2026-11-10T14:45:00Z"),
        activityType: "cardio",
        displayName: "Hiking/Rucking",
        minutes: 45,
        calories: 200,
        distanceMeters: 4000,
        avgHeartRate: 105,
      },
    })
    for (const sport of ["Hiking", "Rucking", "hiking"]) {
      expect(mapWhoopWorkout({ ...base, sport_name: sport }, NY)).toMatchObject({
        kind: "cardio",
        data: { activityType: "cardio", displayName: sport.charAt(0).toUpperCase() + sport.slice(1), minutes: 45, calories: 200 },
      })
    }
    // Steps already capture walking: never cardio, never a workout.
    for (const sport of ["Walking", "walking"]) {
      expect(mapWhoopWorkout({ ...base, sport_name: sport }, NY)).toEqual({
        kind: "skip",
        reason: "walking",
        sport: "walking",
      })
    }
    // Same 3-minute floor as other cardio.
    expect(
      mapWhoopWorkout({ ...base, sport_name: "Hiking", end: "2026-11-10T14:02:00Z" }, NY),
    ).toMatchObject({ kind: "skip", reason: "short", sport: "hiking" })
  })

  it("lands other unrecognised sports (recovery activities, unknown) as generic workouts", () => {
    const base = { id: "x", start: "2026-11-10T14:00:00Z", end: "2026-11-10T14:30:00Z" }
    expect(mapWhoopWorkout({ ...base, sport_name: "sauna" }, NY)).toMatchObject({
      kind: "workout",
      externalId: "whoop:workout:x",
      dateYmd: "2026-11-10",
      generic: true,
      data: { type: "workout", name: "Sauna", duration: 30 },
    })
    for (const sport of ["sauna", "meditation", "Ice Bath", "Some New Sport", null]) {
      expect(mapWhoopWorkout({ ...base, sport_name: sport }, NY)).toMatchObject({
        kind: "workout",
        generic: true,
        data: { type: "workout" },
      })
    }
    expect(mapWhoopWorkout({ ...base, sport_name: null }, NY)).toMatchObject({ data: { name: "Workout" } })
    expect(
      mapWhoopWorkout({ ...base, sport_name: "Weightlifting" }, NY),
    ).toMatchObject({ kind: "workout", generic: false })
  })

  it("skips only sub-3-minute cardio and malformed records", () => {
    const base = { id: "x", start: "2026-11-10T14:00:00Z", end: "2026-11-10T14:30:00Z" }
    expect(
      mapWhoopWorkout({ ...base, sport_name: "running", end: "2026-11-10T14:01:00Z" }, NY),
    ).toMatchObject({ kind: "skip", reason: "short" })
    expect(mapWhoopWorkout({ ...base, sport_name: "running", start: "nope" }, NY)).toMatchObject({
      kind: "skip",
      reason: "invalid",
    })
    expect(
      mapWhoopWorkout({ ...base, sport_name: "running", end: "2026-11-10T13:00:00Z" }, NY),
    ).toMatchObject({ kind: "skip", reason: "invalid" })
  })

  it("normalizes Whoop's display-style sport names", () => {
    expect(normalizeWhoopSport("Track & Field")).toBe("track_field")
    expect(normalizeWhoopSport("Functional Fitness")).toBe("functional_fitness")
    expect(normalizeWhoopSport(null)).toBe("")
  })

  it("keys rows by Whoop id so re-syncs upsert instead of duplicating", () => {
    const w = { id: "uuid-9", sport_name: "running", start: "2026-11-10T14:00:00Z", end: "2026-11-10T14:30:00Z" }
    const first = mapWhoopWorkout(w, NY)
    const rescored = mapWhoopWorkout({ ...w, end: "2026-11-10T14:35:00Z", score_state: "SCORED" }, NY)
    expect(first.kind === "cardio" && first.externalId).toBe(whoopWorkoutExternalId("uuid-9"))
    expect(rescored.kind === "cardio" && rescored.externalId).toBe(whoopWorkoutExternalId("uuid-9"))
  })
})

describe("mapWhoopSleep", () => {
  const night = {
    id: "s-1",
    start: "2026-11-10T03:30:00Z", // 22:30 local on the 9th
    end: "2026-11-10T11:30:00Z", // 06:30 local on the 10th
    nap: false,
    score_state: "SCORED",
    score: {
      stage_summary: {
        total_in_bed_time_milli: 480 * MIN,
        total_awake_time_milli: 30 * MIN,
        total_light_sleep_time_milli: 230 * MIN,
        total_slow_wave_sleep_time_milli: 100 * MIN,
        total_rem_sleep_time_milli: 120 * MIN,
        disturbance_count: 9,
      },
      sleep_efficiency_percentage: 93.75,
    },
  }

  it("files a night on the tracking day of the wake-up with stage minutes", () => {
    const mapped = mapWhoopSleep(night, NY)
    expect(mapped).not.toBeNull()
    expect(mapped!.externalId).toBe(whoopSleepExternalId("s-1"))
    expect(mapped!.dateYmd).toBe("2026-11-10")
    expect(mapped!.data).toMatchObject({
      remMinutes: 120,
      lightMinutes: 230,
      deepMinutes: 100,
      awakeMinutes: 30,
      minutesAsleep: 450,
      minutesInSleepPeriod: 480,
      interruptionCount: 9,
      efficiency: 93.8,
      notes: "Synced from Whoop",
    })
    expect(mapped!.data.score).toBeGreaterThan(0)
    expect(mapped!.data.quality).toBe(Math.round(mapped!.data.score! / 20))
  })

  it("files a wake-up before 5am on the previous tracking day", () => {
    const mapped = mapWhoopSleep({ ...night, start: "2026-11-10T02:00:00Z", end: "2026-11-10T09:00:00Z" }, NY)
    expect(mapped!.dateYmd).toBe("2026-11-09")
  })

  it("lands unscored sleeps with times only, and rejects malformed ones", () => {
    const pending = mapWhoopSleep({ ...night, score_state: "PENDING_SCORE" }, NY)
    expect(pending!.data).toMatchObject({ minutesAsleep: null, remMinutes: null, score: null, quality: 3 })
    expect(+pending!.data.wakeTime - +pending!.data.bedtime).toBe(480 * MIN)
    expect(mapWhoopSleep({ ...night, end: night.start }, NY)).toBeNull()
    expect(mapWhoopSleep({ ...night, id: "" }, NY)).toBeNull()
  })

  it("marks naps", () => {
    expect(mapWhoopSleep({ ...night, nap: true }, NY)!.data.notes).toBe("Nap synced from Whoop")
  })
})

describe("mapWhoopRecoveries", () => {
  it("files HRV and resting HR on the day of the sleep they were scored from", () => {
    const ends = new Map([["s-1", new Date("2026-11-10T11:30:00Z")]])
    const rows = mapWhoopRecoveries(
      [
        {
          cycle_id: 1,
          sleep_id: "s-1",
          created_at: "2026-11-11T20:00:00Z", // ignored: sleep join wins
          score_state: "SCORED",
          score: { resting_heart_rate: 52.4, hrv_rmssd_milli: 61.234 },
        },
      ],
      ends,
      NY,
    )
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: whoopVitalsExternalId("2026-11-10"),
        dateYmd: "2026-11-10",
        data: { restingHeartRate: 52, hrvMs: 61.2, hrAvg: null, hrMax: null },
      }),
    ])
  })

  it("falls back to created_at, skips unscored, and keeps one row per day (latest wake)", () => {
    const rows = mapWhoopRecoveries(
      [
        { cycle_id: 1, sleep_id: "gone", created_at: "2026-11-10T12:00:00Z", score_state: "SCORED", score: { resting_heart_rate: 60 } },
        { cycle_id: 2, created_at: "2026-11-10T20:00:00Z", score_state: "SCORED", score: { resting_heart_rate: 55, hrv_rmssd_milli: 70 } },
        { cycle_id: 3, created_at: "2026-11-11T12:00:00Z", score_state: "PENDING_SCORE", score: null },
        { cycle_id: 4, created_at: "2026-11-11T12:00:00Z", score_state: "SCORED", score: {} },
      ],
      new Map(),
      NY,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ dateYmd: "2026-11-10", data: { restingHeartRate: 55, hrvMs: 70 } })
  })

  it("files a pre-5am wake-up on that morning's calendar day, like Google Health's daily resting HR", () => {
    // Shift worker: wakes 04:30 NY on the 11th after waking 07:00 on the 10th.
    const ends = new Map([
      ["s-10", new Date("2026-11-10T12:00:00Z")],
      ["s-11", new Date("2026-11-11T09:30:00Z")],
    ])
    const rows = mapWhoopRecoveries(
      [
        { cycle_id: 1, sleep_id: "s-10", score_state: "SCORED", score: { resting_heart_rate: 50, hrv_rmssd_milli: 80 } },
        { cycle_id: 2, sleep_id: "s-11", score_state: "SCORED", score: { resting_heart_rate: 58, hrv_rmssd_milli: 40 } },
      ],
      ends,
      NY,
    )
    // Before the fix both landed on the 10th's tracking day, the later one overwrote
    // the 10th and the 11th had no resting HR at all.
    expect(rows.map((r) => [r.dateYmd, r.data.restingHeartRate]).sort()).toEqual([
      ["2026-11-10", 50],
      ["2026-11-11", 58],
    ])
    expect(whoopVitalsDayKey(new Date("2026-11-11T09:30:00Z"), NY)).toBe("2026-11-11")
  })

  it("always lands a scored recovery whose linked sleep is missing", () => {
    const recovery = {
      cycle_id: 9,
      sleep_id: "not-fetched",
      created_at: "2026-11-12T12:15:00Z",
      updated_at: "2026-11-12T12:20:00Z",
      score_state: "SCORED",
      score: { resting_heart_rate: 49.6, hrv_rmssd_milli: 90 },
    }
    expect(mapWhoopRecoveries([recovery], new Map(), NY)).toEqual([
      expect.objectContaining({
        externalId: whoopVitalsExternalId("2026-11-12"),
        dateYmd: "2026-11-12",
        data: { restingHeartRate: 50, hrvMs: 90, hrAvg: null, hrMax: null },
      }),
    ])
    // No created_at either: updated_at still anchors it.
    expect(
      mapWhoopRecoveries([{ ...recovery, created_at: null }], new Map(), NY),
    ).toMatchObject([{ dateYmd: "2026-11-12", data: { restingHeartRate: 50 } }])
    expect(whoopRecoveryWakeTime({ ...recovery, created_at: null }, new Map())).toEqual(
      new Date("2026-11-12T12:20:00Z"),
    )
    // Merged with its cycle, the row keeps resting HR / HRV and gains the day's HR.
    const merged = mergeWhoopVitals(mapWhoopRecoveries([recovery], new Map(), NY), [
      { dateYmd: "2026-11-12", start: new Date("2026-11-12T04:00:00Z"), hrAvg: 64, hrMax: 150 },
    ])
    expect(merged).toMatchObject([
      { dateYmd: "2026-11-12", data: { restingHeartRate: 50, hrvMs: 90, hrAvg: 64, hrMax: 150 } },
    ])
  })
})

describe("mapWhoopCycles / mergeWhoopVitals", () => {
  const cycle = {
    id: 7,
    start: "2026-11-10T03:30:00Z", // 22:30 local on the 9th: sleep onset
    end: "2026-11-11T03:45:00Z",
    score_state: "SCORED",
    score: { strain: 14.2, kilojoule: 9000, average_heart_rate: 68.4, max_heart_rate: 171.6 },
  }

  it("files a cycle's day heart rate on the wake-up day of the sleep that started it", () => {
    const wake = new Map([["7", new Date("2026-11-10T11:30:00Z")]])
    expect(mapWhoopCycles([cycle], wake, NY)).toEqual([
      expect.objectContaining({ dateYmd: "2026-11-10", hrAvg: 68, hrMax: 172 }),
    ])
  })

  it("falls back to the cycle midpoint, waits on unjoined in-progress cycles, and skips unscored", () => {
    expect(mapWhoopCycles([cycle], new Map(), NY)).toMatchObject([{ dateYmd: "2026-11-10" }])
    expect(mapWhoopCycles([{ ...cycle, end: null }], new Map(), NY)).toEqual([])
    expect(mapWhoopCycles([{ ...cycle, score_state: "PENDING_SCORE" }], new Map(), NY)).toEqual([])
    expect(mapWhoopCycles([{ ...cycle, score: { strain: 3 } }], new Map(), NY)).toEqual([])
  })

  it("merges recovery and cycle into one vitals row per day; either alone still lands", () => {
    const recovery = mapWhoopRecoveries(
      [{ cycle_id: 7, sleep_id: "s", score_state: "SCORED", score: { resting_heart_rate: 50, hrv_rmssd_milli: 80 } }],
      new Map([["s", new Date("2026-11-10T11:30:00Z")]]),
      NY,
    )
    const merged = mergeWhoopVitals(recovery, [
      { dateYmd: "2026-11-10", start: new Date("2026-11-10T03:30:00Z"), hrAvg: 66, hrMax: 160 },
      { dateYmd: "2026-11-11", start: new Date("2026-11-11T03:45:00Z"), hrAvg: 70, hrMax: 150 },
    ])
    expect(merged).toHaveLength(2)
    expect(merged.find((r) => r.dateYmd === "2026-11-10")).toMatchObject({
      externalId: whoopVitalsExternalId("2026-11-10"),
      data: { restingHeartRate: 50, hrvMs: 80, hrAvg: 66, hrMax: 160 },
    })
    expect(merged.find((r) => r.dateYmd === "2026-11-11")).toMatchObject({
      externalId: whoopVitalsExternalId("2026-11-11"),
      data: { restingHeartRate: null, hrvMs: null, hrAvg: 70, hrMax: 150 },
    })
  })
})

describe("whoopWeightValue", () => {
  it("converts Whoop's kilograms to the bodyweight goal's unit", () => {
    expect(whoopWeightValue({ weight_kilogram: 80 }, "lbs")).toBe(176.4)
    expect(whoopWeightValue({ weight_kilogram: 80 }, null)).toBe(176.4)
    expect(whoopWeightValue({ weight_kilogram: 80.04 }, "kg")).toBe(80)
    expect(whoopWeightValue({ weight_kilogram: 0 }, "lbs")).toBeNull()
    expect(whoopWeightValue({ height_meter: 1.8 }, "lbs")).toBeNull()
    expect(whoopWeightValue(null, "lbs")).toBeNull()
  })
})

describe("Whoop naps", () => {
  it("keep their own row, and the night (the longest sleep) stays the day's record", () => {
    const night = mapWhoopSleep(
      { id: "night", start: "2026-11-10T03:30:00Z", end: "2026-11-10T11:30:00Z", nap: false },
      NY,
    )!
    const nap = mapWhoopSleep(
      {
        id: "nap",
        start: "2026-11-10T19:00:00Z", // 14:00 local, synced later
        end: "2026-11-10T20:00:00Z",
        nap: true,
        score_state: "SCORED",
        score: { stage_summary: { total_light_sleep_time_milli: 40 * MIN, total_rem_sleep_time_milli: 10 * MIN } },
      },
      NY,
    )!
    expect(nap.dateYmd).toBe(night.dateYmd)
    expect(nap.externalId).not.toBe(night.externalId)
    const rows = [{ ...nap.data, id: "nap" }, { ...night.data, id: "night" }]
    expect(pickPrimarySleepEntry(rows)?.id).toBe("night")
  })
})

describe("Whoop config", () => {
  beforeEach(() => {
    vi.stubEnv("WHOOP_CLIENT_ID", "")
    vi.stubEnv("WHOOP_CLIENT_SECRET", "")
    vi.stubEnv("WHOOP_REDIRECT_URI", "")
  })
  afterEach(() => vi.unstubAllEnvs())

  it("is not configured unless all three env vars are set", () => {
    expect(isWhoopConfigured()).toBe(false)
    vi.stubEnv("WHOOP_CLIENT_ID", "id")
    vi.stubEnv("WHOOP_CLIENT_SECRET", "s")
    expect(isWhoopConfigured()).toBe(false)
    vi.stubEnv("WHOOP_REDIRECT_URI", "not a url")
    expect(isWhoopConfigured()).toBe(false)
    vi.stubEnv("WHOOP_REDIRECT_URI", "https://itslos.com/api/whoop/callback")
    expect(readWhoopConfig()).toEqual({
      clientId: "id",
      clientSecret: "s",
      redirectUri: "https://itslos.com/api/whoop/callback",
    })
  })

  it("requests exactly the documented scopes, including offline for a refresh token", () => {
    expect([...WHOOP_SCOPES].sort()).toEqual(
      [
        "offline",
        "read:body_measurement",
        "read:cycles",
        "read:profile",
        "read:recovery",
        "read:sleep",
        "read:workout",
      ].sort(),
    )
  })

  it("reports required scopes the member didn't grant", () => {
    expect(missingWhoopScopes(WHOOP_SCOPES.join(" "))).toEqual([])
    expect(missingWhoopScopes("read:recovery read:sleep read:workout")).toEqual(["offline"])
    expect(missingWhoopScopes(null)).toHaveLength(4)
  })

  it("round-trips signed OAuth state and rejects tampering", () => {
    vi.stubEnv("WHOOP_CLIENT_ID", "id")
    vi.stubEnv("WHOOP_CLIENT_SECRET", "secret")
    vi.stubEnv("WHOOP_REDIRECT_URI", "https://itslos.com/api/whoop/callback")
    const state = createWhoopOAuthState("user-1")
    expect(state.length).toBeGreaterThanOrEqual(8)
    expect(parseWhoopOAuthState(state)).toEqual({ userId: "user-1" })
    const [payload, sig] = state.split(".")
    const forged = Buffer.from(JSON.stringify({ u: "user-2", t: Date.now() })).toString("base64url")
    expect(() => parseWhoopOAuthState(`${forged}.${sig}`)).toThrow()
    expect(() => parseWhoopOAuthState(`${payload}.bad`)).toThrow()
  })
})
