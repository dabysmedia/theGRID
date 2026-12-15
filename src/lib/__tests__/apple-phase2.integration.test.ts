import { afterAll, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { createHash, generateKeyPairSync, sign } from "node:crypto"

// Opt in with a freshly initialized scratch database, as for auth-flows.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && AUTH_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.AUTH_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

type Handler = (req: NextRequest) => Promise<Response> | Response

let ipCounter = 0
async function call(handler: Handler, opts: { body?: unknown; cookie?: string; method?: string } = {}) {
  const headers = new Headers({ "content-type": "application/json", "x-grid-client": "ios" })
  if (opts.cookie) headers.set("cookie", opts.cookie)
  headers.set("x-forwarded-for", `10.9.0.${++ipCounter % 250}`)
  const req = new NextRequest("http://localhost/api/x", {
    method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  const res = await handler(req)
  const token = (res.headers.get("set-cookie") ?? "").match(/thegrid_session=([^;]*)/)?.[1]
  const json = await res.json().catch(() => null)
  return { status: res.status, json, cookie: token ? `thegrid_session=${token}` : null }
}

// --- A stand-in for Apple: its signing key, its token and revoke endpoints -------------------
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 })
const appleJwk = { ...rsa.publicKey.export({ format: "jwk" }), kid: "test-kid", alg: "RS256", use: "sig" }
const siwaKey = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "pem", type: "pkcs8" }) as string
const revoked: string[] = []
let issued = 0

function appleToken(claims: Record<string, unknown>, opts: { kid?: string; aud?: string } = {}) {
  const now = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: opts.kid ?? "test-kid" })).toString("base64url")
  const body = Buffer.from(
    JSON.stringify({ iss: "https://appleid.apple.com", aud: opts.aud ?? "com.itslos.thegrid", iat: now, exp: now + 600, ...claims }),
  ).toString("base64url")
  const sig = sign("RSA-SHA256", Buffer.from(`${header}.${body}`), rsa.privateKey).toString("base64url")
  return `${header}.${body}.${sig}`
}

