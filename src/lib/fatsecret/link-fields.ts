import "server-only"

/**
 * Writing a row that came from FatSecret: the client sends only the link
 * (food_id, serving_id, servings) next to the numbers it showed; the server
 * asks FatSecret itself and stores FatSecret's answer, so a row never holds
 * numbers we cannot re-request. Rows without a link are written exactly as
 * before.
 */
import { getFatSecretFood } from "@/lib/fatsecret/client"
import { nutritionForLink, parseFatSecretLink, type FatSecretLink, type FatSecretNutrition } from "@/lib/fatsecret/map"

export interface FatSecretLinkColumns {
  fatsecretFoodId: string | null
  fatsecretServingId: string | null
  fatsecretServings: number | null
  nutritionFetchedAt: Date | null
}

export const NO_FATSECRET_LINK: FatSecretLinkColumns = {
  fatsecretFoodId: null,
  fatsecretServingId: null,
  fatsecretServings: null,
  nutritionFetchedAt: null,
}

export interface ResolvedFatSecretLink {
  columns: FatSecretLinkColumns
  /** FatSecret's current values, or null when it could not be asked (then the client's numbers stand in until the refresh). */
  nutrition: FatSecretNutrition | null
}

/**
 * The link in a request body, resolved against FatSecret. Null when the body
 * has no (valid) link. When FatSecret cannot be reached the link is still kept
 * with `nutritionFetchedAt` null, so the next refresh replaces the client's
 * numbers within the hour.
 */
export async function resolveFatSecretLinkFromBody(body: Record<string, unknown>): Promise<ResolvedFatSecretLink | null> {
  const link = parseFatSecretLink(body)
  if (!link) return null
  return resolveFatSecretLink(link)
}

export async function resolveFatSecretLink(link: FatSecretLink): Promise<ResolvedFatSecretLink | null> {
  const columns: FatSecretLinkColumns = {
    fatsecretFoodId: link.foodId,
    fatsecretServingId: link.servingId,
    fatsecretServings: link.servings,
    nutritionFetchedAt: null,
  }
  try {
    const { food, fetchedAt } = await getFatSecretFood(link.foodId)
    if (!food) return null // removed from FatSecret: save as the user's own numbers
    const nutrition = nutritionForLink(food, link)
    if (!nutrition) return null
    return { columns: { ...columns, nutritionFetchedAt: fetchedAt }, nutrition }
  } catch (err) {
    console.warn("[fatsecret] could not resolve a logged food now; the refresh will:", (err as Error).message)
    return { columns, nutrition: null }
  }
}

type NutritionShape = {
  description?: string | null
  name?: string | null
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
}

/**
 * An edit that sends no link keeps the row's link only when the name and
 * numbers are unchanged (the edit moved the food, changed a photo, …). If the
 * user typed their own numbers or name, the row becomes theirs and the link
 * is dropped.
 */
export function keepLinkOnEdit(existing: Partial<FatSecretLinkColumns> & NutritionShape, next: NutritionShape): boolean {
  if (!existing.fatsecretFoodId) return false
  const same = (a: number | null | undefined, b: number | null | undefined) =>
    (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.05)
  const label = (row: NutritionShape) => (row.description ?? row.name ?? "").trim()
  return (
    label(existing) === label(next) &&
    same(existing.calories, next.calories) &&
    same(existing.protein, next.protein) &&
    same(existing.carbs, next.carbs) &&
    same(existing.fat, next.fat)
  )
}
