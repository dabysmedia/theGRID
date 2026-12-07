import { afterAll, afterEach, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for garmin.integration.
const enabled = process.env.WHOOP_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

const REDIRECT = "https://itslos.com/api/whoop/callback"

it.skipIf(!enabled)(
  "connects over OAuth, lands recovery/sleep/workouts on tracking days without double counting, and keeps one wearable per profile",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { GET: connect } = await import("@/app/api/whoop/connect/route")
    const { GET: callback } = await import("@/app/api/whoop/callback/route")
    const { GET: status } = await import("@/app/api/whoop/status/route")
    const { POST: sync } = await import("@/app/api/whoop/sync/route")
    const { DELETE: disconnect } = await import("@/app/api/whoop/disconnect/route")
    const { POST: garminPost } = await import("@/app/api/garmin/route")
    const { GET: getCommunity } = await import("@/app/api/community/route")
    const { GET: getVitals } = await import("@/app/api/vitals/route")
    const { GET: getCardio } = await import("@/app/api/cardio/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const a = await prisma.user.create({ data: { name: "Whoop fixture", timeZone: "UTC" } })
    const b = await prisma.user.create({ data: { name: "Garmin member", timeZone: "UTC" } })
    const c = await prisma.user.create({ data: { name: "Second profile", timeZone: "UTC" } })
    await prisma.garminConnection.create({
      data: { userId: b.id, encryptedKey: "fixture", keyHash: "whoop-fixture-" + b.id },
    })
    const cookie = async (id: string) => USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token
    const [ca, cb, cc] = [await cookie(a.id), await cookie(b.id), await cookie(c.id)]
    const req = (url: string, cookieHeader: string, init?: { method?: string; body?: object }) =>
      new NextRequest(new URL(url, "http://0.0.0.0:8080"), {
        method: init?.method ?? "GET",
        headers: { cookie: cookieHeader, "Content-Type": "application/json" },
        body: init?.body ? JSON.stringify(init.body) : undefined,
      })

    // --- Unconfigured: nothing breaks, control reports not configured.
    vi.stubEnv("WHOOP_CLIENT_ID", "")
    vi.stubEnv("WHOOP_CLIENT_SECRET", "")
    vi.stubEnv("WHOOP_REDIRECT_URI", "")
    expect(await (await status(req("/api/whoop/status", ca))).json()).toMatchObject({
      configured: false,
      connected: false,
    })
    expect((await connect(req("/api/whoop/connect", ca))).status).toBe(503)
    expect((await sync(req("/api/whoop/sync", ca, { method: "POST", body: {} }))).status).toBe(503)

    vi.stubEnv("WHOOP_CLIENT_ID", "client")
    vi.stubEnv("WHOOP_CLIENT_SECRET", "secret")
    vi.stubEnv("WHOOP_REDIRECT_URI", REDIRECT)

    // Yesterday's tracking day, so every fixture time is safely in the past.
    const day = addDaysToYmd(stepsDayKey(new Date(), "UTC"), -1)
    const prev = addDaysToYmd(day, -1)
    const iso = (ymd: string, hm: string) => `${ymd}T${hm}:00.000Z`
    const sleeps = [
      {
        id: "sleep-night",
        start: iso(prev, "23:00"),
        end: iso(day, "07:00"),
        nap: false,
        score_state: "SCORED",
        score: {
          stage_summary: {
            total_in_bed_time_milli: 480 * 60_000,
            total_awake_time_milli: 30 * 60_000,
            total_light_sleep_time_milli: 240 * 60_000,
            total_slow_wave_sleep_time_milli: 90 * 60_000,
            total_rem_sleep_time_milli: 120 * 60_000,
            disturbance_count: 4,
          },
          sleep_efficiency_percentage: 93.75,
        },
      },
    ]
    const cycles = [
      {
        id: 1,
        start: iso(prev, "23:00"),
        end: null,
        score_state: "SCORED",
        score: { strain: 11.4, kilojoule: 8800, average_heart_rate: 67, max_heart_rate: 168 },
      },
    ]
    const recoveries = [
      {
        cycle_id: 1,
        sleep_id: "sleep-night",
        created_at: iso(day, "07:30"),
        score_state: "SCORED",
        score: { recovery_score: 70, resting_heart_rate: 51, hrv_rmssd_milli: 64.5 },
      },
      {
        // Its sleep never comes back from Whoop: the recovery must still land.
        cycle_id: 0,
        sleep_id: "sleep-not-fetched",
        created_at: iso(prev, "07:10"),
        score_state: "SCORED",
        score: { recovery_score: 40, resting_heart_rate: 56, hrv_rmssd_milli: 38.2 },
      },
    ]
    let workoutPages: Array<Array<Record<string, unknown>>> = [
      [
        { id: "wk-run", sport_name: "running", start: iso(day, "12:00"), end: iso(day, "12:40"), score_state: "SCORED", score: { kilojoule: 1674, average_heart_rate: 150, distance_meter: 7000 } },
        { id: "wk-ruck", sport_name: "Hiking/Rucking", start: iso(day, "15:00"), end: iso(day, "16:00"), score_state: "SCORED", score: { kilojoule: 1046, average_heart_rate: 98 } },
        // Plain walks are already in steps: never imported, as cardio or as a workout.
        { id: "wk-walk", sport_name: "walking", start: iso(day, "17:00"), end: iso(day, "17:45"), score_state: "SCORED", score: { kilojoule: 600, average_heart_rate: 95 } },
        { id: "wk-sauna", sport_name: "Sauna", start: iso(day, "20:00"), end: iso(day, "20:30") },
      ],
      [
        // Overlapping page repeats a record: must not double count.
        { id: "wk-run", sport_name: "running", start: iso(day, "12:00"), end: iso(day, "12:40"), score_state: "SCORED", score: { kilojoule: 1674 } },
        { id: "wk-lift", sport_name: "Weightlifting", start: iso(day, "18:00"), end: iso(day, "19:00") },
      ],
    ]
    const revoked: string[] = []
    let tokenCounter = 0
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const auth = new Headers(init?.headers).get("authorization") ?? ""
      if (url.host === "personal.connectapi.garmin.com") return new Response("garmin.token.sig")
      if (url.pathname === "/oauth/oauth2/token") {
        const body = new URLSearchParams(String(init?.body))
        expect(body.get("client_id")).toBe("client")
        expect(body.get("client_secret")).toBe("secret")
        expect(body.get("grant_type")).toBe("authorization_code")
        expect(body.get("redirect_uri")).toBe(REDIRECT)
        tokenCounter++
        return Response.json({
          access_token: `access-${tokenCounter}`,
          refresh_token: `refresh-${tokenCounter}`,
          expires_in: 3600,
          scope: "read:profile read:body_measurement read:cycles read:recovery read:sleep read:workout offline",
          token_type: "bearer",
        })
      }
      expect(auth).toMatch(/^Bearer access-\d+$/)
      if (url.pathname === "/developer/v2/user/access" && init?.method === "DELETE") {
        revoked.push(auth)
        return new Response(null, { status: 204 })
      }
      if (url.pathname === "/developer/v2/user/profile/basic")
        return Response.json({ user_id: 10129, first_name: "Fix", last_name: "Ture" })
      if (url.pathname !== "/developer/v2/user/measurement/body")
        expect(Number(url.searchParams.get("limit"))).toBeLessThanOrEqual(25)
      if (url.pathname === "/developer/v2/activity/sleep") return Response.json({ records: sleeps, next_token: null })
      if (url.pathname === "/developer/v2/recovery") return Response.json({ records: recoveries, next_token: "" })
      if (url.pathname === "/developer/v2/cycle") return Response.json({ records: cycles, next_token: null })
      if (url.pathname === "/developer/v2/user/measurement/body")
        return Response.json({ height_meter: 1.8, weight_kilogram: 80, max_heart_rate: 190 })
      if (url.pathname === "/developer/v2/activity/workout") {
        const page = url.searchParams.get("nextToken") === "p2" ? 1 : 0
        return Response.json({
          records: workoutPages[page] ?? [],
          next_token: page === 0 && workoutPages.length > 1 ? "p2" : null,
        })
      }
      throw new Error("Unexpected fetch " + url)
    })

    async function oauth(cookieHeader: string) {
      const started = await connect(req("/api/whoop/connect", cookieHeader))
      expect(started.status).toBe(200)
      const authUrl = new URL((await started.json()).url)
      expect(authUrl.origin + authUrl.pathname).toBe("https://api.prod.whoop.com/oauth/oauth2/auth")
      expect(authUrl.searchParams.get("redirect_uri")).toBe(REDIRECT)
      expect(authUrl.searchParams.get("scope")).toContain("offline")
      const state = authUrl.searchParams.get("state")!
      const res = await callback(req(`/api/whoop/callback?code=abc&state=${encodeURIComponent(state)}`, cookieHeader))
      expect(res.status).toBe(307)
      const location = new URL(res.headers.get("location")!)
      expect(location.origin).toBe("https://itslos.com")
      return location.searchParams
    }

    // --- Connect + initial sync.
    const connected = await oauth(ca)
    expect(Object.fromEntries(connected)).toEqual({ whoop: "connected", sync: "ok" })
    expect(await (await status(req("/api/whoop/status", ca))).json()).toMatchObject({
      configured: true,
      connected: true,
      memberName: "Fix Ture",
      lastSyncError: null,
    })
    const stored = await prisma.whoopConnection.findUniqueOrThrow({ where: { userId: a.id } })
    expect(stored).toMatchObject({ whoopUserId: "10129", refreshToken: "refresh-1" })

    // --- Re-syncs never double count.
    for (let i = 0; i < 2; i++) {
      const res = await sync(req("/api/whoop/sync", ca, { method: "POST", body: { days: 7 } }))
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ genericSports: { sauna: 1 }, skippedShort: {} })
    }
    const where = { userId: a.id, source: "whoop" }
    const storedDay = new Date(`${day}T12:00:00.000Z`)
    expect(await prisma.vitalDailyEntry.findMany({ where, orderBy: { date: "asc" } })).toEqual([
      expect.objectContaining({
        date: new Date(`${prev}T12:00:00.000Z`),
        restingHeartRate: 56,
        hrvMs: 38.2,
        externalId: `whoop:vitals:${prev}`,
      }),
      expect.objectContaining({
        date: storedDay,
        restingHeartRate: 51,
        hrvMs: 64.5,
        hrAvg: 67,
        hrMax: 168,
        externalId: `whoop:vitals:${day}`,
      }),
    ])
    expect(await prisma.sleepEntry.findMany({ where })).toEqual([
      expect.objectContaining({ date: storedDay, minutesAsleep: 450, deepMinutes: 90, externalId: "whoop:sleep:sleep-night" }),
    ])
    expect(await prisma.cardioEntry.findMany({ where, orderBy: { startTime: "asc" } })).toEqual([
      expect.objectContaining({ date: storedDay, activityType: "running", minutes: 40, calories: 400 }),
      // Hikes/rucks are cardio sessions, keeping duration and calories; the walk is gone.
      expect.objectContaining({
        date: storedDay,
        activityType: "cardio",
        displayName: "Hiking/Rucking",
        minutes: 60,
        calories: 250,
        avgHeartRate: 98,
      }),
    ])
    const synced = await prisma.workoutEntry.findMany({ where, orderBy: { name: "asc" } })
    expect(synced).toEqual([
      expect.objectContaining({ date: storedDay, type: "workout", name: "Sauna", duration: 30 }),
      expect.objectContaining({ date: storedDay, type: "strength", name: "Weightlifting", duration: 60 }),
    ])

    // --- Vitals screens read Whoop's resting HR even beside an older Google Health
    // row for the same day that has no resting HR (kept from a previous link).
    await prisma.vitalDailyEntry.create({
      data: {
        userId: a.id,
        date: storedDay,
        hrAvg: 72,
        hrMin: 47,
        thresholdsJson: JSON.stringify([{ zone: "FAT_BURN", minBpm: 110, maxBpm: 130 }]),
        source: "google-health",
        externalId: `google-health:vitals:${day}`,
        updatedAt: new Date(Date.now() - 86_400_000),
      },
    })
    const vitals = await (await getVitals(req(`/api/vitals?date=${day}`, ca))).json()
    expect(vitals).toMatchObject({ restingHeartRate: 51, hrvMs: 64.5, hrAvg: 67, hrMin: 47, hrMax: 168 })
    expect(vitals.trend14.find((d: { date: string }) => d.date === day)).toMatchObject({ restingHeartRate: 51, hrvMs: 64.5 })
    expect(vitals.trend14.find((d: { date: string }) => d.date === prev)).toMatchObject({ restingHeartRate: 56, hrvMs: 38.2 })
    const cardioDay = await (await getCardio(req(`/api/cardio?date=${day}`, ca))).json()
    expect(cardioDay.heartRate.restingHeartRate).toBe(51)
    await prisma.vitalDailyEntry.deleteMany({ where: { userId: a.id, source: "google-health" } })
    // Whoop's profile weight lands once (80 kg → lbs), not once per sync.
    expect(
      await prisma.longGoalEntry.findMany({ where: { source: "whoop", goal: { userId: a.id, category: "bodyweight" } } }),
    ).toEqual([expect.objectContaining({ value: 176.4, externalId: expect.stringMatching(/^whoop:weight:/) })])

    // Grading reads the same day buckets.
    const community = await getCommunity(
      new NextRequest(`http://localhost/api/community?month=${day.slice(0, 7)}`, { headers: { cookie: cc } }),
    )
    expect(community.status).toBe(200)
    const snapshot = await community.json()
    expect(snapshot.days[day][a.id]).toMatchObject({ sleepHours: 7.5 })
    expect(snapshot.days[day][a.id].cardio).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Running", minutes: 40 }),
        expect.objectContaining({ minutes: 60 }),
      ]),
    )
    expect(snapshot.members.find((m: { id: string }) => m.id === a.id).wearable).toMatchObject({
      provider: "Whoop",
      needsAttention: false,
    })

    // --- A workout deleted on Whoop disappears from the synced window.
    workoutPages = [workoutPages[0].filter((w) => w.id !== "wk-run")]
    expect((await sync(req("/api/whoop/sync", ca, { method: "POST", body: { days: 7 } }))).status).toBe(200)
    expect(await prisma.cardioEntry.findMany({ where, select: { displayName: true } })).toEqual([{ displayName: "Hiking/Rucking" }])
    expect(await prisma.workoutEntry.findMany({ where, select: { name: true } })).toEqual([{ name: "Sauna" }])
    expect(await prisma.sleepEntry.count({ where })).toBe(1)

    // --- One wearable per profile, both directions.
    const garminBlocked = await garminPost(
      new NextRequest("http://localhost/api/garmin", {
        method: "POST",
        headers: { cookie: ca, "Content-Type": "application/json" },
        body: JSON.stringify({ key: "fixture-key" }),
      }),
    )
    expect(garminBlocked.status).toBe(409)
    expect((await garminBlocked.json()).error).toBe("Disconnect Whoop on this profile before connecting Garmin.")

    revoked.length = 0
    const refused = await oauth(cb)
    expect(refused.get("whoop")).toBe("error")
    expect(refused.get("message")).toBe("Disconnect Garmin on this profile before connecting Whoop.")
    expect(revoked).toHaveLength(1)
    expect(await prisma.whoopConnection.count({ where: { userId: b.id } })).toBe(0)

    // The same Whoop account can't feed a second profile.
    const dup = await oauth(cc)
    expect(dup.get("message")).toBe("That Whoop account is already connected to another THEGRID profile.")
    expect(await prisma.whoopConnection.count({ where: { userId: c.id } })).toBe(0)

    // --- Disconnect revokes on Whoop and keeps synced history.
    revoked.length = 0
    expect(await (await disconnect(req("/api/whoop/disconnect", ca, { method: "DELETE" }))).json()).toEqual({
      ok: true,
      disconnected: true,
    })
    expect(revoked).toHaveLength(1)
    expect(await prisma.whoopConnection.count({ where: { userId: a.id } })).toBe(0)
    expect(await prisma.sleepEntry.count({ where })).toBe(1)
    expect(await (await status(req("/api/whoop/status", ca))).json()).toMatchObject({ connected: false })
  },
  60_000,
)