it.skipIf(!enabled)(
  "Apple sign-in links, signs in, never merges, unlinks safely and revokes on deletion",
  { timeout: 120_000 },
  async () => {
    vi.stubEnv("ACCOUNT_LOGIN", "1")
    vi.stubEnv("APPLE_LOGIN", "")
    vi.stubEnv("APPLE_TEAM_ID", "TEAM123456")
    vi.stubEnv("APPLE_SIWA_KEY_ID", "KEY1234567")
    vi.stubEnv("APPLE_SIWA_PRIVATE_KEY", siwaKey.replace(/\n/g, "\\n"))
    const realFetch = globalThis.fetch
    vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
      const u = String(url)
      if (u === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [appleJwk] })
      if (u === "https://appleid.apple.com/auth/token") {
        const form = new URLSearchParams(String(init?.body))
        expect(form.get("client_secret")?.split(".")).toHaveLength(3)
        if (form.get("code") === "bad-code") return new Response("{}", { status: 400 })
        return Response.json({ refresh_token: `rt-${++issued}` })
      }
      if (u === "https://appleid.apple.com/auth/revoke") {
        revoked.push(new URLSearchParams(String(init?.body)).get("token") ?? "")
        return new Response("", { status: 200 })
      }
      return realFetch(url, init)
    })

    const { prisma } = await import("@/lib/prisma")
    const { hashPin } = await import("@/lib/pin-hash")
    const { hashPassword } = await import("@/lib/auth/password")
    const passwordLogin = await import("@/app/api/auth/login/route")
    const nonceRoute = await import("@/app/api/auth/apple/nonce/route")
    const login = await import("@/app/api/auth/apple/login/route")
    const link = await import("@/app/api/auth/apple/link/route")
    const notifications = await import("@/app/api/auth/apple/notifications/route")
    const del = await import("@/app/api/auth/delete/route")
    const me = await import("@/app/api/auth/me/route")

    const stamp = Date.now().toString(36)
    const mkAccount = async (name: string, withPassword: boolean) => {
      const user = await prisma.user.create({ data: { name: `${name} ${stamp}`, pinHash: hashPin("4826") } })
      await prisma.account.create({
        data: {
          userId: user.id,
          email: `${name.toLowerCase()}-${stamp}@example.com`,
          emailVerifiedAt: new Date(),
          passwordHash: withPassword ? await hashPassword("lift heavy sleep well") : null,
          origin: "claim-pin",
          claimedAt: new Date(),
        },
      })
      return user
    }
    const ana = await mkAccount("Ana", true)
    const ben = await mkAccount("Ben", true)
    const signIn = async (name: string) =>
      (await call(passwordLogin.POST, { body: { email: `${name}-${stamp}@example.com`, password: "lift heavy sleep well" } })).cookie!
    const anaCookie = await signIn("ana")
    const benCookie = await signIn("ben")
    const nonce = async () => (await call(nonceRoute.GET)).json.nonce as string
    const subAna = `apple-ana-${stamp}`

    // Off by default: nothing answers, the app hides the button.
    expect((await call(nonceRoute.GET)).json.code).toBe("apple-off")
    vi.stubEnv("APPLE_LOGIN", "1")

    // Not linked yet: no account is created, nothing matched by email.
    let n = await nonce()
    let r = await call(login.POST, {
      body: { identityToken: appleToken({ sub: subAna, nonce: n, email: `ana-${stamp}@example.com` }), authorizationCode: "c", nonce: n },
    })
    expect(r.status).toBe(404)
    expect(r.json.code).toBe("apple-not-linked")
    expect(await prisma.account.count({ where: { appleSub: subAna } })).toBe(0)

    // A token whose nonce wasn't issued, a replayed nonce, a foreign audience and a forged key all fail.
    r = await call(login.POST, { body: { identityToken: appleToken({ sub: subAna, nonce: "made-up" }), nonce: "made-up" } })
    expect(r.json.code).toBe("apple-invalid")
    n = await nonce()
    r = await call(link.POST, {
      cookie: anaCookie,
      body: { identityToken: appleToken({ sub: subAna, nonce: n }, { aud: "com.someone.else" }), nonce: n },
    })
    expect(r.json.code).toBe("apple-invalid")

    // Link from Settings (private relay address is fine).
    n = await nonce()
    r = await call(link.POST, {
      cookie: anaCookie,
      body: {
        identityToken: appleToken({ sub: subAna, nonce: n, email: "x7k2@privaterelay.appleid.com", is_private_email: "true" }),
        authorizationCode: "good",
        nonce: n,
      },
    })
    expect(r.status).toBe(200)
    expect(r.json.account.hasApple).toBe(true)
    expect(r.json.account.email).toBe(`ana-${stamp}@example.com`)
    const anaAccount = await prisma.account.findUniqueOrThrow({ where: { userId: ana.id } })
    expect(anaAccount.appleSub).toBe(subAna)
    expect(anaAccount.appleRefreshTokenEnc).toBeTruthy()
    expect(anaAccount.appleRefreshTokenEnc).not.toContain("rt-")

    // The same nonce can't be used twice.
    r = await call(login.POST, { body: { identityToken: appleToken({ sub: subAna, nonce: n }), nonce: n } })
    expect(r.json.code).toBe("apple-invalid")

    // Sign in with Apple now lands on Ana.
    n = await nonce()
    r = await call(login.POST, { body: { identityToken: appleToken({ sub: subAna, nonce: n }), authorizationCode: "c2", nonce: n } })
    expect(r.status).toBe(200)
    expect(r.json.user.id).toBe(ana.id)
    expect((await call(me.GET, { cookie: r.cookie! })).json.session.method).toBe("apple")

    // A token carrying the nonce's SHA-256 (what some Apple sign-in libraries send) is ours too.
    n = await nonce()
    const hashed = createHash("sha256").update(n).digest("hex")
    r = await call(login.POST, { body: { identityToken: appleToken({ sub: subAna, nonce: hashed }), nonce: n } })
    expect(r.status).toBe(200)
    // But never the hash in place of the nonce itself.
    n = await nonce()
    r = await call(login.POST, { body: { identityToken: appleToken({ sub: subAna, nonce: n }), nonce: createHash("sha256").update(n).digest("hex") } })
    expect(r.json.code).toBe("apple-invalid")

    // Ben can't take Ana's Apple ID: no merge.
    n = await nonce()
    r = await call(link.POST, { cookie: benCookie, body: { identityToken: appleToken({ sub: subAna, nonce: n }), nonce: n } })
    expect(r.status).toBe(409)
    expect(r.json.code).toBe("apple-in-use")

    // Unlink revokes with Apple and keeps the email login.
    r = await call(link.DELETE, { cookie: anaCookie, method: "DELETE" })
    expect(r.status).toBe(200)
    expect(r.json.account.hasApple).toBe(false)
    expect(revoked).toEqual(["rt-1"])

    // An Apple-only account can't unlink (it would be locked out), and deletes with a fresh Apple sign-in.
    const cy = await prisma.user.create({ data: { name: `Cy ${stamp}`, pinHash: hashPin("4826") } })
    const subCy = `apple-cy-${stamp}`
    await prisma.account.create({ data: { userId: cy.id, email: null, origin: "signup", appleSub: subCy } })
    n = await nonce()
    r = await call(login.POST, { body: { identityToken: appleToken({ sub: subCy, nonce: n }), authorizationCode: "c3", nonce: n } })
    expect(r.status).toBe(200)
    const cySession = r.cookie!
    expect((await call(link.DELETE, { cookie: cySession, method: "DELETE" })).json.code).toBe("apple-only")
    expect((await call(del.POST, { cookie: cySession, body: {} })).json.code).toBe("reauth-apple")
    n = await nonce()
    r = await call(del.POST, { cookie: cySession, body: { identityToken: appleToken({ sub: "someone-else", nonce: n }), nonce: n } })
    expect(r.json.code).toBe("wrong-apple")
    n = await nonce()
    r = await call(del.POST, { cookie: cySession, body: { identityToken: appleToken({ sub: subCy, nonce: n }), nonce: n } })
    expect(r.status).toBe(200)
    expect(await prisma.user.findUnique({ where: { id: cy.id } })).toBeNull()
    expect(revoked).toContain("rt-2")

    // Apple tells us someone stopped using Apple with theGRID: the link goes, the account stays.
    n = await nonce()
    await call(link.POST, { cookie: benCookie, body: { identityToken: appleToken({ sub: `apple-ben-${stamp}`, nonce: n }), nonce: n } })
    expect((await prisma.account.findUniqueOrThrow({ where: { userId: ben.id } })).appleSub).toBe(`apple-ben-${stamp}`)
    const event = appleToken({ events: JSON.stringify({ type: "consent-revoked", sub: `apple-ben-${stamp}` }) })
    expect((await call(notifications.POST, { body: { payload: event } })).status).toBe(200)
    expect((await prisma.account.findUniqueOrThrow({ where: { userId: ben.id } })).appleSub).toBeNull()
    expect((await call(notifications.POST, { body: { payload: "forged.token.here" } })).status).toBe(401)
  },
)

