import "server-only"

/**
 * FatSecret's terms: anything except food_id / serving_id must be removed or
 * replaced by re-requesting it within 24 hours. Rows that came from FatSecret
 * (logged foods, saved foods, recipe ingredients, the ingredients of a recipe
 * logged as one food) keep their name and
 * nutrition as a cache; this job re-requests every food whose cache is older
 * than 20 hours and rewrites those rows. One call per food covers every row
 * and serving of it. Runs hourly in production (scheduler.ts).
 *
 * A food FatSecret no longer has (or whose serving is gone) is unlinked: the
 * row stays in the user's history with the numbers it had, as their own entry,
 * and the job logs it.
 */
import { prisma } from "@/lib/prisma"
import { getFatSecretFood, sweepFatSecretCaches } from "@/lib/fatsecret/client"
import { isFatSecretRefreshEnabled } from "@/lib/fatsecret/config"
import { nutritionForLink, type FatSecretFood } from "@/lib/fatsecret/map"
import { recipeNutritionTotals } from "@/lib/calories/recipes"

export const REFRESH_AFTER_MS = 20 * 60 * 60 * 1000

type LinkedRow = { id: string; fatsecretServingId: string | null; fatsecretServings: number | null }

const LINK_SELECT = { id: true, fatsecretFoodId: true, fatsecretServingId: true, fatsecretServings: true } as const

export interface RefreshResult {
  skipped?: string
  foods: number
  rows: number
  unlinked: number
  failedFoods: number
}

function staleWhere(cutoff: Date) {
  return {
    fatsecretFoodId: { not: null },
    OR: [{ nutritionFetchedAt: null }, { nutritionFetchedAt: { lt: cutoff } }],
  }
}

/** Food ids with at least one stale row, oldest first is not needed: every run takes them all up to `maxFoods`. */
async function staleFoodIds(cutoff: Date, maxFoods: number): Promise<string[]> {
  const where = staleWhere(cutoff)
  const [entries, saved, ingredients, entryIngredients] = await Promise.all([
    prisma.calorieEntry.findMany({ where, select: { fatsecretFoodId: true }, distinct: ["fatsecretFoodId"], take: maxFoods }),
    prisma.savedMeal.findMany({ where, select: { fatsecretFoodId: true }, distinct: ["fatsecretFoodId"], take: maxFoods }),
    prisma.recipeIngredient.findMany({ where, select: { fatsecretFoodId: true }, distinct: ["fatsecretFoodId"], take: maxFoods }),
    prisma.calorieEntryIngredient.findMany({ where, select: { fatsecretFoodId: true }, distinct: ["fatsecretFoodId"], take: maxFoods }),
  ])
  const ids = new Set<string>()
  for (const row of [...entries, ...saved, ...ingredients, ...entryIngredients]) if (row.fatsecretFoodId) ids.add(row.fatsecretFoodId)
  return [...ids].slice(0, maxFoods)
}

const UNLINK = { fatsecretFoodId: null, fatsecretServingId: null, fatsecretServings: null, nutritionFetchedAt: null }

/** Rewrites every stale row of one food from a fresh FatSecret payload. Returns [rows rewritten, rows unlinked]. */
async function applyFood(
  foodId: string,
  food: FatSecretFood | null,
  fetchedAt: Date,
  cutoff: Date,
): Promise<[number, number, Set<string>, Set<string>]> {
  const where = { ...staleWhere(cutoff), fatsecretFoodId: foodId }
  const [entries, saved, ingredients, entryIngredients] = await Promise.all([
    prisma.calorieEntry.findMany({ where, select: LINK_SELECT }),
    prisma.savedMeal.findMany({ where, select: LINK_SELECT }),
    prisma.recipeIngredient.findMany({ where, select: { ...LINK_SELECT, recipeId: true } }),
    prisma.calorieEntryIngredient.findMany({ where, select: { ...LINK_SELECT, entryId: true } }),
  ])
  let rows = 0
  let unlinked = 0
  const recipes = new Set<string>()
  const loggedRecipes = new Set<string>()

  const valuesFor = (row: LinkedRow) =>
    food && row.fatsecretServingId && row.fatsecretServings
      ? nutritionForLink(food, { servingId: row.fatsecretServingId, servings: row.fatsecretServings })
      : null

  const writes = []
  for (const row of entries) {
    const n = valuesFor(row)
    if (!n) {
      unlinked += 1
      writes.push(prisma.calorieEntry.update({ where: { id: row.id }, data: UNLINK }))
      continue
    }
    rows += 1
    writes.push(
      prisma.calorieEntry.update({
        where: { id: row.id },
        data: { description: n.description, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, nutritionFetchedAt: fetchedAt },
      }),
    )
  }
  for (const row of saved) {
    const n = valuesFor(row)
    if (!n) {
      unlinked += 1
      writes.push(prisma.savedMeal.update({ where: { id: row.id }, data: UNLINK }))
      continue
    }
    rows += 1
    writes.push(
      prisma.savedMeal.update({
        where: { id: row.id },
        data: {
          name: n.description,
          calories: n.calories,
          protein: n.protein,
          carbs: n.carbs,
          fat: n.fat,
          servingWeightG: n.servingWeightG,
          nutritionFetchedAt: fetchedAt,
        },
      }),
    )
  }
  for (const row of ingredients) {
    recipes.add(row.recipeId)
    const n = valuesFor(row)
    if (!n) {
      unlinked += 1
      writes.push(prisma.recipeIngredient.update({ where: { id: row.id }, data: UNLINK }))
      continue
    }
    rows += 1
    writes.push(
      prisma.recipeIngredient.update({
        where: { id: row.id },
        data: { name: n.description, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, nutritionFetchedAt: fetchedAt },
      }),
    )
  }
  for (const row of entryIngredients) {
    loggedRecipes.add(row.entryId)
    const n = valuesFor(row)
    if (!n) {
      unlinked += 1
      writes.push(prisma.calorieEntryIngredient.update({ where: { id: row.id }, data: UNLINK }))
      continue
    }
    rows += 1
    writes.push(
      prisma.calorieEntryIngredient.update({
        where: { id: row.id },
        data: { name: n.description, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, nutritionFetchedAt: fetchedAt },
      }),
    )
  }
  if (writes.length > 0) await prisma.$transaction(writes)
  if (unlinked > 0) console.warn(`[fatsecret refresh] food ${foodId}: ${unlinked} row(s) unlinked (food or serving no longer on FatSecret)`)
  return [rows, unlinked, recipes, loggedRecipes]
}

