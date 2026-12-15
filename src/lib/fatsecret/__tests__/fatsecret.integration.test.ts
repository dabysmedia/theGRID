import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

import { CFA_NUGGETS, CFA_SANDWICH, WHITE_BREAD, searchBody } from "./fixtures"

/**
 * Opt-in, like the other *.integration tests: the real route handlers against
 * a scratch database, with FatSecret faked at the network. The default
 * `npm test` run skips it. Run with FATSECRET_INTEGRATION=1 and DATABASE_PATH
 * pointed at a fresh file that `prisma db push` has set up.
 */
const enabled = process.env.FATSECRET_INTEGRATION === "1"

// Sessions are not what is under test: the signed-in profile is the x-user-id header.
vi.mock("@/lib/current-user", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/current-user")>()
  return {
    ...actual,
    resolveUserId: async (req: NextRequest) => {
      const id = req.headers.get("x-user-id")
      if (!id) throw new actual.UserError("Your session has expired.", 401)
      return id
    },
  }
})

const FOODS = { "3434": WHITE_BREAD, "4851722": CFA_SANDWICH, "4851730": CFA_NUGGETS } as Record<string, typeof WHITE_BREAD>

/** Values the fake FatSecret answers with; tests change them to see the refresh pick changes up. */
let sandwichCalories = "420"
let fatSecretCalls = 0

function fakeFetch(realFetch: typeof fetch) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url)
    if (url.hostname === "oauth.fatsecret.com") return Response.json({ access_token: "t.e30.s", expires_in: 86400 })
    if (url.hostname === "platform.fatsecret.com") {
      fatSecretCalls += 1
      const withCalories = (food: typeof WHITE_BREAD) =>
        food === CFA_SANDWICH
          ? {
              ...food,
              servings: {
                serving: (food.servings!.serving as object[]).map((s, i) => (i === 0 ? { ...s, calories: sandwichCalories } : s)),
              },
            }
          : food
      if (url.pathname.startsWith("/rest/foods/search/")) {
        const q = url.searchParams.get("search_expression") ?? ""
        const hits = q.includes("chick")
          ? [CFA_SANDWICH, CFA_NUGGETS]
          : q.includes("bread")
            ? [WHITE_BREAD]
            : []
        return Response.json(searchBody(hits.map(withCalories)))
      }
      if (url.pathname.startsWith("/rest/food/barcode/")) {
        return url.searchParams.get("barcode") === "0012345678905"
          ? Response.json({ food: withCalories(CFA_NUGGETS) })
          : Response.json({ error: { code: "211", message: "No food item detected" } })
      }
      if (url.pathname.startsWith("/rest/food/v")) {
        const food = FOODS[url.searchParams.get("food_id") ?? ""]
        return food ? Response.json({ food: withCalories(food) }) : Response.json({ error: { code: "106", message: "Invalid ID" } })
      }
      if (url.pathname.startsWith("/rest/food/autocomplete/")) {
        return Response.json({ suggestions: { suggestion: ["chick fil a", "chick fil a sandwich"] } })
      }
    }
    // Open Food Facts: nothing, so results are what FatSecret and the built-in catalogs give.
    if (url.hostname.endsWith("openfoodfacts.org")) {
      return url.pathname.includes("/api/v2/product/")
        ? Response.json({ status: 0 })
        : Response.json({ products: [] })
    }
    return realFetch(input, init)
  }) as typeof fetch
}

function req(path: string, userId: string | null, init: { method?: string; body?: unknown } = {}) {
  return new NextRequest(`http://localhost${path}`, {
    method: init.method ?? "GET",
    headers: { ...(userId ? { "x-user-id": userId } : {}), "content-type": "application/json" },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  })
}

