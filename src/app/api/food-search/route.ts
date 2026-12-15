import { NextRequest, NextResponse } from "next/server"
import {
  mapOpenFoodFactsProduct,
  rankOpenFoodFactsProducts,
  type FoodSearchItem,
  type OpenFoodFactsProduct,
} from "@/lib/calories/open-food-facts"
import { rankAndMergeFoodSearchResults } from "@/lib/calories/food-search-ranking"
import { correctFoodSearchQuery } from "@/lib/calories/food-search-query"
import { searchPreparedFoodCatalog } from "@/lib/calories/prepared-food-catalog"
import { searchRestaurantMenus } from "@/lib/calories/restaurant-menu-catalog"
import { searchStapleFoodCatalog } from "@/lib/calories/staple-food-catalog"
import { resolveUserId } from "@/lib/current-user"
import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { findFatSecretBarcode, searchFatSecretFoods } from "@/lib/fatsecret/client"
import { isFatSecretEnabled } from "@/lib/fatsecret/config"
import { mapFatSecretFood, mapFatSecretFoods } from "@/lib/fatsecret/map"
import { isTrustedForFatSecret } from "@/lib/fatsecret/trusted-request"

/** Avoid Next.js caching upstream food API responses (stale/empty in prod). */
const fetchNoStore: RequestInit = { cache: "no-store" }

export const dynamic = "force-dynamic"

type FoodItem = FoodSearchItem

function mergeFoodResults(query: string, ...groups: FoodItem[][]): FoodItem[] {
  return rankAndMergeFoodSearchResults(query, groups)
}

function resultSource(foods: FoodItem[]): string | null {
  const sources = new Set(foods.map((food) => food.source))
  if (sources.size === 0) return null
  if (sources.size > 1) return "mixed"
  return foods[0]?.source ?? null
}

const OPEN_FOOD_FACTS_BASE = "https://world.openfoodfacts.org"
const OPEN_FOOD_FACTS_FIELDS = [
  "code",
  "product_name",
  "generic_name",
  "brands",
  "nutriments",
  "serving_size",
  "serving_quantity",
  "quantity",
  "image_front_small_url",
  "image_front_url",
  "completeness",
].join(",")
const OPEN_FOOD_FACTS_USER_AGENT =
  process.env.OPEN_FOOD_FACTS_USER_AGENT?.trim() ||
  "theGRID/0.1 (https://github.com/dabysmedia/theGRID)"

const offSearchCache = new Map<
  string,
  { expiresAt: number; foods: FoodSearchItem[] }
>()

async function openFoodFactsFetch(url: string): Promise<Response> {
  return fetch(url, {
    ...fetchNoStore,
    headers: {
      Accept: "application/json",
      "User-Agent": OPEN_FOOD_FACTS_USER_AGENT,
    },
    signal: AbortSignal.timeout(8_000),
  })
}

async function searchOpenFoodFacts(query: string): Promise<FoodItem[]> {
  const cacheKey = query.trim().toLocaleLowerCase()
  const cached = offSearchCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.foods

  // Open Food Facts currently exposes full-text product search through its
  // legacy endpoint. The UI submits searches explicitly to respect its limit.
  const url = new URL("/cgi/search.pl", OPEN_FOOD_FACTS_BASE)
  url.searchParams.set("search_terms", query.trim())
  url.searchParams.set("search_simple", "1")
  url.searchParams.set("action", "process")
  url.searchParams.set("json", "1")
  url.searchParams.set("page_size", "30")
  url.searchParams.set("fields", OPEN_FOOD_FACTS_FIELDS)

  const res = await openFoodFactsFetch(url.toString())
  if (!res.ok) throw new Error(`Open Food Facts search ${res.status}`)

  const data = (await res.json()) as { products?: OpenFoodFactsProduct[] }
  const foods = rankOpenFoodFactsProducts(data.products ?? [], query)
  offSearchCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, foods })
  return foods
}

async function lookupOpenFoodFactsBarcode(barcode: string): Promise<FoodItem | null> {
  const url = new URL(
    `/api/v2/product/${encodeURIComponent(barcode)}.json`,
    OPEN_FOOD_FACTS_BASE,
  )
  url.searchParams.set("fields", OPEN_FOOD_FACTS_FIELDS)

  const res = await openFoodFactsFetch(url.toString())
  if (!res.ok) throw new Error(`Open Food Facts product ${res.status}`)

  const data = (await res.json()) as {
    status?: number
    product?: OpenFoodFactsProduct
  }
  if (data.status !== 1 || !data.product) return null
  return mapOpenFoodFactsProduct(data.product)
}

