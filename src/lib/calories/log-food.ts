import type { MealSlot } from "@/lib/calories/meal-slots"

/**
 * A food that came from FatSecret. Its terms let a row keep only these ids, so
 * every copy of the food (meal tray, log, library, recipe) carries the ref and
 * sends it back; the server then takes the name and numbers from FatSecret.
 * `servings` is how many FatSecret servings one unit of the item holds.
 */
export interface FatSecretRef {
  foodId: string
  servingId: string
  servings: number
}

type FatSecretRow = {
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
}

/** The ref of a stored row (log entry, saved food, recipe ingredient, suggestion), scaled by a portion. */
export function fatsecretRefOfRow(row: FatSecretRow, multiplier = 1): FatSecretRef | undefined {
  if (!row.fatsecretFoodId || !row.fatsecretServingId || !row.fatsecretServings) return undefined
  const servings = Math.round(row.fatsecretServings * multiplier * 1000) / 1000
  return servings > 0 ? { foodId: row.fatsecretFoodId, servingId: row.fatsecretServingId, servings } : undefined
}

/** The ref of a search result, at a portion of its shown serving. */
export function fatsecretRefOfFood(
  food: { source?: string; fatsecret_food_id?: string; fatsecret_serving_id?: string },
  multiplier = 1,
): FatSecretRef | undefined {
  if (food.source !== "fatsecret" || !food.fatsecret_food_id || !food.fatsecret_serving_id) return undefined
  return fatsecretRefOfRow(
    { fatsecretFoodId: food.fatsecret_food_id, fatsecretServingId: food.fatsecret_serving_id, fatsecretServings: 1 },
    multiplier,
  )
}

/** Request fields for a ref (empty without one), for `quantity` units of the item. */
export function fatsecretRequestFields(ref: FatSecretRef | undefined, quantity = 1) {
  if (!ref) return {}
  const q = quantity > 0 ? quantity : 1
  return {
    fatsecretFoodId: ref.foodId,
    fatsecretServingId: ref.servingId,
    fatsecretServings: Math.round(ref.servings * q * 1000) / 1000,
  }
}

export interface CalorieEntry {
  id: string
  date: string
  /** Legacy meal name, still written by the API for downstream readers. */
  mealType: string
  /** Timeline block; null on rows logged before the timeline shipped. */
  mealSlot?: string | null
  /** Server timestamp — places legacy rows that have no `mealSlot`. */
  createdAt?: string | null
  description: string | null
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  imageUrl: string | null
  portionAmount: number | null
  portionUnit: string | null
  /** Typed in Quick add and not saved to the library. */
  oneOff?: boolean
  /** FatSecret link (ids only, see src/lib/fatsecret). The name and numbers are refreshed by the server. */
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
  /** A recipe logged as one food: the recipe it came from (it may have changed since). */
  recipeId?: string | null
  /** A recipe logged as one food: its ingredients as they were logged; the row's numbers are their sum. */
  ingredients?: RecipeIngredient[]
}

export interface SavedMeal {
  id: string
  name: string
  /** Single tag or comma-separated tags (breakfast, lunch, …) */
  mealType: string
  foodCategory: import("@/lib/calories/saved-food-category").SavedFoodCategory
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  imageUrl: string | null
  servingAmount: number
  servingUnit: import("@/lib/calories/measurements").FoodMeasurementUnit
  servingWeightG: number | null
  useCount: number
  /** FatSecret link (ids only, see src/lib/fatsecret). The name and numbers are refreshed by the server. */
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
}

export interface RecipeIngredient {
  id: string
  name: string
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  portionAmount: number
  portionUnit: import("@/lib/calories/measurements").FoodMeasurementUnit
  imageUrl: string | null
  sortOrder: number
  /** FatSecret link (ids only, see src/lib/fatsecret). The name and numbers are refreshed by the server. */
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
}

export interface Recipe {
  id: string
  name: string
  mealType: string
  imageUrl: string | null
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  useCount: number
  ingredients: RecipeIngredient[]
}

export interface DraftMealItem {
  id: string
  /** Existing calorie-log row when this draft is editing a posted meal. */
  entryId?: string
  /** Timeline block this draft posts into. */
  mealSlot: MealSlot
  description: string | null
  /** Number of servings / units (default 1). */
  quantity: number
  unitCalories: number
  unitProtein: number | null
  unitCarbs: number | null
  unitFat: number | null
  imageUrl?: string | null
  savedMealId?: string
  recipeId?: string
  portionAmount?: number
  portionUnit?: import("@/lib/calories/measurements").FoodMeasurementUnit
  /** True when this row should not become a reusable library food. */
  oneOff?: boolean
  /** Set when the food came from FatSecret: sent back so the row keeps only ids. */
  fatsecret?: FatSecretRef
  /**
   * A recipe added as one food: what is in it, for one of the item (its
   * quantity multiplies them). The item's unit numbers are their sum.
   */
  ingredients?: import("@/lib/calories/recipe-draft").DraftIngredient[]
}

export function draftMealItemTotals(item: DraftMealItem) {
  const q = item.quantity > 0 ? item.quantity : 1
  const roundMacro = (v: number) => Math.round(v * 10) / 10
  return {
    calories: Math.round(item.unitCalories * q),
    protein: item.unitProtein != null ? roundMacro(item.unitProtein * q) : null,
    carbs: item.unitCarbs != null ? roundMacro(item.unitCarbs * q) : null,
    fat: item.unitFat != null ? roundMacro(item.unitFat * q) : null,
  }
}

export type PendingSavedMealDelete = { id: string; name: string }

export const mealTypes = ["breakfast", "lunch", "dinner", "snack"] as const
const mealTypeSet = new Set<string>(mealTypes)

export function savedMealTagList(meal: Pick<SavedMeal, "mealType">): string[] {
  if (!meal.mealType?.trim()) return []
  return [
    ...new Set(
      meal.mealType
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter((t) => mealTypeSet.has(t))
    ),
  ]
}