describe.skipIf(!enabled)("FatSecret food search and logging against a database", () => {
  let prisma: typeof import("@/lib/prisma").prisma
  let client: typeof import("@/lib/fatsecret/client")
  let userId = ""

  beforeAll(async () => {
    vi.stubEnv("FATSECRET_CLIENT_ID", "test-id")
    vi.stubEnv("FATSECRET_CLIENT_SECRET", "test-secret")
    vi.stubEnv("FDC_API_KEY", "")
    ;({ prisma } = await import("@/lib/prisma"))
    client = await import("@/lib/fatsecret/client")
    const realFetch = globalThis.fetch
    globalThis.fetch = fakeFetch(realFetch)
    client.__setFatSecretFetchForTests(globalThis.fetch)
    const user = await prisma.user.create({ data: { name: "Marcel", timeZone: "America/New_York" } })
    userId = user.id
  })

  afterAll(async () => {
    vi.unstubAllEnvs()
    if (prisma) await prisma.$disconnect()
  })

  it("search: Chick-fil-A and white bread come back from FatSecret with ids and attribution, only for clients that ask", async () => {
    const search = (await import("@/app/api/food-search/route")).GET

    const cfa = await (await search(req("/api/food-search?q=chick%20fil%20a%20sandwich&fs=1", userId))).json()
    const top = cfa.foods.find((f: { source: string }) => f.source === "fatsecret")
    expect(top).toMatchObject({
      food_name: "Chick-fil-A Chicken Sandwich",
      brand_name: "Chick-fil-A",
      calories: 420,
      fatsecret_food_id: "4851722",
      fatsecret_serving_id: "4720613",
    })
    // The built-in Chick-fil-A menu still answers next to FatSecret.
    expect(cfa.foods.some((f: { source: string }) => f.source === "restaurant")).toBe(true)
    expect(cfa.attribution).toEqual({ text: "Powered by fatsecret Platform API", url: "https://platform.fatsecret.com" })

    const bread = await (await search(req("/api/food-search?q=white%20bread&fs=1", userId))).json()
    expect(bread.foods.map((f: { food_name: string }) => f.food_name)).toContain("White Bread")
    expect(bread.foods.find((f: { source: string }) => f.source === "fatsecret")).toMatchObject({
      calories: 66,
      serving_description: "1 regular slice",
    })

    // Old app builds (no fs=1), signed-out callers and the agent API get no FatSecret.
    const old = await (await search(req("/api/food-search?q=white%20bread", userId))).json()
    expect(old.foods.some((f: { source: string }) => f.source === "fatsecret")).toBe(false)
    expect(old.attribution).toBeUndefined()
    const anonymous = await (await search(req("/api/food-search?q=white%20bread&fs=1", null))).json()
    expect(anonymous.foods.some((f: { source: string }) => f.source === "fatsecret")).toBe(false)
  })

  it("barcode: FatSecret resolves a scan; an unknown code falls back to Open Food Facts' answer", async () => {
    const search = (await import("@/app/api/food-search/route")).GET
    const hit = await search(req("/api/food-search?barcode=012345678905&fs=1", userId))
    expect(hit.status).toBe(200)
    const body = await hit.json()
    expect(body.foods[0]).toMatchObject({ food_name: "Chick-fil-A Nuggets (8 Count)", fatsecret_food_id: "4851730", source: "fatsecret" })
    expect(body.attribution).toBeDefined()

    const miss = await search(req("/api/food-search?barcode=5000112546415&fs=1", userId))
    expect(miss.status).toBe(404)
  })

  it("autocomplete answers signed-in profiles only", async () => {
    const auto = (await import("@/app/api/food-search/autocomplete/route")).GET
    const ok = await (await auto(req("/api/food-search/autocomplete?q=chick%20fi", userId))).json()
    expect(ok.suggestions).toEqual(["chick fil a", "chick fil a sandwich"])
    expect(ok.attribution).toBeDefined()
    expect((await auto(req("/api/food-search/autocomplete?q=chick", null))).status).toBe(401)
  })

  it("logging: a FatSecret food stores its ids and FatSecret's numbers; a typed food is saved exactly as before", async () => {
    const { POST, PUT } = await import("@/app/api/calories/route")
    const res = await POST(
      req("/api/calories", userId, {
        method: "POST",
        body: {
          entries: [
            {
              date: "2026-12-15",
              mealSlot: "afternoon",
              // A client showing stale numbers: the server takes FatSecret's.
              description: "Chick-fil-A Chicken Sandwich (Chick-fil-A)",
              calories: 400,
              protein: 1,
              carbs: 1,
              fat: 1,
              portionAmount: 2,
              portionUnit: "serving",
              fatsecretFoodId: "4851722",
              fatsecretServingId: "4720613",
              fatsecretServings: 2,
            },
            { date: "2026-12-15", mealSlot: "afternoon", description: "Homemade soup", calories: 250, protein: 10 },
          ],
        },
      }),
    )
    expect(res.status).toBe(201)
    const [sandwich, soup] = await res.json()
    expect(sandwich).toMatchObject({
      calories: 840,
      protein: 58,
      carbs: 82,
      fat: 36,
      fatsecretFoodId: "4851722",
      fatsecretServingId: "4720613",
      fatsecretServings: 2,
    })
    expect(sandwich.nutritionFetchedAt).not.toBeNull()
    expect(soup).toMatchObject({ calories: 250, protein: 10, fatsecretFoodId: null, nutritionFetchedAt: null })

    // Moving the food to another block keeps the link…
    const moved = await (
      await PUT(
        req("/api/calories", userId, {
          method: "PUT",
          body: { id: sandwich.id, date: "2026-12-15", mealSlot: "evening", description: sandwich.description, calories: 840, protein: 58, carbs: 82, fat: 36 },
        }),
      )
    ).json()
    expect(moved.fatsecretFoodId).toBe("4851722")
    // …typing different numbers makes it the user's own row.
    const edited = await (
      await PUT(
        req("/api/calories", userId, {
          method: "PUT",
          body: { id: sandwich.id, date: "2026-12-15", mealSlot: "evening", description: sandwich.description, calories: 700, protein: 58, carbs: 82, fat: 36 },
        }),
      )
    ).json()
    expect(edited).toMatchObject({ calories: 700, fatsecretFoodId: null, fatsecretServingId: null })
  })

  it("saved foods and recipes keep the link and take FatSecret's numbers", async () => {
    const saved = await (await import("@/app/api/saved-meals/route")).POST(
      req("/api/saved-meals", userId, {
        method: "POST",
        body: {
          name: "White Bread",
          mealTags: ["breakfast"],
          calories: 1,
          servingAmount: 1,
          servingUnit: "serving",
          fatsecretFoodId: "3434",
          fatsecretServingId: "13525",
          fatsecretServings: 1,
        },
      }),
    )
    expect(await saved.json()).toMatchObject({ name: "White Bread", calories: 66, servingWeightG: 25, fatsecretFoodId: "3434" })

    const recipe = await (await import("@/app/api/recipes/route")).POST(
      req("/api/recipes", userId, {
        method: "POST",
        body: {
          name: "Toast",
          mealTags: ["breakfast"],
          ingredients: [
            { name: "White Bread", calories: 1, portionAmount: 2, portionUnit: "serving", fatsecretFoodId: "3434", fatsecretServingId: "13525", fatsecretServings: 2 },
            { name: "Butter", calories: 100, fat: 11, portionAmount: 14, portionUnit: "g" },
          ],
        },
      }),
    )
    const body = await recipe.json()
    expect(body.calories).toBe(132 + 100)
    expect(body.ingredients[0]).toMatchObject({ calories: 132, fatsecretFoodId: "3434", fatsecretServings: 2 })
    expect(body.ingredients[1]).toMatchObject({ calories: 100, fatsecretFoodId: null })
  })

  it("refresh: rows older than 20 hours are re-requested and rewritten; fresh rows are left alone", async () => {
    const { POST } = await import("@/app/api/calories/route")
    const logged = await (
      await POST(
        req("/api/calories", userId, {
          method: "POST",
          body: {
            date: "2026-12-14",
            mealSlot: "afternoon",
            description: "x",
            calories: 420,
            fatsecretFoodId: "4851722",
            fatsecretServingId: "4720613",
            fatsecretServings: 1,
          },
        }),
      )
    ).json()
    expect(logged.calories).toBe(420)

    const { refreshFatSecretRows, countOverdueFatSecretRows } = await import("@/lib/fatsecret/refresh")
    // Nothing is due yet.
    expect((await refreshFatSecretRows()).foods).toBe(0)

    // A day later FatSecret has changed the sandwich.
    sandwichCalories = "440"
    client.__setFatSecretFetchForTests(globalThis.fetch) // empty the caches: it is a day later
    const later = new Date(Date.now() + 21 * 60 * 60 * 1000)
    expect(await countOverdueFatSecretRows(new Date(Date.now() + 25 * 60 * 60 * 1000))).toBeGreaterThan(0)
    const before = fatSecretCalls
    const result = await refreshFatSecretRows({ now: later })
    expect(result.failedFoods).toBe(0)
    expect(result.foods).toBeGreaterThanOrEqual(1)
    // One call per food, however many rows point at it.
    expect(fatSecretCalls - before).toBe(result.foods)
    const row = await prisma.calorieEntry.findUniqueOrThrow({ where: { id: logged.id } })
    expect(row.calories).toBe(440)
    expect(row.description).toBe("Chick-fil-A Chicken Sandwich (Chick-fil-A)")

    // The recipe's totals follow its refreshed ingredient.
    const toast = await prisma.recipe.findFirstOrThrow({ where: { userId, name: "Toast" }, include: { ingredients: true } })
    expect(toast.calories).toBe(232)
  })

  it("a food FatSecret removed is unlinked and kept as the user's own row", async () => {
    const row = await prisma.calorieEntry.create({
      data: {
        userId,
        date: new Date("2026-12-14T12:00:00Z"),
        mealType: "lunch",
        mealSlot: "afternoon",
        description: "Gone food",
        calories: 300,
        fatsecretFoodId: "999999",
        fatsecretServingId: "1",
        fatsecretServings: 1,
        nutritionFetchedAt: new Date(Date.now() - 23 * 60 * 60 * 1000),
      },
    })
    const { refreshFatSecretRows } = await import("@/lib/fatsecret/refresh")
    const result = await refreshFatSecretRows()
    expect(result.unlinked).toBeGreaterThanOrEqual(1)
    expect(await prisma.calorieEntry.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({
      calories: 300,
      fatsecretFoodId: null,
    })
  })
})
