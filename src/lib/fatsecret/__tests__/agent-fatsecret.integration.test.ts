import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

import { CFA_NUGGETS, CFA_SANDWICH, WHITE_BREAD, searchBody } from "./fixtures"

/**
 * Opt-in, like the other *.integration tests: the agent API's ops against a
 * scratch database, with FatSecret faked at the network. Run with
 * FATSECRET_INTEGRATION=1 and DATABASE_PATH pointed at a fresh file that
 * `prisma db push` has set up.
 */
const enabled = process.env.FATSECRET_INTEGRATION === "1"

const FOODS = { "3434": WHITE_BREAD, "4851722": CFA_SANDWICH, "4851730": CFA_NUGGETS } as Record<string, typeof WHITE_BREAD>

/** What the fake FatSecret answers for the sandwich; a test changes it to see the refresh pick it up. */
let sandwichCalories = "420"

function fakeFetch(realFetch: typeof fetch) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url)
    if (url.hostname === "oauth.fatsecret.com") return Response.json({ access_token: "t.e30.s", expires_in: 86400 })
    if (url.hostname === "platform.fatsecret.com") {
      const fresh = (food: typeof WHITE_BREAD) =>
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
        const hits = q.includes("chick") ? [CFA_SANDWICH, CFA_NUGGETS] : q.includes("bread") ? [WHITE_BREAD] : []
        return Response.json(searchBody(hits.map(fresh)))
      }
      if (url.pathname.startsWith("/rest/food/barcode/")) {
        return url.searchParams.get("barcode") === "0012345678905"
          ? Response.json({ food: fresh(CFA_NUGGETS) })
          : Response.json({ error: { code: "211", message: "No food item detected" } })
      }
      if (url.pathname.startsWith("/rest/food/v")) {
        const food = FOODS[url.searchParams.get("food_id") ?? ""]
        return food ? Response.json({ food: fresh(food) }) : Response.json({ error: { code: "106", message: "Invalid ID" } })
      }
    }
    if (url.hostname.endsWith("openfoodfacts.org")) {
      return url.pathname.includes("/api/v2/product/") ? Response.json({ status: 0 }) : Response.json({ products: [] })
    }
    return realFetch(input, init)
  }) as typeof fetch
}

type Result = Record<string, unknown> & { ok: boolean; error?: string }

