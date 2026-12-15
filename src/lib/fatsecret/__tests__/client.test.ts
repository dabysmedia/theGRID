import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  __setFatSecretFetchForTests,
  autocompleteFatSecret,
  fatSecretStatus,
  findFatSecretBarcode,
  getFatSecretFood,
  searchFatSecretFoods,
} from "@/lib/fatsecret/client"
import { CFA_SANDWICH, WHITE_BREAD, searchBody } from "./fixtures"

type Handler = (url: URL, init: RequestInit) => unknown

/** A fake FatSecret: the token endpoint plus whatever `api` answers. */
function fakeFatSecret(api: Handler) {
  const calls: string[] = []
  const fetchMock = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url)
    calls.push(url.hostname === "oauth.fatsecret.com" ? "token" : url.pathname + url.search)
    if (url.hostname === "oauth.fatsecret.com") {
      return Response.json({ access_token: "header.eyJzY29wZSI6WyJiYXNpYyIsInByZW1pZXIiLCJiYXJjb2RlIl19.sig", expires_in: 86400, token_type: "Bearer" })
    }
    expect(new Headers(init.headers).get("authorization")).toMatch(/^Bearer /)
    expect(url.searchParams.get("format")).toBe("json")
    return Response.json(api(url, init))
  })
  __setFatSecretFetchForTests(fetchMock as unknown as typeof fetch)
  return { calls, fetchMock }
}

beforeEach(() => {
  vi.stubEnv("FATSECRET_CLIENT_ID", "test-id")
  vi.stubEnv("FATSECRET_CLIENT_SECRET", "test-secret")
  vi.stubEnv("FATSECRET_SEARCH", "")
})

afterEach(() => {
  __setFatSecretFetchForTests(null)
  vi.unstubAllEnvs()
})

describe("FatSecret client", () => {
  it("searches once per terms (cached), reads granted scopes, and never sends a scope it may lack", async () => {
    const { calls, fetchMock } = fakeFatSecret((url) => {
      expect(url.pathname).toBe("/rest/foods/search/v5")
      expect(url.searchParams.get("search_expression")).toBe("white bread")
      return searchBody([WHITE_BREAD])
    })
    expect(await searchFatSecretFoods("White  Bread")).toHaveLength(1)
    expect(await searchFatSecretFoods("white bread")).toHaveLength(1)
    expect(calls.filter((c) => c !== "token")).toHaveLength(1)
    const tokenInit = fetchMock.mock.calls[0][1] as RequestInit
    expect(String(tokenInit.body)).toBe("grant_type=client_credentials")
    expect(fatSecretStatus().scopes).toEqual(["basic", "premier", "barcode"])
  })

  it("serves a food from the search's own payload without another call", async () => {
    const { calls } = fakeFatSecret(() => searchBody([CFA_SANDWICH]))
    await searchFatSecretFoods("chick fil a sandwich")
    const { food } = await getFatSecretFood("4851722")
    expect(food?.food_name).toBe("Chick-fil-A Chicken Sandwich")
    expect(calls.filter((c) => c !== "token")).toHaveLength(1)
  })

  it("is off without credentials or with the kill switch, and makes no calls", async () => {
    vi.stubEnv("FATSECRET_SEARCH", "0")
    const { fetchMock } = fakeFatSecret(() => searchBody([WHITE_BREAD]))
    expect(await searchFatSecretFoods("white bread")).toEqual([])
    expect(await autocompleteFatSecret("whi")).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("pauses after 'invalid IP' instead of hammering FatSecret, and search comes back empty", async () => {
    const { calls } = fakeFatSecret(() => ({ error: { code: "21", message: "Invalid IP address detected: '1.2.3.4'" } }))
    expect(await searchFatSecretFoods("white bread")).toEqual([])
    expect(await searchFatSecretFoods("bagel")).toEqual([])
    expect(calls.filter((c) => c !== "token")).toHaveLength(1)
    expect(fatSecretStatus().paused).toMatch(/Invalid IP/)
  })

  it("fetches a new token once when FatSecret says the token is invalid", async () => {
    let first = true
    const { calls } = fakeFatSecret(() => {
      if (first) {
        first = false
        return { error: { code: "13", message: "Invalid token" } }
      }
      return searchBody([WHITE_BREAD])
    })
    expect(await searchFatSecretFoods("white bread")).toHaveLength(1)
    expect(calls.filter((c) => c === "token")).toHaveLength(2)
  })

  it("autocompletes with a string array", async () => {
    fakeFatSecret((url) => {
      expect(url.pathname).toBe("/rest/food/autocomplete/v2")
      return { suggestions: { suggestion: ["chick fil a", "chick fil a nuggets"] } }
    })
    expect(await autocompleteFatSecret("chick fi")).toEqual(["chick fil a", "chick fil a nuggets"])
  })

  it("looks up a barcode as GTIN-13 and remembers a miss (error 211)", async () => {
    const seen: string[] = []
    const { calls } = fakeFatSecret((url) => {
      const code = url.searchParams.get("barcode")!
      seen.push(code)
      if (code === "0049000028911") return { food: CFA_SANDWICH }
      return { error: { code: "211", message: "No food item detected" } }
    })
    expect((await findFatSecretBarcode("049000028911"))?.food_id).toBe("4851722")
    expect(await findFatSecretBarcode("5000112546415")).toBeNull()
    expect(await findFatSecretBarcode("5000112546415")).toBeNull()
    expect(seen).toEqual(["0049000028911", "5000112546415"])
    expect(calls.filter((c) => c.startsWith("/rest/food/barcode/find-by-id/v3"))).toHaveLength(2)
  })

  it("answers null for a food FatSecret removed (error 106) and throws when it cannot be asked", async () => {
    fakeFatSecret(() => ({ error: { code: "106", message: "Invalid ID" } }))
    expect((await getFatSecretFood("1")).food).toBeNull()
    __setFatSecretFetchForTests((async () => {
      throw new Error("network down")
    }) as unknown as typeof fetch)
    await expect(getFatSecretFood("2")).rejects.toThrow()
  })
})
