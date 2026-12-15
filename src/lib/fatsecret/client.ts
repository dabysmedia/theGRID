import "server-only"

/**
 * FatSecret Platform API, server side only (OAuth 2.0 client credentials).
 *
 * - Tokens come from oauth.fatsecret.com and only to whitelisted IPs, so this
 *   runs on Railway (static egress IPs), never in the app or the browser.
 * - Every answer is cached under 24 hours (their terms), keyed by the terms
 *   searched or the food id. Only food_id and serving_id are ever stored.
 * - Calls count against a per-day budget (see budget.ts). When FatSecret is
 *   off, out of calls or failing, callers get `null` / [] and theGRID's own
 *   sources (USDA, Open Food Facts, the built-in catalogs) carry on.
 */
import { CallBudget, type FatSecretPurpose } from "@/lib/fatsecret/budget"
import { fatSecretCredentials, fatSecretDailyCalls, isFatSecretEnabled } from "@/lib/fatsecret/config"
import { gtin13Candidates } from "@/lib/fatsecret/barcode"
import { asArray, type FatSecretFood } from "@/lib/fatsecret/map"
import { TtlCache, termsKey } from "@/lib/fatsecret/ttl-cache"

const TOKEN_URL = "https://oauth.fatsecret.com/connect/token"
const API_BASE = "https://platform.fatsecret.com/rest"

/** Endpoint versions (URL-based REST). Kept together so a version bump is one line. */
export const FATSECRET_ENDPOINTS = {
  search: "/foods/search/v5",
  food: "/food/v5",
  autocomplete: "/food/autocomplete/v2",
  barcode: "/food/barcode/find-by-id/v3",
} as const

const TIMEOUT_MS = 6_000
const HOUR = 60 * 60 * 1000

export class FatSecretError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(`FatSecret error ${code}: ${message}`)
  }
}

/** Codes that mean "this setup cannot work right now"; pause instead of retrying every request. */
const PAUSE_CODES: Record<number, number> = {
  21: 15 * 60 * 1000, // IP not whitelisted
  14: 60 * 60 * 1000, // scope missing on the plan
  20: 2 * 60 * 1000, // FatSecret temporarily unavailable
  [-1]: 5 * 60 * 1000, // the token request itself was refused (bad credentials, IP)
}

type Fetch = typeof fetch

interface State {
  token: string | null
  tokenExpiresAt: number
  scopes: string[]
  pausedUntil: number
  pauseReason: string | null
  budget: CallBudget
  lastError: string | null
}

const globalForFatSecret = globalThis as unknown as { __thegridFatSecret?: State }

function state(): State {
  if (!globalForFatSecret.__thegridFatSecret) {
    globalForFatSecret.__thegridFatSecret = {
      token: null,
      tokenExpiresAt: 0,
      scopes: [],
      pausedUntil: 0,
      pauseReason: null,
      budget: new CallBudget(fatSecretDailyCalls()),
      lastError: null,
    }
  }
  return globalForFatSecret.__thegridFatSecret
}

const searchCache = new TtlCache<FatSecretFood[]>(6 * HOUR, 600)
const autocompleteCache = new TtlCache<string[]>(12 * HOUR, 1500)
const foodCache = new TtlCache<FatSecretFood | null>(6 * HOUR, 1500)
const barcodeCache = new TtlCache<string | null>(6 * HOUR, 600)

let fetchImpl: Fetch = (...args) => fetch(...args)

/** Tests swap the network and reset all state. */
export function __setFatSecretFetchForTests(next: Fetch | null): void {
  fetchImpl = next ?? ((...args) => fetch(...args))
  delete globalForFatSecret.__thegridFatSecret
  for (const cache of [searchCache, autocompleteCache, foodCache, barcodeCache]) cache.clear()
}

