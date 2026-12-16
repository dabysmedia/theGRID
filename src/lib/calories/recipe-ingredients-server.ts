import "server-only"

/**
 * Ingredient lists as the server writes them: a saved recipe's
 * (RecipeIngredient) and a recipe logged as one food (CalorieEntryIngredient).
 * Ingredients that came from FatSecret keep their ids; their names and numbers
 * are FatSecret's own answer, and the hourly refresh re-requests them and the
 * totals with them (src/lib/fatsecret/refresh.ts).
 */
import { normalizeFoodImageUrl } from "@/lib/calories/food-image"
import { parseRecipeIngredients, recipeNutritionTotals, type RecipeIngredientInput } from "@/lib/calories/recipes"
import { resolveFatSecretLinkFromBody, type FatSecretLinkColumns } from "@/lib/fatsecret/link-fields"

export type IngredientData = RecipeIngredientInput & Partial<FatSecretLinkColumns>

/** Each parsed ingredient with FatSecret's values in place of the client's, where it carries a link. */
export async function withFatSecretIngredients(items: RecipeIngredientInput[], raw: unknown): Promise<IngredientData[]> {
  const rawItems = Array.isArray(raw) ? raw : []
  return Promise.all(
    items.map(async (item, index) => {
      const source = rawItems[index]
      if (!source || typeof source !== "object") return item
      const link = await resolveFatSecretLinkFromBody(source as Record<string, unknown>)
      if (!link) return item
      const n = link.nutrition
      return {
        ...item,
        ...(n ? { name: n.description, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat } : {}),
        ...link.columns,
      }
    }),
  )
}

/** Rows to create, in the order given. */
export function ingredientCreateData(items: IngredientData[]) {
  return items.map((item, sortOrder) => ({
    ...item,
    imageUrl: normalizeFoodImageUrl(item.imageUrl),
    sortOrder,
  }))
}

/**
 * A request's ingredient list, resolved: `undefined` when the body has none,
 * `null` when it has one that is not valid.
 */
export async function parseIngredientList(
  raw: unknown,
): Promise<{ items: IngredientData[]; totals: ReturnType<typeof recipeNutritionTotals> } | null | undefined> {
  if (raw === undefined || raw === null) return undefined
  const parsed = parseRecipeIngredients(raw)
  if (!parsed) return null
  const items = await withFatSecretIngredients(parsed, raw)
  return { items, totals: recipeNutritionTotals(items) }
}
