import { describe, expect, it, vi } from "vitest"
import { authFlags, readFlag } from "@/lib/auth/flags"
import { applyHit, isBlocked, RATE_RULES } from "@/lib/auth/rate-rules"
import {
  burnHashTime,
  checkPasswordRules,
  hashPassword,
  verifyPassword,
} from "@/lib/auth/password"
import { sendMail } from "@/lib/mail/send"
import { GET as getAuthConfig } from "@/app/api/auth/config/route"

describe("auth flags", () => {
  it("defaults to today's behaviour: picker on, accounts and sign-up off", () => {
    expect(authFlags({})).toEqual({ legacyPinLogin: true, accountLogin: false, publicSignup: false, appleLogin: false })
  })

  it("reads common spellings and keeps the default for anything else", () => {
    expect(readFlag("1", false)).toBe(true)
    expect(readFlag(" ON ", false)).toBe(true)
    expect(readFlag("false", true)).toBe(false)
    expect(readFlag("0", true)).toBe(false)
    expect(readFlag("", true)).toBe(true)
    expect(readFlag("maybe", false)).toBe(false)
    expect(readFlag("maybe", true)).toBe(true)
  })

  it("never turns both logins off", () => {
    expect(authFlags({ LEGACY_PIN_LOGIN: "0" })).toEqual({
      legacyPinLogin: true,
      accountLogin: false,
      publicSignup: false,
      appleLogin: false,
    })
    expect(authFlags({ LEGACY_PIN_LOGIN: "0", ACCOUNT_LOGIN: "1" })).toEqual({
      legacyPinLogin: false,
      accountLogin: true,
      publicSignup: false,
      appleLogin: false,
    })
  })

  it("never opens sign-up while account login is off", () => {
    expect(authFlags({ PUBLIC_SIGNUP: "1" }).publicSignup).toBe(false)
    expect(authFlags({ PUBLIC_SIGNUP: "1", ACCOUNT_LOGIN: "1" }).publicSignup).toBe(true)
  })

  it("never opens Apple while account login is off", () => {
    expect(authFlags({}).appleLogin).toBe(false)
    expect(authFlags({ APPLE_LOGIN: "1" }).appleLogin).toBe(false)
    expect(authFlags({ APPLE_LOGIN: "1", ACCOUNT_LOGIN: "1" }).appleLogin).toBe(true)
    expect(authFlags({ ACCOUNT_LOGIN: "1" }).appleLogin).toBe(false)
  })

  it("serves the flags uncached from /api/auth/config", async () => {
    vi.stubEnv("ACCOUNT_LOGIN", "")
    vi.stubEnv("PUBLIC_SIGNUP", "")
    vi.stubEnv("LEGACY_PIN_LOGIN", "")
    const res = getAuthConfig()
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ legacyPinLogin: true, accountLogin: false, publicSignup: false, appleLogin: false })
    vi.unstubAllEnvs()
  })
})

describe("passwords", () => {
  it("hashes with the parameters inside and verifies", async () => {
    const hash = await hashPassword("correct horse battery")
    expect(hash).toMatch(/^scrypt2\$16\$8\$1\$[\w-]+\$[\w-]+$/)
    expect(await verifyPassword("correct horse battery", hash)).toEqual({ ok: true, needsRehash: false })
    expect((await verifyPassword("correct horse batterY", hash)).ok).toBe(false)
  })

  it("salts every hash", async () => {
    expect(await hashPassword("same password")).not.toBe(await hashPassword("same password"))
  })

  it("treats composed and decomposed accents as the same password", async () => {
    const hash = await hashPassword("café au lait")
    expect((await verifyPassword("café au lait", hash)).ok).toBe(true)
  })

  it("refuses PIN hashes, empty and malformed values, and hostile parameters", async () => {
    for (const stored of [
      null,
      "",
      "scrypt$abcd$ef01",
      "scrypt2$16$8$1$short",
      "scrypt2$30$8$1$c2FsdHNhbHRzYWx0$" + "A".repeat(43),
    ]) {
      expect((await verifyPassword("whatever123", stored)).ok).toBe(false)
    }
  })

  it("asks for a rehash when a stored hash is weaker than today's", async () => {
    const { scryptSync, randomBytes } = await import("node:crypto")
    const salt = randomBytes(16)
    const key = scryptSync("old password", salt, 32, { N: 2 ** 14, r: 8, p: 1 })
    const weak = ["scrypt2", 14, 8, 1, salt.toString("base64url"), key.toString("base64url")].join("$")
    expect(await verifyPassword("old password", weak)).toEqual({ ok: true, needsRehash: true })
  })

  it("spends hashing time for unknown accounts", async () => {
    await expect(burnHashTime("anything")).resolves.toBeUndefined()
  })

  it("applies the sign-up rules", () => {
    expect(checkPasswordRules("short")).toBe("too-short")
    expect(checkPasswordRules("x".repeat(129))).toBe("too-long")
    expect(checkPasswordRules("Password123")).toBe("common")
    expect(checkPasswordRules("carlos.r@example.com", { email: "Carlos.R@example.com" })).toBe(
      "matches-identity",
    )
    expect(checkPasswordRules("carlos.r", { email: "carlos.r@example.com" })).toBe("matches-identity")
    expect(checkPasswordRules("Carlos Rodriguez", { name: "carlos rodriguez" })).toBe(
      "matches-identity",
    )
    expect(checkPasswordRules("lift heavy sleep well")).toBeNull()
    expect(checkPasswordRules("ünïcödé!")).toBeNull()
  })
})