function scopesFromToken(body: Record<string, unknown>, token: string): string[] {
  const fromBody = body.scope
  if (typeof fromBody === "string") return fromBody.split(/\s+/).filter(Boolean)
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      scope?: unknown
    }
    if (Array.isArray(payload.scope)) return payload.scope.filter((s): s is string => typeof s === "string")
    if (typeof payload.scope === "string") return payload.scope.split(/\s+/).filter(Boolean)
  } catch {
    /* not a JWT we can read; scopes stay unknown */
  }
  return []
}

async function token(): Promise<string> {
  const s = state()
  if (s.token && Date.now() < s.tokenExpiresAt) return s.token
  const creds = fatSecretCredentials()
  if (!creds) throw new FatSecretError(0, "not configured")

  // No scope asked: FatSecret then grants every scope this account has
  // (basic, premier, barcode, …), and we read them back from the token.
  const res = await fetchImpl(TOKEN_URL, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: "Basic " + Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok || typeof body.access_token !== "string") {
    const error = body.error as { code?: unknown; message?: unknown } | string | undefined
    const code = typeof error === "object" && error ? Number(error.code) || -1 : -1
    const message =
      typeof error === "object" && error ? String(error.message ?? "") : String(body.error_description ?? error ?? "")
    throw new FatSecretError(code, `token ${res.status} ${message}`.trim())
  }
  const expiresIn = Number(body.expires_in)
  s.token = body.access_token
  s.tokenExpiresAt = Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000 - 5 * 60 * 1000
  s.scopes = scopesFromToken(body, body.access_token)
  return s.token
}

function pause(code: number, message: string) {
  const ms = PAUSE_CODES[code]
  if (!ms) return
  const s = state()
  s.pausedUntil = Date.now() + ms
  s.pauseReason = message
  console.warn(`[fatsecret] paused ${Math.round(ms / 60000)} min: ${message}`)
}

/**
 * One GET against the REST API. Throws FatSecretError on an API error;
 * returns null when FatSecret is off, paused or out of budget.
 */