/* ═══════════════════════════════════════════════════════
   FatSecret – only for clients that ask for it (`fs=1`)
   ═══════════════════════════════════════════════════════
   FatSecret results may be stored only as food_id + serving_id, so they go
   only to clients that send those ids back when logging (the app and web
   from this release on, and the agent API's food.search, which logs by id).
   Older clients keep getting USDA, Open Food Facts and the built-in
   catalogs, as before. */

async function wantsFatSecret(req: NextRequest): Promise<boolean> {
  if (req.nextUrl.searchParams.get("fs") !== "1" || !isFatSecretEnabled()) return false
  // The agent API's own request: its key or token was checked before the search ran.
  if (isTrustedForFatSecret(req)) return true
  try {
    // Signed-in profiles only: every call counts against FatSecret's daily quota.
    await resolveUserId(req)
    return true
  } catch {
    return false
  }
}

function withAttribution<T extends { foods: FoodItem[] }>(body: T) {
  return body.foods.some((food) => food.source === "fatsecret")
    ? { ...body, attribution: FATSECRET_ATTRIBUTION }
    : body
}

/* ═══════════════════════════════════════════════════════
   USDA FoodData Central – fallback (permanent backbone with Open Food Facts)
   ═══════════════════════════════════════════════════════ */

/** USDA FDC nutrient ids when `nutrientNumber` is missing (search/detail payloads vary). */
function nutrientIdFromNumber(number: string): number | null {
  switch (number) {
    case "208":
      return 1008
    case "203":
      return 1003
    case "204":
      return 1004
    case "205":
      return 1005
    default:
      return null
  }
}

function extractNutrient(
  nutrients: Array<Record<string, unknown>>,
  number: string
): number | null {
  const wantId = nutrientIdFromNumber(number)
  for (const x of nutrients) {
    const rawNum = x.nutrientNumber
    const num =
      rawNum == null ? null : typeof rawNum === "string" ? rawNum : String(rawNum)
    if (num === number) {
      const v = x.value
      if (typeof v === "number") return v
    }
    if (wantId != null && x.nutrientId === wantId) {
      const v = x.value
      if (typeof v === "number") return v
    }
    const nested = x.nutrient as { number?: string | number; id?: number } | undefined
    if (nested) {
      const nn = nested.number != null ? String(nested.number) : null
      if (nn === number) {
        const v = x.value
        if (typeof v === "number") return v
      }
      if (wantId != null && nested.id === wantId) {
        const v = x.value
        if (typeof v === "number") return v
      }
    }
  }
  return null
}

async function searchFDC(query: string): Promise<FoodItem[]> {
  const key = process.env.FDC_API_KEY
  if (!key) throw new Error("No FDC key")

  const res = await fetch(
    `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(query)}&pageSize=15`,
    { ...fetchNoStore, method: "GET" }
  )

  if (!res.ok) throw new Error(`FDC ${res.status}`)

  const data = await res.json()
  const rawFoods: Array<Record<string, unknown>> = data?.foods ?? []

  return rawFoods.map((f) => {
    const nutrients = (f.foodNutrients ?? []) as Array<Record<string, unknown>>
    const energy = extractNutrient(nutrients, "208") ?? extractNutrient(nutrients, "957")
    const protein = extractNutrient(nutrients, "203")
    const fat = extractNutrient(nutrients, "204")
    const carbs = extractNutrient(nutrients, "205")

    const servingSize = f.servingSize as number | undefined
    const servingUnit = f.servingSizeUnit as string | undefined
    const household = f.householdServingFullText as string | undefined
    let servingDesc: string | null = null
    if (household) {
      servingDesc = household
    } else if (servingSize && servingUnit) {
      servingDesc = `${servingSize} ${servingUnit}`
    }

    const servingSizeG =
      servingSize && servingUnit?.toLowerCase() === "g"
        ? servingSize
        : null

    return {
      food_id: String(f.fdcId),
      food_name: (f.description as string ?? "").replace(/^(.)(.*)/,
        (_, first: string, rest: string) => first + rest.toLowerCase()
      ),
      brand_name: (f.brandOwner as string) ?? (f.brandName as string) ?? null,
      food_type: (f.dataType as string) ?? "Unknown",
      serving_description: servingDesc,
      serving_size_g: servingSizeG,
      calories: energy != null ? Math.round(energy * 10) / 10 : null,
      protein: protein != null ? Math.round(protein * 10) / 10 : null,
      carbs: carbs != null ? Math.round(carbs * 10) / 10 : null,
      fat: fat != null ? Math.round(fat * 10) / 10 : null,
      image_url: null,
      source: "usda" as const,
    }
  })
}