describe("rate limits", () => {
  const rule = { limit: 3, windowMs: 60_000 }
  const t0 = new Date("2026-12-14T12:00:00Z")
  const at = (ms: number) => new Date(t0.getTime() + ms)

  it("allows up to the limit, then refuses until the window ends", () => {
    let row = null as ReturnType<typeof applyHit>["state"] | null
    const verdicts = []
    for (let i = 0; i < 5; i++) {
      const { state, verdict } = applyHit(row, at(i * 1000), rule)
      row = state
      verdicts.push(verdict)
    }
    expect(verdicts.map((v) => v.allowed)).toEqual([true, true, true, false, false])
    expect(verdicts.map((v) => v.remaining)).toEqual([2, 1, 0, 0, 0])
    expect(verdicts[3].retryAfterMs).toBe(57_000)
    expect(row!.count).toBe(3)
    expect(applyHit(row, at(60_000), rule).verdict).toEqual({ allowed: true, remaining: 2, retryAfterMs: 0 })
  })

  it("peeks without counting", () => {
    expect(isBlocked(null, t0, rule)).toEqual({ allowed: true, remaining: 3, retryAfterMs: 0 })
    expect(isBlocked({ count: 2, windowStartsAt: t0 }, at(1000), rule).remaining).toBe(1)
    expect(isBlocked({ count: 3, windowStartsAt: t0 }, at(1000), rule)).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterMs: 59_000,
    })
  })

  it("treats a window that starts in the future as expired", () => {
    expect(applyHit({ count: 99, windowStartsAt: at(10_000) }, t0, rule).verdict.allowed).toBe(true)
  })

  it("matches the approved limits", () => {
    expect(RATE_RULES.loginEmail).toEqual({ limit: 10, windowMs: 15 * 60_000 })
    expect(RATE_RULES.loginIp).toEqual({ limit: 30, windowMs: 15 * 60_000 })
    expect(RATE_RULES.signupIp).toEqual({ limit: 5, windowMs: 60 * 60_000 })
    expect(RATE_RULES.codeEmail).toEqual({ limit: 3, windowMs: 60 * 60_000 })
    expect(RATE_RULES.codeIp).toEqual({ limit: 10, windowMs: 60 * 60_000 })
  })
})

describe("mail", () => {
  const message = { to: "a@example.com", subject: "Your code", text: "Code: 123456" }

  it("prints the message in development when Resend isn't configured", async () => {
    const lines: string[] = []
    const result = await sendMail(message, { env: { NODE_ENV: "development" }, log: (l) => lines.push(l) })
    expect(result).toEqual({ sent: false, reason: "not-configured" })
    expect(lines.join("\n")).toContain("Code: 123456")
  })

  it("never logs the content in production when Resend isn't configured", async () => {
    const lines: string[] = []
    const fetch = vi.fn()
    const result = await sendMail(message, {
      env: { NODE_ENV: "production", RESEND_API_KEY: "re_x" },
      log: (l) => lines.push(l),
      fetch,
    })
    expect(result).toEqual({ sent: false, reason: "not-configured" })
    expect(fetch).not.toHaveBeenCalled()
    expect(lines.join("\n")).not.toContain("123456")
  })

  it("posts to Resend with the key and sender from the environment", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }))
    const result = await sendMail(message, {
      env: { RESEND_API_KEY: " re_key ", MAIL_FROM: "theGRID <login@itslos.com>" },
      fetch: fetch as unknown as typeof globalThis.fetch,
      log: () => {},
    })
    expect(result).toEqual({ sent: true, id: "msg_1" })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.resend.com/emails")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_key")
    expect(JSON.parse(init.body as string)).toEqual({
      from: "theGRID <login@itslos.com>",
      to: ["a@example.com"],
      subject: "Your code",
      text: "Code: 123456",
    })
  })

  it("reports refusals and network failures without throwing or logging the content", async () => {
    const env = { RESEND_API_KEY: "re_key", MAIL_FROM: "login@itslos.com" }
    const lines: string[] = []
    const refused = await sendMail(message, {
      env,
      fetch: (async () => new Response("domain not verified", { status: 403 })) as typeof fetch,
      log: (l) => lines.push(l),
    })
    expect(refused).toEqual({ sent: false, reason: "rejected", detail: "403" })
    const down = await sendMail(message, {
      env,
      fetch: (async () => {
        throw new Error("ECONNRESET")
      }) as typeof fetch,
      log: (l) => lines.push(l),
    })
    expect(down).toEqual({ sent: false, reason: "unreachable" })
    expect(lines.join("\n")).not.toContain("123456")
  })
})