async function call(
  path: string,
  params: Record<string, string>,
  purpose: FatSecretPurpose,
  retried = false,
): Promise<Record<string, unknown> | null> {
  if (!isFatSecretEnabled()) return null
  const s = state()
  if (Date.now() < s.pausedUntil) return null
  if (!s.budget.take(purpose)) return null

  try {
    const url = new URL(API_BASE + path)
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
    url.searchParams.set("format", "json")
    const res = await fetchImpl(url.toString(), {
      method: "GET",
      cache: "no-store",
      headers: { Authorization: `Bearer ${await token()}`, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
    const error = body?.error as { code?: unknown; message?: unknown } | undefined
    if (error) {
      const code = Number(error.code) || 0
      const message = String(error.message ?? "")
      if (code === 13 && !retried) {
        s.token = null
        return call(path, params, purpose, true)
      }
      if (code === 11) s.budget.markExhausted()
      throw new FatSecretError(code, message)
    }
    if (!res.ok || !body) throw new FatSecretError(0, `HTTP ${res.status}`)
    s.lastError = null
    return body
  } catch (err) {
    if (err instanceof FatSecretError) {
      s.lastError = err.message
      pause(err.code, err.message)
    } else {
      s.lastError = (err as Error).message
    }
    throw err
  }
}

/** Searches FatSecret's food database. Empty when FatSecret is unavailable. */
export async function searchFatSecretFoods(terms: string, maxResults = 20): Promise<FatSecretFood[]> {
  const key = termsKey(terms)
  if (key.length < 2) return []
  const cached = searchCache.get(key)
  if (cached) return cached.value
  try {
    const body = await call(
      FATSECRET_ENDPOINTS.search,
      { search_expression: key, max_results: String(Math.min(50, maxResults)), flag_default_serving: "true" },
      "search",
    )
    if (!body) return []
    const results = (body.foods_search as { results?: { food?: FatSecretFood | FatSecretFood[] } } | undefined)?.results
    const foods = asArray(results?.food)
    searchCache.set(key, foods)
    for (const food of foods) {
      const id = typeof food.food_id === "string" ? food.food_id : null
      if (id && food.servings) foodCache.set(id, food)
    }
    return foods
  } catch (err) {
    console.warn("[fatsecret] search failed:", (err as Error).message)
    return []
  }
}

/** Search-as-you-type suggestions (FatSecret's autocomplete). */
export async function autocompleteFatSecret(expression: string, maxResults = 6): Promise<string[]> {
  const key = termsKey(expression)
  if (key.length < 2) return []
  const cached = autocompleteCache.get(key)
  if (cached) return cached.value
  try {
    const body = await call(
      FATSECRET_ENDPOINTS.autocomplete,
      { expression: key, max_results: String(Math.min(10, maxResults)) },
      "autocomplete",
    )
    if (!body) return []
    const suggestions = asArray(
      (body.suggestions as { suggestion?: string | string[] } | undefined)?.suggestion,
    ).filter((s): s is string => typeof s === "string" && s.trim() !== "")
    autocompleteCache.set(key, suggestions)
    return suggestions
  } catch (err) {
    console.warn("[fatsecret] autocomplete failed:", (err as Error).message)
    return []
  }
}

/**
 * A food with every serving, fresh (≤ 6 h old). `fetchedAt` is when FatSecret
 * answered; rows that take values from it store that time, so a cache hit
 * never stretches content past 24 hours. Null when the food no longer exists;
 * throws when FatSecret could not be asked (the caller keeps what it had).
 */
export async function getFatSecretFood(
  foodId: string,
  purpose: FatSecretPurpose = "food",
): Promise<{ food: FatSecretFood | null; fetchedAt: Date }> {
  const cached = foodCache.get(foodId)
  if (cached) return { food: cached.value, fetchedAt: new Date(cached.fetchedAt) }
  try {
    const body = await call(FATSECRET_ENDPOINTS.food, { food_id: foodId, flag_default_serving: "true" }, purpose)
    if (!body) throw new FatSecretError(0, "unavailable")
    const food = (body.food as FatSecretFood | undefined) ?? null
    foodCache.set(foodId, food)
    return { food, fetchedAt: new Date() }
  } catch (err) {
    // 106 = invalid id: the food was removed from FatSecret.
    if (err instanceof FatSecretError && err.code === 106) {
      foodCache.set(foodId, null)
      return { food: null, fetchedAt: new Date() }
    }
    throw err
  }
}

/** Food for a package barcode, or null when FatSecret does not know it (or is unavailable). */
export async function findFatSecretBarcode(rawCode: string): Promise<FatSecretFood | null> {
  for (const gtin of gtin13Candidates(rawCode)) {
    const cached = barcodeCache.get(gtin)
    if (cached) {
      if (cached.value == null) continue
      try {
        const { food } = await getFatSecretFood(cached.value, "barcode")
        if (food) return food
      } catch {
        return null
      }
      continue
    }
    try {
      const body = await call(FATSECRET_ENDPOINTS.barcode, { barcode: gtin, flag_default_serving: "true" }, "barcode")
      if (!body) return null
      const food = (body.food as FatSecretFood | undefined) ?? null
      const id = food && typeof food.food_id === "string" ? food.food_id : null
      barcodeCache.set(gtin, id)
      if (food && id) {
        if (food.servings) foodCache.set(id, food)
        return food.servings ? food : (await getFatSecretFood(id, "barcode")).food
      }
    } catch (err) {
      if (err instanceof FatSecretError && err.code === 211) {
        barcodeCache.set(gtin, null)
        continue
      }
      console.warn("[fatsecret] barcode lookup failed:", (err as Error).message)
      return null
    }
  }
  return null
}

/** Drops expired cache entries; the refresh scheduler calls this each run. */
export function sweepFatSecretCaches(): void {
  for (const cache of [searchCache, autocompleteCache, foodCache, barcodeCache]) cache.sweep()
}

/** What the probe script and logs show. Never includes credentials or the token. */
export function fatSecretStatus() {
  const s = state()
  return {
    enabled: isFatSecretEnabled(),
    scopes: s.scopes,
    paused: Date.now() < s.pausedUntil ? s.pauseReason : null,
    lastError: s.lastError,
    budget: s.budget.status(),
  }
}