/* ═══════════════════════════════════════════════════════
   Route handler — built-in catalogs + Open Food Facts (+ FatSecret for
   clients that ask), USDA FDC when nothing else matched
   ═══════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  const barcode = req.nextUrl.searchParams.get("barcode")?.trim() ?? ""
  if (barcode) {
    if (!/^\d{4,18}$/.test(barcode)) {
      return NextResponse.json(
        { foods: [], source: "openfoodfacts", error: "Enter a valid barcode number." },
        { status: 400 },
      )
    }

    if (await wantsFatSecret(req)) {
      const [fatSecret, openFoodFacts] = await Promise.allSettled([
        findFatSecretBarcode(barcode),
        lookupOpenFoodFactsBarcode(barcode),
      ])
      const fsFood =
        fatSecret.status === "fulfilled" && fatSecret.value ? mapFatSecretFood(fatSecret.value) : null
      if (fsFood) return NextResponse.json(withAttribution({ foods: [fsFood], source: "fatsecret" }))
      if (openFoodFacts.status === "fulfilled" && openFoodFacts.value) {
        return NextResponse.json({ foods: [openFoodFacts.value], source: "openfoodfacts" })
      }
      const failed = openFoodFacts.status === "rejected"
      return NextResponse.json(
        {
          foods: [],
          source: null,
          error: failed
            ? "Barcode lookup is temporarily unavailable."
            : "That barcode is not in the food databases yet.",
        },
        { status: failed ? 502 : 404 },
      )
    }

    try {
      const food = await lookupOpenFoodFactsBarcode(barcode)
      if (!food) {
        return NextResponse.json(
          {
            foods: [],
            source: "openfoodfacts",
            error: "That barcode is not in Open Food Facts yet.",
          },
          { status: 404 },
        )
      }
      return NextResponse.json({ foods: [food], source: "openfoodfacts" })
    } catch (err) {
      console.error("Open Food Facts barcode lookup failed:", (err as Error).message)
      return NextResponse.json(
        {
          foods: [],
          source: "openfoodfacts",
          error: "Barcode lookup is temporarily unavailable.",
        },
        { status: 502 },
      )
    }
  }

  const query = req.nextUrl.searchParams.get("q")?.trim() ?? ""
  if (query.length < 2) {
    return NextResponse.json({ foods: [], source: null })
  }

  const preparedFoods = searchPreparedFoodCatalog(query)
  const stapleFoods = searchStapleFoodCatalog(query)
  const restaurantFoods = searchRestaurantMenus(query)
  const { corrected, didCorrect } = correctFoodSearchQuery(query)
  const upstreamQuery = didCorrect ? corrected : query
  let openFoodFactsFailed = false
  // Started alongside Open Food Facts; never rejects (failures come back empty).
  const fatSecretFoods: Promise<FoodItem[]> = (await wantsFatSecret(req))
    ? searchFatSecretFoods(upstreamQuery).then(mapFatSecretFoods)
    : Promise.resolve([])
  try {
    const [foods, fsFoods] = await Promise.all([searchOpenFoodFacts(upstreamQuery), fatSecretFoods])
    const mergedFoods = mergeFoodResults(
      query,
      preparedFoods,
      stapleFoods,
      restaurantFoods,
      fsFoods,
      foods,
    )
    if (mergedFoods.length > 0) {
      return NextResponse.json(
        withAttribution({
          foods: mergedFoods,
          source: resultSource(mergedFoods),
        }),
      )
    }
  } catch (err) {
    openFoodFactsFailed = true
    console.warn(
      "Open Food Facts unavailable, trying configured fallback:",
      (err as Error).message,
    )
  }

  const builtInFoods = mergeFoodResults(
    query,
    preparedFoods,
    stapleFoods,
    restaurantFoods,
    await fatSecretFoods,
  )
  if (builtInFoods.length > 0) {
    return NextResponse.json(
      withAttribution({
        foods: builtInFoods,
        source: resultSource(builtInFoods),
      }),
    )
  }

  if (process.env.FDC_API_KEY?.trim()) return searchConfiguredFallback(upstreamQuery, query)

  return NextResponse.json(
    {
      foods: [],
      source: "openfoodfacts",
      ...(openFoodFactsFailed
        ? { error: "Food search is temporarily unavailable. Try again shortly." }
        : {}),
    },
    { status: openFoodFactsFailed ? 502 : 200 },
  )
}

/** USDA FoodData Central: the fallback when nothing else matched (FDC_API_KEY is set). */
async function searchConfiguredFallback(upstreamQuery: string, rankQuery = upstreamQuery) {
  try {
    const foods = await searchFDC(upstreamQuery)
    return NextResponse.json({
      foods: mergeFoodResults(rankQuery, foods),
      source: "usda",
    })
  } catch (err) {
    console.error("USDA FDC food search failed:", (err as Error).message)
    return NextResponse.json(
      { foods: [], source: null, error: "Food search unavailable" },
      { status: 502 }
    )
  }
}