describe.skipIf(!enabled)("FatSecret through the agent API", () => {
  let prisma: typeof import("@/lib/prisma").prisma
  let runAgentAct: typeof import("@/lib/agent/act/dispatch").runAgentAct
  let client: typeof import("@/lib/fatsecret/client")
  const USER = "Muse Test"

  async function act(ops: Record<string, unknown>[]): Promise<Result[]> {
    const out = await runAgentAct({ user: USER, ops })
    return out.results as Result[]
  }

  async function row(id: string) {
    return prisma.calorieEntry.findUniqueOrThrow({ where: { id } })
  }

  beforeAll(async () => {
    vi.stubEnv("FATSECRET_CLIENT_ID", "test-id")
    vi.stubEnv("FATSECRET_CLIENT_SECRET", "test-secret")
    vi.stubEnv("FDC_API_KEY", "")
    ;({ prisma } = await import("@/lib/prisma"))
    ;({ runAgentAct } = await import("@/lib/agent/act/dispatch"))
    client = await import("@/lib/fatsecret/client")
    const realFetch = globalThis.fetch
    globalThis.fetch = fakeFetch(realFetch)
    client.__setFatSecretFetchForTests(globalThis.fetch)
    await prisma.user.create({ data: { name: USER, timeZone: "America/New_York" } })
  })

  afterAll(async () => {
    vi.unstubAllEnvs()
    if (prisma) await prisma.$disconnect()
  })

  it("food.search: FatSecret matches first, with food_id, serving_id and attribution", async () => {
    const [search, barcode] = await act([
      { op: "food.search", q: "chick fil a sandwich", n: 4 },
      { op: "food.search", barcode: "012345678905" },
    ])
    expect(search.ok).toBe(true)
    const items = search.items as Record<string, unknown>[]
    expect(items[0]).toMatchObject({
      name: "Chick-fil-A Chicken Sandwich",
      brand: "Chick-fil-A",
      kcal: 420,
      src: "fatsecret",
      food_id: "4851722",
      serving_id: "4720613",
    })
    expect(search.attribution).toEqual({ text: "Powered by fatsecret Platform API", url: "https://platform.fatsecret.com" })
    // Non-FatSecret results carry no FatSecret ids.
    for (const item of items.filter((item) => item.src !== "fatsecret")) expect(item.food_id).toBeUndefined()

    expect(barcode.ok).toBe(true)
    expect((barcode.items as Record<string, unknown>[])[0]).toMatchObject({ src: "fatsecret", food_id: "4851730" })
  })

  it("the public route still gives FatSecret only to signed-in clients: fs=1 alone is not enough", async () => {
    const search = (await import("@/app/api/food-search/route")).GET
    const res = await search(new NextRequest("http://localhost/api/food-search?q=chick%20fil%20a%20sandwich&fs=1"))
    const body = (await res.json()) as { foods: { source: string }[]; attribution?: unknown }
    expect(body.foods.some((food) => food.source === "fatsecret")).toBe(false)
    expect(body.attribution).toBeUndefined()
  })

  it("log.add by ids stores FatSecret's numbers and the link, whatever numbers were sent", async () => {
    const [logged, grams, custom] = await act([
      { op: "log.add", date: "2026-12-10", slot: "afternoon", food_id: "4851722", serving_id: "4720613", servings: 2, name: "x", kcal: 1 },
      { op: "log.add", date: "2026-12-10", slot: "morning", food_id: "3434", serving_id: "13525", amt: 50, unit: "g" },
      { op: "log.add", date: "2026-12-10", slot: "evening", name: "Mom's lasagna", kcal: 610, p: 30 },
    ])
    expect(logged.ok).toBe(true)
    expect((logged.items as Record<string, unknown>[])[0]).toMatchObject({
      name: "Chick-fil-A Chicken Sandwich (Chick-fil-A)",
      kcal: 840,
      p: 58,
      src: "fatsecret",
      food_id: "4851722",
      serving_id: "4720613",
      servings: 2,
    })
    expect((logged.notes as string[])[0]).toMatch(/FatSecret's 840 kcal.*not the 1 sent/)
    expect(logged.attribution).toBeTruthy()
    const stored = await row(logged.id as string)
    expect(stored).toMatchObject({ calories: 840, fatsecretFoodId: "4851722", fatsecretServingId: "4720613", fatsecretServings: 2 })
    expect(stored.nutritionFetchedAt).toBeInstanceOf(Date)

    // 50 g of a 25 g slice = 2 slices.
    expect(grams.ok).toBe(true)
    expect(await row(grams.id as string)).toMatchObject({
      calories: 132,
      portionAmount: 50,
      portionUnit: "g",
      fatsecretServings: 2,
    })

    // No match: a custom food, written exactly as before.
    expect(custom.ok).toBe(true)
    expect(await row(custom.id as string)).toMatchObject({
      description: "Mom's lasagna",
      calories: 610,
      protein: 30,
      fatsecretFoodId: null,
      nutritionFetchedAt: null,
    })
    expect(custom.attribution).toBeUndefined()
  })

  it("log.update: a new portion re-asks FatSecret; Carlos's own number wins and drops the link", async () => {
    const [logged] = await act([
      { op: "log.add", date: "2026-12-11", slot: "afternoon", food_id: "4851722", serving_id: "4720613" },
    ])
    const id = logged.id as string
    const [more, moved, own] = await act([
      { op: "log.update", id, servings: 1.5 },
      { op: "log.move", id, slot: "evening" },
      { op: "log.update", id, kcal: 380 },
    ])
    expect(more).toMatchObject({ ok: true, kcal: 630, servings: 1.5, src: "fatsecret" })
    expect(moved.ok).toBe(true)
    expect(await row(id)).toMatchObject({ mealSlot: "evening" })
    expect(own).toMatchObject({ ok: true, kcal: 380 })
    expect(own.src).toBeUndefined()
    expect(await row(id)).toMatchObject({ calories: 380, fatsecretFoodId: null, fatsecretServings: null, nutritionFetchedAt: null })
  })

  it("saved foods and recipes keep the ids, and logging them carries the link", async () => {
    const [saved, recipe] = await act([
      { op: "foods.add", food_id: "3434", serving_id: "13525", tags: ["breakfast"] },
      {
        op: "recipes.add",
        name: "Toast plate",
        items: [{ food_id: "3434", serving_id: "13525", servings: 2 }, { name: "Butter", kcal: 100, f: 11 }],
      },
    ])
    expect(saved).toMatchObject({ ok: true, name: "White Bread", kcal: 66, src: "fatsecret", food_id: "3434" })
    expect(recipe).toMatchObject({ ok: true, kcal: 232 })
    expect((recipe.items as Record<string, unknown>[])[0]).toMatchObject({ name: "White Bread", kcal: 132, food_id: "3434", servings: 2 })

    const [fromSaved, fromRecipe, renamed] = await act([
      { op: "log.add", date: "2026-12-12", slot: "morning", foodId: saved.id, servings: 3 },
      { op: "recipes.log", id: recipe.id, date: "2026-12-12", slot: "morning" },
      { op: "recipes.update", id: recipe.id, name: "Toast and butter" },
    ])
    expect(await row(fromSaved.id as string)).toMatchObject({ calories: 198, fatsecretFoodId: "3434", fatsecretServings: 3 })
    // A recipe with a FatSecret ingredient is logged one row per ingredient, as in the app.
    const rows = await Promise.all((fromRecipe.ids as string[]).map(row))
    expect(rows.map((r) => [r.description, r.calories, r.fatsecretFoodId])).toEqual([
      ["White Bread", 132, "3434"],
      ["Butter", 100, null],
    ])
    expect((renamed.items as Record<string, unknown>[])[0]).toMatchObject({ food_id: "3434" })
  })

  it("a food FatSecret removed: an error without numbers, a custom food with them", async () => {
    const [bare, withNumbers, half] = await act([
      { op: "log.add", date: "2026-12-13", food_id: "999", serving_id: "1" },
      { op: "log.add", date: "2026-12-13", food_id: "999", serving_id: "1", name: "Old bar", kcal: 200 },
      { op: "log.add", date: "2026-12-13", food_id: "3434" },
    ])
    expect(bare.ok).toBe(false)
    expect(bare.error).toMatch(/no food 999/)
    expect(withNumbers.ok).toBe(true)
    expect(await row(withNumbers.id as string)).toMatchObject({ description: "Old bar", calories: 200, fatsecretFoodId: null })
    expect((withNumbers.notes as string[])[0]).toMatch(/no longer has food 999/)
    expect(half.ok).toBe(false)
    expect(half.error).toMatch(/both food_id and serving_id/)
  })

  it("day shows the link; the hourly refresh keeps agent-logged rows current", async () => {
    const [logged] = await act([
      { op: "log.add", date: "2026-12-14", slot: "afternoon", food_id: "4851722", serving_id: "4720613" },
    ])
    const [day] = await act([{ op: "day", date: "2026-12-14" }])
    expect((day.foods as Record<string, unknown>[])[0]).toMatchObject({ src: "fatsecret", food_id: "4851722" })
    expect(day.attribution).toBeTruthy()

    sandwichCalories = "440"
    await prisma.calorieEntry.update({
      where: { id: logged.id as string },
      data: { nutritionFetchedAt: new Date(Date.now() - 23 * 60 * 60 * 1000) },
    })
    // A new answer from FatSecret: drop what the server cached (6 h) from earlier ops.
    client.__setFatSecretFetchForTests(globalThis.fetch)
    const { refreshFatSecretRows } = await import("@/lib/fatsecret/refresh")
    await refreshFatSecretRows({ now: new Date(Date.now() + 21 * 60 * 60 * 1000) })
    expect(await row(logged.id as string)).toMatchObject({ calories: 440, fatsecretFoodId: "4851722" })
    sandwichCalories = "420"
  })

  it("off switch: search leaves FatSecret out; ids alone are refused, ids with numbers log a custom food", async () => {
    vi.stubEnv("FATSECRET_SEARCH", "0")
    try {
      const [search, bare, withNumbers] = await act([
        { op: "food.search", q: "chick fil a sandwich" },
        { op: "log.add", date: "2026-12-15", food_id: "4851722", serving_id: "4720613" },
        { op: "log.add", date: "2026-12-15", food_id: "4851722", serving_id: "4720613", name: "Chicken sandwich", kcal: 420 },
      ])
      expect((search.items as Record<string, unknown>[]).some((item) => item.src === "fatsecret")).toBe(false)
      expect(search.attribution).toBeUndefined()
      expect(bare.ok).toBe(false)
      expect(bare.error).toMatch(/switched off/)
      expect(await row(withNumbers.id as string)).toMatchObject({ calories: 420, fatsecretFoodId: null })
    } finally {
      vi.stubEnv("FATSECRET_SEARCH", "")
    }
  })
})
