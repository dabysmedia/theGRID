import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mapStravaActivity, stravaExternalId } from "@/lib/strava/activities"
import { hasActivityReadAll, isStravaConfigured, readStravaConfig } from "@/lib/strava/config"
import { createStravaOAuthState, parseStravaOAuthState } from "@/lib/strava/oauth-state"

const NY = "America/New_York"

describe("mapStravaActivity", () => {
  it("lands a ride as cycling cardio on the tracking day using moving time", () => {
    const mapped = mapStravaActivity(
      {
        id: 123,
        name: "Morning Ride",
        sport_type: "GravelRide",
        start_date: "2026-11-10T14:00:00Z", // 9:00 local
        moving_time: 3000,
        elapsed_time: 3600,
        distance: 25000,
        average_heartrate: 141.6,
        kilojoules: 640.2,
      },
      NY,
    )
    expect(mapped.kind).toBe("cardio")
    if (mapped.kind !== "cardio") return
    expect(mapped.externalId).toBe("strava:activity:123")
    expect(mapped.dateYmd).toBe("2026-11-10")
    expect(mapped.data).toMatchObject({
      activityType: "cycling",
      displayName: "Morning Ride",
      minutes: 50,
      distanceMeters: 25000,
      avgHeartRate: 142,
      calories: 640,
    })
    expect(mapped.data.endTime.toISOString()).toBe("2026-11-10T15:00:00.000Z")
  })

  it("puts a 2am run on the previous tracking day (5am→5am, same as steps)", () => {
    const mapped = mapStravaActivity(
      { id: 7, sport_type: "Run", start_date: "2026-11-11T07:00:00Z", moving_time: 1800 },
      NY,
    )
    expect(mapped.kind === "cardio" && mapped.dateYmd).toBe("2026-11-10")
  })

  it("falls back to the legacy type field", () => {
    const mapped = mapStravaActivity(
      { id: 8, type: "Swim", start_date: "2026-11-10T14:00:00Z", moving_time: 1200 },
      NY,
    )
    expect(mapped.kind === "cardio" && mapped.data.activityType).toBe("swimming")
  })

  it("maps strength sessions to workouts", () => {
    const mapped = mapStravaActivity(
      { id: 9, sport_type: "WeightTraining", start_date: "2026-11-10T22:00:00Z", elapsed_time: 2700 },
      NY,
    )
    expect(mapped).toMatchObject({
      kind: "workout",
      externalId: "strava:activity:9",
      dateYmd: "2026-11-10",
      data: { type: "strength", name: "Weight Training", duration: 45 },
    })
  })

  it("skips walks, unknown types, short and malformed activities", () => {
    const base = { id: 1, start_date: "2026-11-10T14:00:00Z", moving_time: 1800 }
    expect(mapStravaActivity({ ...base, sport_type: "Walk" }, NY)).toMatchObject({
      kind: "skip",
      reason: "type",
      sportType: "Walk",
    })
    expect(mapStravaActivity({ ...base, sport_type: "Golf" }, NY)).toMatchObject({ reason: "type" })
    expect(
      mapStravaActivity({ ...base, sport_type: "Ride", moving_time: 60, elapsed_time: 60 }, NY),
    ).toMatchObject({ kind: "skip", reason: "short" })
    expect(
      mapStravaActivity({ ...base, sport_type: "Ride", start_date: "nope" }, NY),
    ).toMatchObject({ kind: "skip", reason: "invalid" })
  })

  it("keys rows by Strava activity id so re-syncs upsert instead of duplicating", () => {
    const a = { id: 42, sport_type: "Run", start_date: "2026-11-10T14:00:00Z", moving_time: 1800 }
    const first = mapStravaActivity(a, NY)
    const renamed = mapStravaActivity({ ...a, name: "Renamed", moving_time: 1900 }, NY)
    expect(first.kind === "cardio" && first.externalId).toBe(stravaExternalId(42))
    expect(renamed.kind === "cardio" && renamed.externalId).toBe(stravaExternalId(42))
  })
})

describe("Strava config", () => {
  beforeEach(() => {
    vi.stubEnv("STRAVA_CLIENT_ID", "")
    vi.stubEnv("STRAVA_CLIENT_SECRET", "")
    vi.stubEnv("STRAVA_REDIRECT_URI", "")
  })
  afterEach(() => vi.unstubAllEnvs())

  it("is not configured unless all three env vars are set", () => {
    expect(isStravaConfigured()).toBe(false)
    vi.stubEnv("STRAVA_CLIENT_ID", "1")
    vi.stubEnv("STRAVA_CLIENT_SECRET", "s")
    expect(isStravaConfigured()).toBe(false)
    vi.stubEnv("STRAVA_REDIRECT_URI", "https://example.test/api/strava/callback")
    expect(readStravaConfig()).toEqual({
      clientId: "1",
      clientSecret: "s",
      redirectUri: "https://example.test/api/strava/callback",
    })
  })

  it("requires the activity:read_all scope to have been granted", () => {
    expect(hasActivityReadAll("read,activity:read_all")).toBe(true)
    expect(hasActivityReadAll("read,activity:read")).toBe(false)
    expect(hasActivityReadAll(null)).toBe(false)
  })

  it("round-trips signed OAuth state and rejects tampering", () => {
    vi.stubEnv("STRAVA_CLIENT_ID", "1")
    vi.stubEnv("STRAVA_CLIENT_SECRET", "secret")
    vi.stubEnv("STRAVA_REDIRECT_URI", "https://example.test/api/strava/callback")
    const state = createStravaOAuthState("user-1")
    expect(parseStravaOAuthState(state)).toEqual({ userId: "user-1" })
    const [payload] = state.split(".")
    const forged = Buffer.from(JSON.stringify({ u: "user-2", t: Date.now() })).toString("base64url")
    expect(() => parseStravaOAuthState(`${forged}.${state.split(".")[1]}`)).toThrow()
    expect(() => parseStravaOAuthState(`${payload}.bad`)).toThrow()
  })
})
