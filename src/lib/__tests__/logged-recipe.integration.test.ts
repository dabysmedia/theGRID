import { afterAll, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

// A recipe logged as one food: the row keeps its ingredients, totals them on
// the server, leaves picks alone, survives a move, lets go on an edit, and
// follows a FatSecret refresh. FatSecret is faked. Opt in with a scratch DB:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && LOGGED_RECIPE_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.LOGGED_RECIPE_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

const fake = vi.hoisted(() => ({ calories: 100 }))

vi.mock("@/lib/fatsecret/client", () => ({
  getFatSecretFood: async (foodId: string) => ({
    fetchedAt: new Date(),
    food: {
      food_id: foodId,
      food_name: "Jasmine Rice",
      food_type: "Generic",
      servings: { serving: { serving_id: "456", serving_description: "1 cup", calories: String(fake.calories), protein: "4", carbohydrate: "45", fat: "0.5" } },
    },
  }),
  sweepFatSecretCaches: () => {},
}))
vi.mock("@/lib/fatsecret/config", async (original) => ({
  ...(await original<typeof import("@/lib/fatsecret/config")>()),
  isFatSecretRefreshEnabled: () => true,
}))

type Row = {
  id: string
  description: string | null
  calories: number
  protein: number | null
  recipeId: string | null
  fatsecretFoodId: string | null
  mealSlot: string
  ingredients: Array<{ name: string; calories: number; fatsecretFoodId: string | null; fatsecretServings: number | null }>
}

it.skipIf(!enabled)("logs a recipe as one food that keeps its ingredients", async () => {
  const { prisma } = await import("@/lib/prisma")
  const route = await import("@/app/api/calories/route")
  const frequent = await import("@/app/api/calories/frequent/route")
  const { refreshFatSecretRows } = await import("@/lib/fatsecret/refresh")
  const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

  const user = await prisma.user.create({ data: { name: "Cook", timeZone: "UTC" } })
  const cookie = USER_SESSION_COOKIE + "=" + (await createUserSession(user.id)).token
  const call = async (handler: (req: NextRequest) => Promise<Response>, method: string, path: string, body?: unknown) => {
    const res = await handler(
      new NextRequest(`http://0.0.0.0:8080${path}`, {
        method,
        headers: { cookie, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
    return { status: res.status, body: (await res.json()) as unknown }
  }

  const bowl = {
    date: "2026-12-15",
    mealSlot: "morning",
    description: "Rice bowl",
    // The client's numbers are ignored: the server adds the ingredients up.
    calories: 9999,
    recipeId: "recipe-1",
    portionAmount: 1,
    portionUnit: "serving",
    ingredients: [
      { name: "Rice", calories: 1, portionAmount: 2, portionUnit: "serving", fatsecretFoodId: "123", fatsecretServingId: "456", fatsecretServings: 2 },
      { name: "Chicken", calories: 165, protein: 31, fat: 3.6, portionAmount: 100, portionUnit: "g" },
    ],
  }
  let res = await call(route.POST, "POST", "/api/calories", { entries: [bowl, { date: "2026-12-15", mealSlot: "morning", description: "Coffee", calories: 5 }] })
  expect(res.status).toBe(201)
  const [logged, coffee] = res.body as Row[]
  expect(logged).toMatchObject({ description: "Rice bowl", calories: 365, protein: 39, recipeId: "recipe-1", fatsecretFoodId: null })
  expect(logged.ingredients.map((item) => [item.name, item.calories, item.fatsecretFoodId, item.fatsecretServings])).toEqual([
    ["Jasmine Rice", 200, "123", 2],
    ["Chicken", 165, null, null],
  ])
  expect(coffee.ingredients).toEqual([])

  // The day's list carries the ingredients.
  res = await call(route.GET, "GET", "/api/calories?date=2026-12-15")
  const day = res.body as Row[]
  expect(day.find((row) => row.id === logged.id)?.ingredients).toHaveLength(2)

  // Picks come from plain foods only.
  res = await call(frequent.GET, "GET", "/api/calories/frequent?slot=morning")
  const names = (res.body as { library: Array<{ name: string }> }).library.map((food) => food.name.toLowerCase())
  expect(names).toContain("coffee")
  expect(names).not.toContain("rice bowl")

  // Moved to another block with the same numbers: still a recipe.
  const move = { ...bowl, id: logged.id, mealSlot: "evening", calories: 365, protein: 39, carbs: 90, fat: 4.6 }
  delete (move as Partial<typeof move>).ingredients
  res = await call(route.PUT, "PUT", "/api/calories", { entries: [move] })
  expect(res.status).toBe(200)
  expect((res.body as Row[])[0]).toMatchObject({ mealSlot: "evening", recipeId: "recipe-1" })
  expect((res.body as Row[])[0].ingredients).toHaveLength(2)

  // Sent again with a changed list: the new list, totalled again.
  res = await call(route.PUT, "PUT", "/api/calories", {
    entries: [{ ...bowl, id: logged.id, ingredients: [{ ...bowl.ingredients[1], portionAmount: 200, calories: 330 }] }],
  })
  expect((res.body as Row[])[0]).toMatchObject({ calories: 330, recipeId: "recipe-1" })
  expect((res.body as Row[])[0].ingredients.map((item) => item.name)).toEqual(["Chicken"])

  // Typed-over numbers without a list (an older client): the row becomes the user's own.
  res = await call(route.PUT, "PUT", "/api/calories", { entries: [{ ...move, calories: 500, ingredients: undefined }] })
  expect((res.body as Row[])[0]).toMatchObject({ calories: 500, recipeId: null })
  expect((res.body as Row[])[0].ingredients).toEqual([])

  // A FatSecret refresh rewrites the ingredient and the row's total follows.
  res = await call(route.POST, "POST", "/api/calories", bowl)
  const second = res.body as Row
  expect(second.calories).toBe(365)
  await prisma.calorieEntryIngredient.updateMany({ where: { entryId: second.id }, data: { nutritionFetchedAt: new Date(0) } })
  fake.calories = 150
  await refreshFatSecretRows()
  const refreshed = await prisma.calorieEntry.findUnique({ where: { id: second.id }, include: { ingredients: true } })
  expect(refreshed?.calories).toBe(465)

  // Deleting the row takes its ingredients with it.
  await call(route.DELETE, "DELETE", `/api/calories?id=${second.id}`)
  expect(await prisma.calorieEntryIngredient.count({ where: { entryId: second.id } })).toBe(0)
})