/** A recipe's totals follow its ingredients after they were refreshed. */
async function retotalRecipes(recipeIds: Set<string>) {
  for (const id of recipeIds) {
    const ingredients = await prisma.recipeIngredient.findMany({
      where: { recipeId: id },
      select: { name: true, calories: true, protein: true, carbs: true, fat: true, portionAmount: true, portionUnit: true, imageUrl: true },
    })
    if (ingredients.length === 0) continue
    const totals = recipeNutritionTotals(
      ingredients.map((item) => ({ ...item, portionUnit: "serving" as const })),
    )
    await prisma.recipe.update({ where: { id }, data: totals })
  }
}

/** A recipe logged as one food: its row's numbers follow its ingredients after they were refreshed. */
async function retotalLoggedRecipes(entryIds: Set<string>) {
  for (const id of entryIds) {
    const ingredients = await prisma.calorieEntryIngredient.findMany({
      where: { entryId: id },
      select: { name: true, calories: true, protein: true, carbs: true, fat: true, portionAmount: true, portionUnit: true, imageUrl: true },
    })
    if (ingredients.length === 0) continue
    const totals = recipeNutritionTotals(
      ingredients.map((item) => ({ ...item, portionUnit: "serving" as const })),
    )
    await prisma.calorieEntry.update({ where: { id }, data: totals })
  }
}

export async function refreshFatSecretRows(
  options: { now?: Date; maxFoods?: number } = {},
): Promise<RefreshResult> {
  const result: RefreshResult = { foods: 0, rows: 0, unlinked: 0, failedFoods: 0 }
  if (!isFatSecretRefreshEnabled()) return { ...result, skipped: "FatSecret refresh is off" }
  sweepFatSecretCaches()

  const now = options.now ?? new Date()
  const cutoff = new Date(now.getTime() - REFRESH_AFTER_MS)
  const foodIds = await staleFoodIds(cutoff, options.maxFoods ?? 400)
  const recipes = new Set<string>()
  const loggedRecipes = new Set<string>()

  for (const foodId of foodIds) {
    let fresh: Awaited<ReturnType<typeof getFatSecretFood>>
    try {
      fresh = await getFatSecretFood(foodId, "refresh")
    } catch (err) {
      // Out of budget, paused or FatSecret down: stop here, the next run picks up the rest.
      result.failedFoods += foodIds.length - result.foods
      console.warn(`[fatsecret refresh] stopped after ${result.foods} food(s):`, (err as Error).message)
      break
    }
    const [rows, unlinked, touched, touchedLogged] = await applyFood(foodId, fresh.food, fresh.fetchedAt, cutoff)
    for (const id of touched) recipes.add(id)
    for (const id of touchedLogged) loggedRecipes.add(id)
    result.foods += 1
    result.rows += rows
    result.unlinked += unlinked
  }
  await retotalRecipes(recipes)
  await retotalLoggedRecipes(loggedRecipes)
  return result
}

/** How many linked rows are older than 24 hours: the probe and logs watch this stay at 0. */
export async function countOverdueFatSecretRows(now = new Date()): Promise<number> {
  const where = staleWhere(new Date(now.getTime() - 24 * 60 * 60 * 1000))
  const [a, b, c, d] = await Promise.all([
    prisma.calorieEntry.count({ where }),
    prisma.savedMeal.count({ where }),
    prisma.recipeIngredient.count({ where }),
    prisma.calorieEntryIngredient.count({ where }),
  ])
  return a + b + c + d
}
