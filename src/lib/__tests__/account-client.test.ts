import { describe, expect, it } from "vitest"
import {
  authFailure,
  cleanEmailCode,
  DEFAULT_AUTH_CONFIG,
  loginModeFor,
  parseAuthConfig,
} from "@/lib/account-client"

describe("parseAuthConfig", () => {
  it("reads the server's switches", () => {
    expect(parseAuthConfig({ legacyPinLogin: true, accountLogin: true, publicSignup: false })).toEqual({
      legacyPinLogin: true,
      accountLogin: true,
      publicSignup: false,
    })
    expect(parseAuthConfig({ legacyPinLogin: false, accountLogin: true, publicSignup: true })).toEqual({
      legacyPinLogin: false,
      accountLogin: true,
      publicSignup: true,
    })
  })

  it("keeps today's picker for anything unexpected", () => {
    expect(parseAuthConfig(null)).toEqual(DEFAULT_AUTH_CONFIG)
    expect(parseAuthConfig("nope")).toEqual(DEFAULT_AUTH_CONFIG)
    expect(parseAuthConfig({})).toEqual(DEFAULT_AUTH_CONFIG)
    expect(parseAuthConfig({ accountLogin: "true" })).toEqual(DEFAULT_AUTH_CONFIG)
  })

  it("never turns both logins off, and never opens sign-up without accounts", () => {
    expect(parseAuthConfig({ legacyPinLogin: false, accountLogin: false })).toEqual(DEFAULT_AUTH_CONFIG)
    expect(parseAuthConfig({ legacyPinLogin: true, accountLogin: false, publicSignup: true }).publicSignup).toBe(false)
  })
})

describe("loginModeFor", () => {
  it("is the picker with today's switches", () => {
    expect(loginModeFor(DEFAULT_AUTH_CONFIG)).toBe("picker")
  })

  it("adds email sign-in during the transition", () => {
    expect(loginModeFor({ legacyPinLogin: true, accountLogin: true, publicSignup: false })).toBe("transition")
  })

  it("is sign-in only after the switch-over, or when the picker list is gone (410)", () => {
    expect(loginModeFor({ legacyPinLogin: false, accountLogin: true, publicSignup: false })).toBe("signin")
    expect(loginModeFor(DEFAULT_AUTH_CONFIG, true)).toBe("signin")
  })
})

describe("authFailure", () => {
  it("shows the server's error text and keeps its code", () => {
    expect(authFailure(403, { error: "Wrong PIN.", code: "wrong-pin" })).toEqual({
      ok: false,
      status: 403,
      code: "wrong-pin",
      error: "Wrong PIN.",
    })
  })

  it("uses a 429's text as is", () => {
    const failure = authFailure(429, { error: "Too many attempts. Try again in 12 minutes.", code: "rate-limited" })
    expect(failure.error).toBe("Too many attempts. Try again in 12 minutes.")
    expect(failure.code).toBe("rate-limited")
  })

  it("falls back when the body has no usable error", () => {
    expect(authFailure(429, null)).toMatchObject({ code: "rate-limited", error: expect.stringMatching(/Too many attempts/) })
    expect(authFailure(500, "<html>")).toMatchObject({ code: "", error: "Something went wrong. Try again." })
    expect(authFailure(400, { error: "   " }).error).toBe("Something went wrong. Try again.")
  })
})

describe("cleanEmailCode", () => {
  it("keeps up to six digits of what was typed or pasted", () => {
    expect(cleanEmailCode("123 456")).toBe("123456")
    expect(cleanEmailCode("12-34-56-78")).toBe("123456")
    expect(cleanEmailCode("abc")).toBe("")
  })
})
