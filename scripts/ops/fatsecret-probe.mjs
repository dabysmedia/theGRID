#!/usr/bin/env node
/**
 * FatSecret acceptance probe. Runs INSIDE the Railway container (the only
 * place with the credentials and a whitelisted IP):
 *
 *   railway ssh -p <project> -s <service> -e production -- node scripts/ops/fatsecret-probe.mjs [barcode ...]
 *
 * Read-only: about 8 FatSecret calls, no database access. Prints which scopes
 * the account has, then the acceptance searches (Chick-fil-A, white bread),
 * autocomplete, a barcode lookup and a food.get, using the same endpoint
 * versions as src/lib/fatsecret/client.ts. Never prints the credentials or
 * the token. Exit code 1 when any check fails.
 */
const clientId = process.env.FATSECRET_CLIENT_ID?.trim()
const clientSecret = process.env.FATSECRET_CLIENT_SECRET?.trim()
if (!clientId || !clientSecret) {
  console.error("FATSECRET_CLIENT_ID / FATSECRET_CLIENT_SECRET are not set in this environment.")
  process.exit(1)
}

const API = "https://platform.fatsecret.com/rest"
const ENDPOINTS = {
  search: "/foods/search/v5",
  food: "/food/v5",
  autocomplete: "/food/autocomplete/v2",
  barcode: "/food/barcode/find-by-id/v3",
}
const barcodes = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["049000028911"]
let failures = 0
const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v])

const tokenRes = await fetch("https://oauth.fatsecret.com/connect/token", {
  method: "POST",
  headers: {
    Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
    "Content-Type": "application/x-www-form-urlencoded",
  },
  body: "grant_type=client_credentials",
})
const tokenBody = await tokenRes.json().catch(() => ({}))
if (!tokenRes.ok || typeof tokenBody.access_token !== "string") {
  console.error(`token: FAILED (HTTP ${tokenRes.status})`, JSON.stringify(tokenBody.error ?? tokenBody.error_description ?? "").slice(0, 200))
  process.exit(1)
}
const token = tokenBody.access_token
let scopes = typeof tokenBody.scope === "string" ? tokenBody.scope.split(/\s+/) : []
if (scopes.length === 0) {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"))
    scopes = asArray(payload.scope).flatMap((s) => String(s).split(/\s+/))
  } catch {}
}
console.log(`token: ok, expires in ${tokenBody.expires_in}s, scopes: ${scopes.join(" ") || "(not stated)"}`)
for (const needed of ["premier", "barcode"]) {
  if (scopes.length > 0 && !scopes.includes(needed)) console.log(`  ! scope "${needed}" missing: ${needed === "premier" ? "search and autocomplete" : "barcode lookup"} need it`)
}

async function call(name, path, params) {
  const url = new URL(API + path)
  for (const [k, v] of Object.entries({ ...params, format: "json" })) url.searchParams.set(k, v)
  const t0 = Date.now()
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  const body = await res.json().catch(() => null)
  const ms = Date.now() - t0
  if (!res.ok || !body || body.error) {
    failures += 1
    console.log(`${name}: FAILED in ${ms} ms (HTTP ${res.status}) ${JSON.stringify(body?.error ?? body).slice(0, 200)}`)
    return null
  }
  console.log(`${name}: ok in ${ms} ms`)
  return body
}

function servingLine(food) {
  const servings = asArray(food.servings?.serving).filter((s) => s.serving_id && s.serving_id !== "0")
  const s = servings.find((x) => x.is_default === "1") ?? servings[0]
  return s
    ? `${s.serving_description}: ${s.calories} kcal, P ${s.protein} C ${s.carbohydrate} F ${s.fat} (serving ${s.serving_id})`
    : "no usable serving"
}

function printFoods(foods, limit = 6) {
  for (const food of foods.slice(0, limit)) {
    console.log(`  - [${food.food_id}] ${food.food_name}${food.brand_name ? ` (${food.brand_name})` : ""} · ${servingLine(food)}`)
  }
}

let firstBreadId = null
for (const q of ["chick fil a sandwich", "chick fil a nuggets", "white bread"]) {
  const body = await call(`search "${q}"`, ENDPOINTS.search, { search_expression: q, max_results: "10", flag_default_serving: "true" })
  const foods = asArray(body?.foods_search?.results?.food)
  if (body) {
    if (foods.length === 0) {
      failures += 1
      console.log("  ! no results")
    }
    printFoods(foods)
    if (q === "white bread") firstBreadId = foods[0]?.food_id ?? null
  }
}

const auto = await call(`autocomplete "chick fi"`, ENDPOINTS.autocomplete, { expression: "chick fi", max_results: "6" })
if (auto) console.log(`  ${asArray(auto.suggestions?.suggestion).join(" | ") || "(none)"}`)

for (const raw of barcodes) {
  const gtin = raw.replace(/\D/g, "").padStart(13, "0")
  const body = await call(`barcode ${raw} (GTIN-13 ${gtin})`, ENDPOINTS.barcode, { barcode: gtin, flag_default_serving: "true" })
  if (body?.food) printFoods([body.food], 1)
}

if (firstBreadId) {
  const body = await call(`food.get ${firstBreadId}`, ENDPOINTS.food, { food_id: firstBreadId, flag_default_serving: "true" })
  if (body?.food) console.log(`  servings: ${asArray(body.food.servings?.serving).length}`)
}

console.log(failures === 0 ? "\nAll FatSecret checks passed." : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
