/**
 * FatSecret payloads → theGRID's food search item, and the nutrition of a
 * stored link (food_id + serving_id + servings).
 *
 * FatSecret's terms let us keep only `food_id` and `serving_id` for good;
 * names and nutrition must be re-requested within 24 hours. So everything
 * here works from a fresh payload, and `FatSecretLink` is the only thing a
 * row ever needs to remember.
 */
import type { FoodSearchItem } from "@/lib/calories/open-food-facts"

/** One serving as FatSecret returns it. Numbers arrive as strings. */
export interface FatSecretServing {
  serving_id?: unknown
  serving_description?: unknown
  metric_serving_amount?: unknown
  metric_serving_unit?: unknown
  number_of_units?: unknown
  measurement_description?: unknown
  is_default?: unknown
  calories?: unknown
  carbohydrate?: unknown
  protein?: unknown
  fat?: unknown
}

export interface FatSecretFood {
  food_id?: unknown
  food_name?: unknown
  food_type?: unknown
  brand_name?: unknown
  servings?: { serving?: FatSecretServing | FatSecretServing[] } | null
}

/** What a row stores: ids FatSecret allows us to keep, and how much was eaten. */
export interface FatSecretLink {
  foodId: string
  servingId: string
  /** Number of that serving eaten (1 = one serving as FatSecret describes it). */
  servings: number
}

export interface FatSecretNutrition {
  /** "Name (Brand)", the same shape the log screens give every database food. */
  description: string
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  /** Weight of one of the servings eaten, when FatSecret gives one in grams or ounces. */
  servingWeightG: number | null
}

/** A FatSecret food in search results also says which of its servings it shows. */
export type FatSecretSearchItem = FoodSearchItem & {
  source: "fatsecret"
  fatsecret_food_id: string
  fatsecret_serving_id: string
}

const ID = /^\d{1,20}$/

export function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function num(value: unknown): number | null {
  const raw = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN
  return Number.isFinite(raw) ? raw : null
}

function round1(value: number | null): number | null {
  return value == null ? null : Math.round(value * 10) / 10
}

export function isFatSecretId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value)
}

export function foodIdOf(food: FatSecretFood): string | null {
  const id = text(food.food_id)
  return id && ID.test(id) ? id : null
}

/**
 * Servings a row can point at. Brand foods also carry standardised servings
 * (100 g, 1 oz) with `serving_id` 0, which are not unique, so they are left out.
 */
export function usableServings(food: FatSecretFood): FatSecretServing[] {
  return asArray(food.servings?.serving).filter((serving) => {
    const id = text(serving.serving_id)
    return id != null && ID.test(id) && id !== "0" && num(serving.calories) != null
  })
}

/** The serving a row points at, or the food's default one (then its first) when no id is given. */
export function pickServing(food: FatSecretFood, servingId?: string | null): FatSecretServing | null {
  const servings = usableServings(food)
  if (servingId) return servings.find((serving) => text(serving.serving_id) === servingId) ?? null
  return servings.find((serving) => text(serving.is_default) === "1") ?? servings[0] ?? null
}

/** Grams in one serving, when FatSecret states it in a weight unit. */
export function servingWeightG(serving: FatSecretServing): number | null {
  const amount = num(serving.metric_serving_amount)
  if (amount == null || amount <= 0) return null
  const unit = text(serving.metric_serving_unit)?.toLowerCase()
  if (unit === "g") return round1(amount)
  if (unit === "oz") return round1(amount * 28.3495)
  return null
}

export function describeFatSecretFood(food: FatSecretFood): string | null {
  const name = text(food.food_name)
  if (!name) return null
  const brand = text(food.brand_name)
  return brand ? `${name} (${brand})` : name
}

/** A food as one search result, shown at its default serving. */
export function mapFatSecretFood(food: FatSecretFood): FatSecretSearchItem | null {
  const foodId = foodIdOf(food)
  const name = text(food.food_name)
  const serving = pickServing(food)
  if (!foodId || !name || !serving) return null
  const servingId = text(serving.serving_id)!
  const calories = num(serving.calories)
  if (calories == null) return null

  return {
    food_id: `fs:${foodId}`,
    food_name: name,
    brand_name: text(food.brand_name),
    food_type: text(food.food_type) === "Brand" ? "Brand food" : "Generic food",
    serving_description: text(serving.serving_description),
    serving_size_g: servingWeightG(serving),
    calories: round1(calories),
    protein: round1(num(serving.protein)),
    carbs: round1(num(serving.carbohydrate)),
    fat: round1(num(serving.fat)),
    image_url: null,
    source: "fatsecret",
    fatsecret_food_id: foodId,
    fatsecret_serving_id: servingId,
  }
}

export function mapFatSecretFoods(foods: FatSecretFood[]): FatSecretSearchItem[] {
  const seen = new Set<string>()
  const out: FatSecretSearchItem[] = []
  for (const food of foods) {
    const item = mapFatSecretFood(food)
    if (!item || seen.has(item.food_id)) continue
    seen.add(item.food_id)
    out.push(item)
  }
  return out
}

/** Nutrition of `servings` of one serving of a fresh food payload; null when the serving is gone. */
export function nutritionForLink(food: FatSecretFood, link: Pick<FatSecretLink, "servingId" | "servings">): FatSecretNutrition | null {
  const serving = pickServing(food, link.servingId)
  const description = describeFatSecretFood(food)
  const calories = serving ? num(serving.calories) : null
  if (!serving || !description || calories == null) return null
  const scale = (value: unknown) => {
    const n = num(value)
    return n == null ? null : round1(n * link.servings)
  }
  return {
    description,
    calories: Math.round(calories * link.servings),
    protein: scale(serving.protein),
    carbs: scale(serving.carbohydrate),
    fat: scale(serving.fat),
    servingWeightG: servingWeightG(serving),
  }
}

/** Upper bound on servings in one row; a typo should not log 10,000 servings. */
export const MAX_FATSECRET_SERVINGS = 100

/**
 * The link fields a client sent with a food (`fatsecretFoodId`,
 * `fatsecretServingId`, `fatsecretServings`), or null when they are absent or
 * malformed. A malformed link is ignored, not an error: the row is then saved
 * as the user's own numbers, exactly as before FatSecret.
 */
export function parseFatSecretLink(body: Record<string, unknown>): FatSecretLink | null {
  const foodId = text(body.fatsecretFoodId)
  const servingId = text(body.fatsecretServingId)
  const servings = num(body.fatsecretServings)
  if (!foodId || !servingId || !ID.test(foodId) || !ID.test(servingId) || servingId === "0") return null
  if (servings == null || servings <= 0 || servings > MAX_FATSECRET_SERVINGS) return null
  return { foodId, servingId, servings: Math.round(servings * 1000) / 1000 }
}
