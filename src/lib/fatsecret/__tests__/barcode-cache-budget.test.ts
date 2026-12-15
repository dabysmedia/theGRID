import { describe, expect, it } from "vitest"

import { expandUpcE, gtin13Candidates, hasValidCheckDigit } from "@/lib/fatsecret/barcode"
import { CallBudget } from "@/lib/fatsecret/budget"
import { TtlCache, termsKey } from "@/lib/fatsecret/ttl-cache"

describe("barcodes for FatSecret (GTIN-13)", () => {
  it("left-pads UPC-A and EAN-13", () => {
    expect(gtin13Candidates("049000028911")).toEqual(["0049000028911"])
    expect(gtin13Candidates("5000112546415")).toEqual(["5000112546415"])
  })

  it("expands UPC-E to UPC-A before padding", () => {
    // Textbook pairs: 0 425261 4 → 0 42100 00526 4, and 0 123456 5 → 0 12345 00006 5.
    expect(expandUpcE("04252614")).toBe("042100005264")
    expect(expandUpcE("01234565")).toBe("012345000065")
    expect(hasValidCheckDigit("042100005264")).toBe(true)
    expect(gtin13Candidates("04252614")).toContain("0042100005264")
  })

  it("keeps an 8-digit code with a valid EAN-8 check digit as EAN-8 first", () => {
    expect(hasValidCheckDigit("96385074")).toBe(true)
    expect(gtin13Candidates("96385074")[0]).toBe("0000096385074")
  })

  it("drops the leading 0 of a GTIN-14 and refuses junk", () => {
    expect(gtin13Candidates("00049000028911")).toEqual(["0049000028911"])
    expect(gtin13Candidates("123")).toEqual([])
  })
})

describe("TtlCache", () => {
  it("never serves past its age and refuses ages over 24 hours", () => {
    let now = 0
    const cache = new TtlCache<string>(60_000, 10, () => now)
    cache.set("a", "x")
    now = 59_999
    expect(cache.get("a")?.value).toBe("x")
    now = 60_000
    expect(cache.get("a")).toBeNull()
    expect(() => new TtlCache(25 * 60 * 60 * 1000)).toThrow(/24 hours/)
  })

  it("remembers when the value was fetched, and drops the oldest when full", () => {
    let now = 1_000
    const cache = new TtlCache<number>(60_000, 2, () => now)
    cache.set("a", 1)
    now = 2_000
    cache.set("b", 2)
    cache.set("c", 3)
    expect(cache.get("a")).toBeNull()
    expect(cache.get("b")).toEqual({ value: 2, fetchedAt: 2_000 })
  })

  it("treats case and spacing as the same terms", () => {
    expect(termsKey("  White   Bread ")).toBe("white bread")
  })
})

describe("CallBudget", () => {
  it("holds back autocomplete and refresh before search", () => {
    const budget = new CallBudget(10, () => Date.parse("2026-12-15T12:00:00Z"))
    for (let i = 0; i < 7; i += 1) expect(budget.take("refresh")).toBe(true)
    expect(budget.take("refresh")).toBe(false)
    expect(budget.take("autocomplete")).toBe(true)
    expect(budget.take("autocomplete")).toBe(false)
    expect(budget.take("search")).toBe(true)
    expect(budget.take("barcode")).toBe(true)
    expect(budget.take("search")).toBe(false)
  })

  it("stops after FatSecret's own limit error until the next UTC day", () => {
    let now = Date.parse("2026-12-15T23:00:00Z")
    const budget = new CallBudget(100, () => now)
    budget.markExhausted()
    expect(budget.take("search")).toBe(false)
    now = Date.parse("2026-12-16T00:00:01Z")
    expect(budget.take("search")).toBe(true)
    expect(budget.status()).toMatchObject({ day: "2026-12-16", used: 1, exhausted: false })
  })
})
