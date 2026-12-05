import { afterAll, afterEach, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for whoop.integration.
const enabled = process.env.GOOGLE_HEALTH_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "lets a Whoop profile add Google Health for steps only, narrows an existing full link, and keeps other pairings exclusive",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { GET: ghConnect } = await import("@/app/api/google-health/connect/route")
    const { GET: ghCallback } = await import("@/app/api/google-health/callback/route")
    const { GET: ghStatus } = await import("@/app/api/google-health/status/route")
    const { POST: ghSync } = await import("@/app/api/google-health/sync/route")
    const { syncGoogleHealthForAllUsers } = await import("@/lib/google-health/sync")
    const { GET: whoopConnect } = await import("@/app/api/whoop/connect/route")
    const { GET: whoopCallback } = await import("@/app/api/whoop/callback/route")
    const { DELETE: whoopDisconnect } = await import("@/app/api/whoop/disconnect/route")
    const { POST: garminPost } = await import("@/app/api/garmin/route")
    const { GET: getCommunity } = await import("@/app/api/community/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    vi.stubEnv("GOOGLE_CLIENT_ID", "g-client")
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "g-secret")
    vi.stubEnv("GOOGLE_REDIRECT_URI", "https://itslos.com/api/google-health/callback")
    vi.stubEnv("WHOOP_CLIENT_ID", "client")
    vi.stubEnv("WHOOP_CLIENT_SECRET", "secret")
    vi.stubEnv("WHOOP_REDIRECT_URI", "https://itslos.com/api/whoop/callback")

    const mk = (name: string) => prisma.user.create({ data: { name, timeZone: "UTC" } })
    const full = await mk("Full GH then Whoop")
    const whoopFirst = await mk("Whoop then GH")
    const garmin = await mk("Garmin member")
    const strava = await mk("Strava member")
    const ghOnly = await mk("GH only")
    await prisma.garminConnection.create({
      data: { userId: garmin.id, encryptedKey: "fixture", keyHash: "gh-steps-" + garmin.id },
    })
    await prisma.stravaConnection.create({
      data: {
        userId: strava.id,
        accessToken: "s",
        refreshToken: "s",
        expiresAt: new Date(Date.now() + 3_600_000),
        athleteId: "gh-steps-" + strava.id,
      },
    })
    const cookie = async (id: string) => USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token
    const req = (url: string, id: string, init?: { method?: string; body?: object }) =>
      cookie(id).then(
        (c) =>
          new NextRequest(new URL(url, "http://0.0.0.0:8080"), {
            method: init?.method ?? "GET",
            headers: { cookie: c, "Content-Type": "application/json" },
            body: init?.body ? JSON.stringify(init.body) : undefined,
          }),
      )

    // Yesterday's tracking day; the 03:00 bucket the next morning is before 5am, so it files on `day`.
    const day = addDaysToYmd(stepsDayKey(new Date(), "UTC"), -1)
    const next = addDaysToYmd(day, 1)
    const stepBuckets = [
      { startTime: `${day}T10:00:00Z`, endTime: `${day}T11:00:00Z`, steps: { countSum: "4000" } },
      { startTime: `${next}T03:00:00Z`, endTime: `${next}T04:00:00Z`, steps: { countSum: "1500" } },
    ]

    /** Every Google Health API path requested, so tests can assert what each mode asks for. */
    let healthCalls: string[] = []
    let tokenCounter = 0
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      const auth = new Headers(init?.headers).get("authorization") ?? ""
      const token = auth.replace(/^Bearer /, "")
      // --- Google
      if (url.host === "oauth2.googleapis.com" && url.pathname === "/token") {
        tokenCounter++
        return Response.json({
          access_token: `g-access-${tokenCounter}`,
          refresh_token: `g-refresh-${tokenCounter}`,
          expires_in: 3600,
          scope: "openid email",
        })
      }
      if (url.host === "oauth2.googleapis.com" && url.pathname === "/revoke") return new Response(null)
      if (url.host === "www.googleapis.com" && url.pathname === "/oauth2/v2/userinfo")
        return Response.json({ id: `sub-${token}`, email: `${token}@example.com` })
      if (url.host === "health.googleapis.com") {
        healthCalls.push(url.pathname)
        if (url.pathname.endsWith("/dataTypes/steps/dataPoints:rollUp"))
          return Response.json({ rollupDataPoints: stepBuckets })
        return Response.json({})
      }
      // --- Garmin key check
      if (url.host === "personal.connectapi.garmin.com") return new Response("garmin.token.sig")
      // --- Whoop (empty history; one Whoop account per access token)
      if (url.pathname === "/oauth/oauth2/token") {
        tokenCounter++
        return Response.json({
          access_token: `w-access-${tokenCounter}`,
          refresh_token: `w-refresh-${tokenCounter}`,
          expires_in: 3600,
          scope: "read:profile read:body_measurement read:cycles read:recovery read:sleep read:workout offline",
          token_type: "bearer",
        })
      }
      if (url.pathname === "/developer/v2/user/access") return new Response(null, { status: 204 })
      if (url.pathname === "/developer/v2/user/profile/basic")
        return Response.json({ user_id: Number(token.replace(/\D/g, "")), first_name: "W", last_name: token })
      if (url.pathname === "/developer/v2/user/measurement/body")
        return Response.json({ height_meter: 1.8, weight_kilogram: 80, max_heart_rate: 190 })
      if (url.pathname.startsWith("/developer/v2/")) return Response.json({ records: [], next_token: null })
      throw new Error("Unexpected fetch " + url)
    })

    async function googleOAuth(id: string) {
      const started = await ghConnect(await req("/api/google-health/connect", id))
      const state = new URL((await started.json()).url).searchParams.get("state")!
      const res = await ghCallback(
        await req(`/api/google-health/callback?code=abc&state=${encodeURIComponent(state)}`, id),
      )
      expect(res.status).toBe(307)
      return new URL(res.headers.get("location")!).searchParams
    }
    async function whoopOAuth(id: string) {
      const started = await whoopConnect(await req("/api/whoop/connect", id))
      const state = new URL((await started.json()).url).searchParams.get("state")!
      const res = await whoopCallback(
        await req(`/api/whoop/callback?code=abc&state=${encodeURIComponent(state)}`, id),
      )
      expect(res.status).toBe(307)
      return new URL(res.headers.get("location")!).searchParams
    }
    const status = async (id: string) => (await ghStatus(await req("/api/google-health/status", id))).json()
    const nonStepCalls = () => healthCalls.filter((p) => !p.includes("/dataTypes/steps/"))
    const stepsRows = (userId: string) =>
      prisma.stepEntry.findMany({ where: { userId, source: "google-health" } })
    const expectedSteps = [
      expect.objectContaining({
        date: new Date(`${day}T12:00:00.000Z`),
        count: 5500,
        externalId: `google-health:steps:${day}`,
      }),
    ]

    // --- 1. A plain Google Health profile still syncs everything.
    healthCalls = []
    expect(Object.fromEntries(await googleOAuth(full.id))).toEqual({ google_health: "connected", sync: "ok" })
    expect(nonStepCalls()).toEqual(
      expect.arrayContaining([
        expect.stringContaining("/dataTypes/sleep/"),
        expect.stringContaining("/dataTypes/exercise/"),
        expect.stringContaining("/dataTypes/daily-resting-heart-rate/"),
      ]),
    )
    expect(await status(full.id)).toMatchObject({ connected: true, stepsOnly: false })
    expect(await stepsRows(full.id)).toEqual(expectedSteps)

    // Earlier full-mode imports that must survive the switch to steps-only.
    const stored = new Date(`${day}T12:00:00.000Z`)
    await prisma.sleepEntry.create({
      data: {
        userId: full.id,
        date: stored,
        bedtime: new Date(`${addDaysToYmd(day, -1)}T23:00:00Z`),
        wakeTime: new Date(`${day}T07:00:00Z`),
        quality: 4,
        source: "google-health",
        externalId: "google-health:sleep:old",
      },
    })
    await prisma.cardioEntry.create({
      data: {
        userId: full.id,
        date: stored,
        startTime: new Date(`${day}T12:00:00Z`),
        endTime: new Date(`${day}T12:30:00Z`),
        activityType: "running",
        minutes: 30,
        source: "google-health",
        externalId: "google-health:cardio:old",
      },
    })
    await prisma.vitalDailyEntry.create({
      data: { userId: full.id, date: stored, restingHeartRate: 55, source: "google-health", externalId: `google-health:vitals:${day}` },
    })
    const preserved = async () => ({
      sleep: await prisma.sleepEntry.count({ where: { userId: full.id, source: "google-health" } }),
      cardio: await prisma.cardioEntry.count({ where: { userId: full.id, source: "google-health" } }),
      vitals: await prisma.vitalDailyEntry.count({ where: { userId: full.id, source: "google-health" } }),
    })
    expect(await preserved()).toEqual({ sleep: 1, cardio: 1, vitals: 1 })

    // --- 2. Connecting Whoop on top of a full link is allowed and narrows it to steps.
    expect(Object.fromEntries(await whoopOAuth(full.id))).toEqual({ whoop: "connected", sync: "ok" })
    expect(await status(full.id)).toMatchObject({ connected: true, stepsOnly: true })
    for (let i = 0; i < 2; i++) {
      healthCalls = []
      const res = await ghSync(await req("/api/google-health/sync", full.id, { method: "POST", body: { days: 7 } }))
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({
        stepsOnly: true,
        stepsUpserted: 1,
        sleepUpserted: 0,
        weightUpserted: 0,
        vitalsUpserted: 0,
        cardioUpserted: 0,
      })
      expect(healthCalls.length).toBeGreaterThan(0)
      expect(nonStepCalls()).toEqual([])
    }
    // Same dedupe and 5am filing: still one row, overnight bucket on `day`.
    expect(await stepsRows(full.id)).toEqual(expectedSteps)
    // Previously synced non-step data stays (no stale-row cleanup in steps-only mode).
    expect(await preserved()).toEqual({ sleep: 1, cardio: 1, vitals: 1 })

    // The cron path (which asks for every metric) honours steps-only too.
    healthCalls = []
    const cron = await syncGoogleHealthForAllUsers({
      days: 3,
      metrics: { steps: true, sleep: true, weight: true, vitals: true, cardio: true },
    })
    expect(cron.results.find((r) => r.userId === full.id)?.sync?.stepsOnly).toBe(true)
    expect(cron.results.find((r) => r.userId === ghOnly.id)).toBeUndefined()

    // Leaderboard shows Whoop as the profile's wearable, not its steps-only Google link.
    const community = await getCommunity(
      new NextRequest(`http://localhost/api/community?month=${day.slice(0, 7)}`, {
        headers: { cookie: await cookie(ghOnly.id) },
      }),
    )
    const members = (await community.json()).members as Array<{ id: string; wearable: { provider: string } | null }>
    expect(members.find((m) => m.id === full.id)?.wearable).toMatchObject({ provider: "Whoop" })

    // A third source is still refused on a Whoop + Google Health profile.
    const garminRes = await garminPost(
      await req("/api/garmin", full.id, { method: "POST", body: { key: "fixture-key" } }),
    )
    expect(garminRes.status).toBe(409)
    expect((await garminRes.json()).error).toBe("Disconnect Google Health on this profile before connecting Garmin.")

    // --- 3. Whoop first, then Google Health: allowed, steps only from the very first sync.
    expect((await whoopOAuth(whoopFirst.id)).get("whoop")).toBe("connected")
    expect(await status(whoopFirst.id)).toMatchObject({ connected: false, stepsOnly: true })
    healthCalls = []
    expect(Object.fromEntries(await googleOAuth(whoopFirst.id))).toEqual({ google_health: "connected", sync: "ok" })
    expect(nonStepCalls()).toEqual([])
    expect(await stepsRows(whoopFirst.id)).toEqual(expectedSteps)
    expect(await prisma.sleepEntry.count({ where: { userId: whoopFirst.id, source: "google-health" } })).toBe(0)
    // No bodyweight goal or Google weigh-ins appear from a steps-only link.
    expect(
      await prisma.longGoalEntry.count({ where: { source: "google-health", goal: { userId: whoopFirst.id } } }),
    ).toBe(0)

    // --- 4. Strava and Garmin profiles get no steps-only exception.
    const garminRefused = await googleOAuth(garmin.id)
    expect(garminRefused.get("google_health")).toBe("error")
    expect(garminRefused.get("message")).toBe("Disconnect Garmin on this profile before connecting Google Health.")
    const stravaRefused = await googleOAuth(strava.id)
    expect(stravaRefused.get("message")).toBe("Disconnect Strava on this profile before connecting Google Health.")
    expect(await prisma.googleHealthConnection.count({ where: { userId: { in: [garmin.id, strava.id] } } })).toBe(0)
    expect(await status(strava.id)).toMatchObject({ stepsOnly: false })
    const whoopOnStrava = await whoopOAuth(strava.id)
    expect(whoopOnStrava.get("message")).toBe("Disconnect Strava on this profile before connecting Whoop.")

    // A plain Google Health profile keeps blocking Garmin as before.
    expect(Object.fromEntries(await googleOAuth(ghOnly.id))).toEqual({ google_health: "connected", sync: "ok" })
    expect(await status(ghOnly.id)).toMatchObject({ stepsOnly: false })
    const ghOnlyGarmin = await garminPost(
      await req("/api/garmin", ghOnly.id, { method: "POST", body: { key: "fixture-key" } }),
    )
    expect(ghOnlyGarmin.status).toBe(409)

    // --- 5. Disconnecting Whoop leaves Google Health as the profile's only source again.
    expect((await whoopDisconnect(await req("/api/whoop/disconnect", full.id, { method: "DELETE" }))).status).toBe(200)
    expect(await status(full.id)).toMatchObject({ connected: true, stepsOnly: false })
  },
  60_000,
)
