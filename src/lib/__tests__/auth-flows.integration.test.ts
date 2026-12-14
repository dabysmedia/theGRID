import { afterAll, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { spawnSync } from "node:child_process"
import path from "node:path"

// Opt in with a freshly initialized scratch database, as for communities.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && AUTH_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.AUTH_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  vi.unstubAllEnvs()
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

type Handler = (req: NextRequest) => Promise<Response> | Response

it.skipIf(!enabled)(
  "claims, sign-in, codes, resets, switches and deletion work end to end and never leak who has an account",
  { timeout: 120_000 },
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { hashPin } = await import("@/lib/pin-hash")
    const users = await import("@/app/api/users/route")
    const unlock = await import("@/app/api/users/unlock/route")
    const login = await import("@/app/api/auth/login/route")
    const me = await import("@/app/api/auth/me/route")
    const claim = await import("@/app/api/auth/claim/route")
    const claimCode = await import("@/app/api/auth/claim-code/route")
    const verify = await import("@/app/api/auth/verify/route")
    const signup = await import("@/app/api/auth/signup/route")
    const forgot = await import("@/app/api/auth/password/forgot/route")
    const reset = await import("@/app/api/auth/password/reset/route")
    const change = await import("@/app/api/auth/password/change/route")
    const logoutAll = await import("@/app/api/auth/logout-all/route")
    const del = await import("@/app/api/auth/delete/route")
    const { createCommunity } = await import("@/lib/communities/manage")

    // Mail in tests goes to the console (no RESEND_API_KEY); read codes off it.
    const mails: string[] = []
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
      mails.push(args.join(" "))
    })
    const lastCodeFor = (email: string) => {
      const mail = [...mails].reverse().find((m) => m.includes(`to=${email}`))
      return mail?.match(/\b(\d{6})\b/)?.[1] ?? null
    }
    const lastMailFor = (email: string) => [...mails].reverse().find((m) => m.includes(`to=${email}`)) ?? ""

    let ipCounter = 0
    const call = async (
      handler: Handler,
      opts: { body?: unknown; cookie?: string; ip?: string; method?: string; client?: string } = {},
    ) => {
      const headers = new Headers({ "content-type": "application/json" })
      if (opts.cookie) headers.set("cookie", opts.cookie)
      headers.set("x-forwarded-for", opts.ip ?? `10.0.0.${++ipCounter % 250}`)
      if (opts.client) headers.set("x-grid-client", opts.client)
      const req = new NextRequest("http://localhost/api/x", {
        method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      })
      const res = await handler(req)
      const setCookie = res.headers.get("set-cookie") ?? ""
      const token = setCookie.match(/thegrid_session=([^;]*)/)?.[1]
      const json = await res.json().catch(() => null)
      return { status: res.status, json, cookie: token ? `thegrid_session=${token}` : null }
    }

    const stamp = Date.now().toString(36)
    const mk = async (name: string, pin: string) =>
      prisma.user.create({ data: { name: `${name} ${stamp}`, pinHash: pin ? hashPin(pin) : "" } })
    const ana = await mk("Ana", "4826")
    const ben = await mk("Ben", "1234")
    const cy = await mk("Cy", "")
    const dee = await mk("Dee", "9157")
    const eve = await mk("Eve", "7340")
    const anaEmail = `ana-${stamp}@example.com`
    const strong = "lift heavy sleep well"

    const unlockAs = async (userId: string, pin: string) => (await call(unlock.POST, { body: { userId, pin } })).cookie!

    // --- Switches off: today's behaviour exactly -------------------------------------------
    vi.stubEnv("ACCOUNT_LOGIN", "")
    vi.stubEnv("PUBLIC_SIGNUP", "")
    vi.stubEnv("LEGACY_PIN_LOGIN", "")
    expect((await call(login.POST, { body: { email: anaEmail, password: strong } })).json.code).toBe("accounts-off")
    const anaPin = await unlockAs(ana.id, "4826")
    expect((await call(claim.POST, { cookie: anaPin, body: { pin: "4826", email: anaEmail, password: strong } })).status).toBe(404)
    expect((await call(me.GET, { cookie: anaPin })).json).toMatchObject({ canClaim: false, account: null })

    // --- Accounts on ----------------------------------------------------------------------------
    vi.stubEnv("ACCOUNT_LOGIN", "1")
    expect((await call(me.GET, { cookie: anaPin })).json).toMatchObject({
      canClaim: true,
      session: { method: "pin", client: "web" },
    })
    const anaPhone = await unlockAs(ana.id, "4826") // a second device in with the PIN
    expect((await call(claim.POST, { cookie: anaPin, body: { pin: "0000", email: anaEmail, password: strong } })).json.code).toBe("wrong-pin")
    expect((await call(claim.POST, { cookie: anaPin, body: { pin: "4826", email: anaEmail, password: "password1" } })).json.code).toBe("password-common")
    expect((await call(claim.POST, { cookie: anaPin, body: { pin: "4826", email: anaEmail, password: strong } })).json).toMatchObject({ next: "code" })
    const anaCode = lastCodeFor(anaEmail)!
    expect(anaCode).toMatch(/^\d{6}$/)
    const wrong = anaCode === "000000" ? "111111" : "000000"
    expect((await call(verify.POST, { body: { email: anaEmail, code: wrong } })).json.code).toBe("wrong-code")
    const claimed = await call(verify.POST, { body: { email: anaEmail.toUpperCase(), code: anaCode }, client: "ios" })
    expect(claimed.status).toBe(200)
    expect(claimed.json).toMatchObject({ success: true, created: false, user: { id: ana.id } })
    const anaAcct = claimed.cookie!
    // The same code can't be used twice.
    expect((await call(verify.POST, { body: { email: anaEmail, code: anaCode } })).status).toBe(400)
    // Every PIN device is out; the claiming device is in with an app session.
    expect((await call(me.GET, { cookie: anaPin })).status).toBe(401)
    expect((await call(me.GET, { cookie: anaPhone })).status).toBe(401)
    expect((await call(me.GET, { cookie: anaAcct })).json).toMatchObject({
      canClaim: false,
      account: { email: anaEmail, emailVerified: true, hasPassword: true, hasApple: false },
      session: { method: "password", client: "ios" },
    })
    const account = await prisma.account.findUniqueOrThrow({ where: { userId: ana.id } })
    expect(account).toMatchObject({ origin: "claim-pin", email: anaEmail })
    expect(account.claimedAt).toBeInstanceOf(Date)
    // The picker now refuses Ana's PIN and marks her as claimed.
    expect((await call(unlock.POST, { body: { userId: ana.id, pin: "4826" } })).json.code).toBe("claimed")
    const picker = (await call(users.GET)).json as { id: string; claimed: boolean }[]
    expect(picker.find((p) => p.id === ana.id)?.claimed).toBe(true)
    expect(picker.find((p) => p.id === dee.id)?.claimed).toBe(false)
    // A second claim of the same profile is refused.
    expect((await call(claim.POST, { cookie: anaAcct, body: { pin: "4826", email: `x-${anaEmail}`, password: strong } })).json.code).toBe("already-claimed")

    // --- Login -----------------------------------------------------------------------------------
    expect((await call(login.POST, { body: { email: anaEmail, password: "wrong password!" } })).json.code).toBe("wrong-credentials")
    expect((await call(login.POST, { body: { email: `nobody-${stamp}@example.com`, password: strong } })).json.code).toBe("wrong-credentials")
    const relogin = await call(login.POST, { body: { email: ` ${anaEmail} `, password: strong } })
    expect(relogin.json).toMatchObject({ success: true, user: { id: ana.id } })

    // --- Weak and blank PINs need a claim code; the admin script issues one ---------------------------
    const benPin = await unlockAs(ben.id, "1234")
    expect((await call(claim.POST, { cookie: benPin, body: { pin: "1234", email: `ben-${stamp}@example.com`, password: strong } })).json.code).toBe("needs-claim-code")
    const cyPin = await unlockAs(cy.id, "")
    expect((await call(claim.POST, { cookie: cyPin, body: { pin: "", email: `cy-${stamp}@example.com`, password: strong } })).json.code).toBe("needs-claim-code")

    const admin = (...args: string[]) =>
      spawnSync(process.execPath, [path.resolve("scripts/ops/auth-admin.mjs"), ...args], {
        env: { ...process.env, DATABASE_PATH: process.env.DATABASE_PATH },
        encoding: "utf8",
      })
    const issued = admin("claim-code", ben.id)
    expect(issued.status, issued.stderr).toBe(0)
    const benCode = issued.stdout.match(/: ([0-9A-Z]{5}-[0-9A-Z]{5})/)![1]
    const reissued = admin("claim-code", ben.id) // the first one stops working
    const benCode2 = reissued.stdout.match(/: ([0-9A-Z]{5}-[0-9A-Z]{5})/)![1]
    const benEmail = `ben-${stamp}@example.com`
    expect((await call(claimCode.POST, { body: { claimCode: benCode, email: benEmail, password: strong } })).json.code).toBe("invalid-claim-code")
    const typed = benCode2.toLowerCase().replace("-", " ")
    expect((await call(claimCode.POST, { body: { claimCode: typed, email: benEmail, password: strong } })).json).toMatchObject({
      next: "code",
      profileName: ben.name,
    })
    const benDone = await call(verify.POST, { body: { email: benEmail, code: lastCodeFor(benEmail) } })
    expect(benDone.json).toMatchObject({ success: true, user: { id: ben.id } })
    expect(await prisma.account.findUniqueOrThrow({ where: { userId: ben.id } })).toMatchObject({ origin: "claim-code" })
    expect((await call(claimCode.POST, { body: { claimCode: benCode2, email: `b2-${stamp}@example.com`, password: strong } })).json.code).toBe("invalid-claim-code")
    expect(admin("list").stdout).toContain(`claimed by ${benEmail} (claim-code`)

    // --- A taken email answers like a fresh one, and the inbox gets a notice, not a code ----------
    const cyCode = admin("claim-code", cy.name).stdout.match(/: ([0-9A-Z]{5}-[0-9A-Z]{5})/)![1]
    const taken = await call(claimCode.POST, { body: { claimCode: cyCode, email: anaEmail, password: strong } })
    expect(taken.json).toMatchObject({ next: "code", profileName: cy.name })
    expect(lastMailFor(anaEmail)).toContain("already has one")
    expect(lastMailFor(anaEmail)).not.toMatch(/\b\d{6}\b/) // a notice, no code
    expect((await call(verify.POST, { body: { email: anaEmail, code: anaCode } })).json.code).toBe("code-expired")
    expect(await prisma.account.count({ where: { userId: cy.id } })).toBe(0)

    // --- Undo a wrong claim -------------------------------------------------------------------------
    expect(admin("unclaim", ben.id).status).toBe(1) // needs --yes
    expect(admin("unclaim", ben.id, "--yes").status).toBe(0)
    expect(await prisma.account.count({ where: { userId: ben.id } })).toBe(0)
    expect((await call(me.GET, { cookie: benDone.cookie! })).status).toBe(401)
    expect((await call(unlock.POST, { body: { userId: ben.id, pin: "1234" } })).json).toMatchObject({ success: true })

    // --- Forgot / reset / change password ------------------------------------------------------------
    const unknown = await call(forgot.POST, { body: { email: `nobody-${stamp}@example.com` } })
    const known = await call(forgot.POST, { body: { email: anaEmail } })
    expect(unknown.json).toEqual(known.json)
    const resetCode = lastCodeFor(anaEmail)!
    expect((await call(reset.POST, { body: { email: anaEmail, code: resetCode, password: "short" } })).json.code).toBe("password-too-short")
    const newPassword = "rest days count too"
    const afterReset = await call(reset.POST, { body: { email: anaEmail, code: resetCode, password: newPassword } })
    expect(afterReset.json).toMatchObject({ success: true, user: { id: ana.id } })
    expect((await call(me.GET, { cookie: anaAcct })).status).toBe(401) // every other device is out
    expect((await call(login.POST, { body: { email: anaEmail, password: strong } })).status).toBe(401)
    const anaWeb = (await call(login.POST, { body: { email: anaEmail, password: newPassword } })).cookie!
    expect((await call(change.POST, { cookie: anaWeb, body: { currentPassword: "nope nope nope", password: strong } })).json.code).toBe("wrong-password")
    expect((await call(change.POST, { cookie: anaWeb, body: { currentPassword: newPassword, password: strong } })).json).toMatchObject({ success: true })
    expect((await call(me.GET, { cookie: afterReset.cookie! })).status).toBe(401)
    expect((await call(me.GET, { cookie: anaWeb })).status).toBe(200)
    expect(lastMailFor(anaEmail)).toContain("password")

    // --- Sign out everywhere --------------------------------------------------------------------
    const second = (await call(login.POST, { body: { email: anaEmail, password: strong } })).cookie!
    expect((await call(logoutAll.POST, { cookie: anaWeb })).json).toMatchObject({ success: true, signedOut: 2 })
    expect((await call(me.GET, { cookie: second })).status).toBe(401)

    // --- Login limits: 10 failures per email, then 429 even with the right password -------------
    for (let i = 0; i < 10; i++) await call(login.POST, { body: { email: anaEmail, password: `guess ${i} guess` } })
    const locked = await call(login.POST, { body: { email: anaEmail, password: strong } })
    expect(locked.status).toBe(429)
    expect(locked.json.code).toBe("rate-limited")
    await prisma.rateLimit.deleteMany({ where: { key: `login:email:${anaEmail}` } })

    // --- Sign-up opens only with PUBLIC_SIGNUP; signed-up profiles stay out of the picker ----------
    const newEmail = `new-${stamp}@example.com`
    expect((await call(signup.POST, { body: { name: "New Person", email: newEmail, password: strong } })).json.code).toBe("signup-off")
    vi.stubEnv("PUBLIC_SIGNUP", "1")
    expect((await call(signup.POST, { body: { name: "", email: newEmail, password: strong } })).json.code).toBe("invalid-name")
    expect((await call(signup.POST, { body: { name: "New Person", email: newEmail, password: strong } })).json).toMatchObject({ next: "code" })
    const created = await call(verify.POST, { body: { email: newEmail, code: lastCodeFor(newEmail) } })
    expect(created.json).toMatchObject({ success: true, created: true, user: { name: "New Person" } })
    const newId = created.json.user.id as string
    expect(await prisma.account.findUniqueOrThrow({ where: { userId: newId } })).toMatchObject({ origin: "signup", email: newEmail })
    expect(((await call(users.GET)).json as { id: string }[]).some((p) => p.id === newId)).toBe(false)
    vi.stubEnv("PUBLIC_SIGNUP", "")

    // --- Switch-over and rollback ---------------------------------------------------------------------
    const deePin = await unlockAs(dee.id, "9157")
    vi.stubEnv("LEGACY_PIN_LOGIN", "0")
    expect((await call(users.GET)).status).toBe(410)
    expect((await call(unlock.POST, { body: { userId: dee.id, pin: "9157" } })).json.code).toBe("legacy-off")
    expect((await call(users.POST, { body: { name: "Late", pin: "4826" } })).json.code).toBe("legacy-off")
    expect((await call(me.GET, { cookie: deePin })).status).toBe(401) // PIN sessions end
    expect((await call(login.POST, { body: { email: anaEmail, password: strong } })).status).toBe(200)
    vi.stubEnv("LEGACY_PIN_LOGIN", "")
    expect((await call(me.GET, { cookie: deePin })).status).toBe(200) // rollback brings them back
    // Accounts off (a rollback of the rollout itself): claimed profiles get their PIN back.
    vi.stubEnv("ACCOUNT_LOGIN", "")
    expect((await call(unlock.POST, { body: { userId: ana.id, pin: "4826" } })).json).toMatchObject({ success: true })
    vi.stubEnv("ACCOUNT_LOGIN", "1")

    // --- Deletion: every row, organizer hand-off, nothing orphaned ----------------------------------
    const eveIn = await unlockAs(eve.id, "7340")
    const community = await createCommunity(dee.id, `Dee's ${stamp}`)
    await prisma.communityMember.create({ data: { communityId: community.id, userId: eve.id, role: "member" } })
    await prisma.calorieEntry.create({ data: { userId: dee.id, description: "Oats", mealType: "breakfast", calories: 300, date: new Date() } })
    await prisma.journalEntry.create({ data: { userId: dee.id, content: "private", date: new Date() } })
    const habit = await prisma.habit.create({ data: { userId: dee.id, name: "Stretch" } })
    await prisma.habitCompletion.create({ data: { habitId: habit.id, date: new Date() } })
    expect((await call(del.POST, { cookie: deePin, body: { pin: "0000" } })).json.code).toBe("wrong-pin")
    const deleted = await call(del.POST, { cookie: deePin, body: { pin: "9157" } })
    expect(deleted.json).toMatchObject({ success: true, deleted: true })
    expect(await prisma.user.count({ where: { id: dee.id } })).toBe(0)
    const leftovers = await prisma.$queryRawUnsafe<{ name: string }[]>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    for (const { name } of leftovers) {
      const cols = await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA table_info("${name}")`)
      if (!cols.some((c) => c.name === "userId")) continue
      const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*) AS n FROM "${name}" WHERE "userId" = ?`, dee.id)
      expect(Number(n), name).toBe(0)
    }
    expect(await prisma.habitCompletion.count({ where: { habitId: habit.id } })).toBe(0)
    expect(await prisma.$queryRawUnsafe<unknown[]>("PRAGMA foreign_key_check")).toEqual([])
    expect(await prisma.communityMember.findFirstOrThrow({ where: { communityId: community.id } })).toMatchObject({
      userId: eve.id,
      role: "organizer",
    })
    expect((await call(me.GET, { cookie: eveIn })).status).toBe(200)

    logSpy.mockRestore()
  },
)
