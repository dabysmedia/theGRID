import { describe, expect, it } from "vitest"
import { isAppHandoverRequest, readHandoverToken } from "@/lib/auth/handover"

const headers = (init: Record<string, string>) => new Headers(init)

describe("session hand-over", () => {
  it("answers the iOS app, which sends no Origin and no Sec-Fetch headers", () => {
    expect(isAppHandoverRequest(headers({ "x-grid-client": "ios" }))).toBe(true)
    expect(isAppHandoverRequest(headers({ "x-grid-client": " iOS " }))).toBe(true)
  })

  it("refuses anything that isn't the app", () => {
    expect(isAppHandoverRequest(headers({}))).toBe(false)
    expect(isAppHandoverRequest(headers({ "x-grid-client": "web" }))).toBe(false)
  })

  it("refuses a browser, even one claiming to be the app", () => {
    const app = { "x-grid-client": "ios" }
    expect(isAppHandoverRequest(headers({ ...app, origin: "https://itslos.com" }))).toBe(false)
    expect(isAppHandoverRequest(headers({ ...app, "sec-fetch-site": "same-origin" }))).toBe(false)
    expect(isAppHandoverRequest(headers({ ...app, "sec-fetch-mode": "cors" }))).toBe(false)
  })

  it("only reads tokens shaped like the server's own", () => {
    const token = "q2Zb1x7m3V5u9KcE0yTnR4wHfLjA8sPdGiOoUeBkZ_-"
    expect(readHandoverToken(token)).toBe(token)
    expect(readHandoverToken(` ${token} `)).toBe(token)
    expect(readHandoverToken("")).toBeNull()
    expect(readHandoverToken("short")).toBeNull()
    expect(readHandoverToken("has spaces in it and is long enough")).toBeNull()
    expect(readHandoverToken("a;b=c".repeat(10))).toBeNull()
    expect(readHandoverToken(42)).toBeNull()
    expect(readHandoverToken(undefined)).toBeNull()
  })
})