it.skipIf(!enabled)(
  "Apple Health fills gaps, steps aside for direct connections, and never beats a manual entry",
  { timeout: 120_000 },
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { syncAppleHealth, appleHealthStatus } = await import("@/lib/apple-health/ingest")
    const { parseAppleHealthPayload } = await import("@/lib/apple-health/policy")
    const { parseYyyyMmDdToStoredDate } = await import("@/lib/dateStorage")
    const weightRoute = await import("@/app/api/weight/route")
    const unlock = await import("@/app/api/users/unlock/route")
    const { hashPin } = await import("@/lib/pin-hash")

    const user = await prisma.user.create({ data: { name: `Health ${Date.now().toString(36)}`, pinHash: hashPin("4826") } })
    const userId = user.id
    const cookie = (await call(unlock.POST, { body: { userId, pin: "4826" } })).cookie!
    const day = (d: string) => parseYyyyMmDdToStoredDate(d)

    // A night logged by hand on the 13th, a weigh-in typed on the 12th.
    await prisma.sleepEntry.create({
      data: {
        userId,
        date: day("2026-12-13"),
        bedtime: new Date("2026-12-12T23:30:00Z"),
        wakeTime: new Date("2026-12-13T06:30:00Z"),
        quality: 4,
      },
    })
    const goal = await prisma.longGoal.create({
      data: { userId, name: "Bodyweight", category: "bodyweight", target: 0, unit: "lbs", direction: "down" },
    })
    await prisma.longGoalEntry.create({ data: { goalId: goal.id, date: day("2026-12-12"), value: 180 } })

    const payload = (over: Record<string, unknown> = {}) =>
      parseAppleHealthPayload({
        windowStart: "2026-12-10",
        windowEnd: "2026-12-14",
        metrics: ["steps", "sleep", "workouts", "weight", "heart"],
        steps: [
          { day: "2026-12-13", count: 8000, hourly: Array(24).fill(0).map((_, i) => (i === 3 ? 8000 : 0)) },
          { day: "2026-12-14", count: 4000 },
        ],
        sleep: [
          { id: "2026-12-12T23:00:00.000Z", day: "2026-12-13", bedtime: "2026-12-12T23:00:00Z", wakeTime: "2026-12-13T07:00:00Z", asleepMinutes: 420, inBedMinutes: 480 },
          {
            id: "2026-12-13T23:00:00.000Z",
            day: "2026-12-14",
            bedtime: "2026-12-13T23:00:00Z",
            wakeTime: "2026-12-14T07:00:00Z",
            asleepMinutes: 450,
            inBedMinutes: 480,
            stages: [
              { type: "DEEP", startTime: "2026-12-13T23:30:00Z", endTime: "2026-12-14T01:00:00Z" },
              { type: "REM", startTime: "2026-12-14T01:00:00Z", endTime: "2026-12-14T02:30:00Z" },
            ],
          },
        ],
        workouts: [
          { id: "11111111-aaaa", day: "2026-12-13", start: "2026-12-13T15:00:00Z", end: "2026-12-13T15:40:00Z", activity: "running", minutes: 40, avgHeartRate: 152, distanceMeters: 7000 },
          { id: "22222222-bbbb", day: "2026-12-13", start: "2026-12-13T15:01:00Z", end: "2026-12-13T15:41:00Z", activity: "running", minutes: 40 },
          { id: "33333333-cccc", day: "2026-12-14", start: "2026-12-14T12:00:00Z", end: "2026-12-14T13:00:00Z", activity: "traditionalStrengthTraining", minutes: 60 },
          { id: "44444444-dddd", day: "2026-12-14", start: "2026-12-14T18:00:00Z", end: "2026-12-14T18:30:00Z", activity: "cycling", minutes: 30 },
        ],
        weight: [
          { day: "2026-12-12", kg: 80, time: "2026-12-12T13:00:00Z" },
          { day: "2026-12-14", kg: 81, time: "2026-12-14T12:00:00Z" },
          { day: "2026-12-14", kg: 80.5, time: "2026-12-14T13:00:00Z" },
        ],
        heartDays: [{ day: "2026-12-14", restingHeartRate: 52, hrvMs: 61, avg: 68, min: 48, max: 160 }],
        heartSamples: [
          { time: "2026-12-14T12:00:00Z", day: "2026-12-14", bpm: 70 },
          { time: "2026-12-14T12:05:00Z", day: "2026-12-14", bpm: 74 },
        ],
        ...over,
      })

    let status = await syncAppleHealth(userId, payload())
    expect(status.lastSyncError).toBeNull()
    expect(status.lastResult.sleep).toMatchObject({ written: 1, keptManual: 1 })
    expect(status.lastResult.weight).toMatchObject({ written: 1, keptManual: 1 })

    const apple = { userId, source: "apple-health" }
    expect(await prisma.stepEntry.count({ where: apple })).toBe(2)
    const steps13 = await prisma.stepEntry.findFirstOrThrow({ where: { ...apple, date: day("2026-12-13") } })
    expect(JSON.parse(steps13.hourlyJson!)[3]).toBe(8000)
    // Manual night wins; the other night is filed with its stages and a score.
    const nights = await prisma.sleepEntry.findMany({ where: apple })
    expect(nights).toHaveLength(1)
    expect(nights[0]).toMatchObject({ deepMinutes: 90, remMinutes: 90, minutesAsleep: 450 })
    expect(nights[0].score).not.toBeNull()
    // Same run twice → one session; lifting isn't cardio.
    const cardio = await prisma.cardioEntry.findMany({ where: apple, orderBy: { startTime: "asc" } })
    expect(cardio.map((c) => [c.activityType, c.avgHeartRate])).toEqual([["running", 152], ["cycling", null]])
    // Typed weigh-in wins on the 12th; the 14th gets the day's last reading, in pounds.
    const weights = await prisma.longGoalEntry.findMany({ where: { goalId: goal.id }, orderBy: { date: "asc" } })
    expect(weights.map((w) => [w.source, w.value])).toEqual([[null, 180], ["apple-health", 177.5]])
    expect(await prisma.vitalDailyEntry.count({ where: apple })).toBe(1)
    expect(await prisma.heartRateSample.count({ where: apple })).toBe(2)

    // The member deletes the run (tombstone) and edits the 14th's weigh-in: both stick.
    await prisma.cardioEntry.update({ where: { id: cardio[0].id }, data: { deletedAt: new Date() } })
    const w14 = weights[1]
    const edit = await call(weightRoute.POST, { cookie, body: { date: "2026-12-14", value: 176 } })
    expect(edit.status).toBe(200)
    expect((await prisma.longGoalEntry.findUniqueOrThrow({ where: { id: w14.id } })).source).toBeNull()
    // The cycling ride is deleted in Health, so the phone stops reporting it.
    status = await syncAppleHealth(
      userId,
      payload({ workouts: [{ id: "11111111-aaaa", day: "2026-12-13", start: "2026-12-13T15:00:00Z", end: "2026-12-13T15:40:00Z", activity: "running", minutes: 40 }] }),
    )
    const after = await prisma.cardioEntry.findMany({ where: apple })
    expect(after).toHaveLength(1)
    expect(after[0].deletedAt).not.toBeNull()
    expect((await prisma.longGoalEntry.findUniqueOrThrow({ where: { id: w14.id } })).value).toBe(176)
    expect(status.lastResult.weight?.keptManual).toBe(2)

    // A metric the phone couldn't read this time is left as it is.
    await syncAppleHealth(userId, payload({ metrics: ["steps"], heartDays: [], heartSamples: [] }))
    expect(await prisma.vitalDailyEntry.count({ where: apple })).toBe(1)

    // Connecting Whoop: sleep, workouts, weight and heart rate are Whoop's now; Apple Health keeps steps.
    await prisma.whoopConnection.create({
      data: { userId, accessToken: "a", refreshToken: "r", expiresAt: new Date(Date.now() + 3_600_000), whoopUserId: `w-${userId}` },
    })
    status = await syncAppleHealth(userId, payload())
    expect(status.ownership.steps).toEqual({ imported: true, owner: null })
    expect(status.ownership.sleep).toEqual({ imported: false, owner: "Whoop" })
    expect(await prisma.sleepEntry.count({ where: apple })).toBe(0)
    expect(await prisma.cardioEntry.count({ where: apple })).toBe(0)
    expect(await prisma.vitalDailyEntry.count({ where: apple })).toBe(0)
    expect(await prisma.heartRateSample.count({ where: apple })).toBe(0)
    expect(await prisma.stepEntry.count({ where: apple })).toBe(2)
    // The member's own weigh-ins (typed, and the edited one) are never removed.
    expect(await prisma.longGoalEntry.count({ where: { goalId: goal.id, source: null } })).toBe(2)

    expect((await appleHealthStatus(userId)).connected).toBe(true)
  },
)
