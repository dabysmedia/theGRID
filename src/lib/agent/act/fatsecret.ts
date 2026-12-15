import "server-only"

/**
 * FatSecret foods through the agent API, under the same rules as the app:
 * a row keeps only food_id, serving_id and how many servings; the server asks
 * FatSecret for the name and numbers when it writes the row, and the hourly
 * refresh (src/lib/fatsecret/refresh.ts) re-asks before they are 24 hours old.
 * Numbers an agent sends next to the ids are only a stand-in for when
 * FatSecret can't answer right now.
 */
import { ActError, num, str } from "@/lib/agent/act/parse"
import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { getFatSecretFood } from "@/lib/fatsecret/client"
import { isFatSecretEnabled } from "@/lib/fatsecret/config"
import {
  NO_FATSECRET_LINK,
  resolveFatSecretLink,
  type FatSecretLinkColumns,
} from "@/lib/fatsecret/link-fields"
import { MAX_FATSECRET_SERVINGS, pickServing, servingWeightG } from "@/lib/fatsecret/map"

export { FATSECRET_ATTRIBUTION }

const ID = /^\d{1,20}$/
const OZ_IN_G = 28.3495

export interface AgentFatSecretRef {
  foodId: string
  servingId: string
}

/** A FatSecret-linked row in the shape the agent sees (null fields dropped by pick). */
export function fatSecretFieldsOf(row: {
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
}): Record<string, unknown> {
  if (!row.fatsecretFoodId) return {}
  return {
    src: "fatsecret",
    food_id: row.fatsecretFoodId,
    serving_id: row.fatsecretServingId,
    servings: row.fatsecretServings,
  }
}

/** The ref of a stored row, when it has a complete one. */
export function refOfRow(row: {
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
}): (AgentFatSecretRef & { servings: number }) | null {
  if (!row.fatsecretFoodId || !row.fatsecretServingId || !row.fatsecretServings) return null
  return { foodId: row.fatsecretFoodId, servingId: row.fatsecretServingId, servings: row.fatsecretServings }
}

/**
 * food_id + serving_id from a food.search result. Null when the op names no
 * FatSecret food; an error when only one id, or a malformed one, is given.
 * `foodId` (camelCase) stays the id of a saved food, as before.
 */
export function fatSecretRefOf(args: Record<string, unknown>): AgentFatSecretRef | null {
  const foodId = str(args.food_id ?? args.fsId ?? args.fatsecretFoodId)
  const servingId = str(args.serving_id ?? args.fsServing ?? args.fatsecretServingId)
  if (!foodId && !servingId) return null
  if (!foodId || !servingId) {
    throw new ActError("A FatSecret food needs both food_id and serving_id from food.search.")
  }
  if (!ID.test(foodId) || !ID.test(servingId) || servingId === "0") {
    throw new ActError("food_id and serving_id must be the numeric ids food.search returned.")
  }
  return { foodId, servingId }
}

export interface FatSecretPortion {
  /** Servings of the FatSecret serving eaten. */
  servings: number
  /** What the log row shows as its portion. */
  amount: number
  unit: "serving" | "g" | "oz"
}

function roundServings(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function checkServings(servings: number): number {
  const rounded = roundServings(servings)
  if (!Number.isFinite(rounded) || rounded <= 0) throw new ActError("servings must be greater than 0.")
  if (rounded > MAX_FATSECRET_SERVINGS) {
    throw new ActError(`At most ${MAX_FATSECRET_SERVINGS} servings of a FatSecret food in one row.`)
  }
  return rounded
}

async function servingGrams(ref: AgentFatSecretRef): Promise<number> {
  if (!isFatSecretEnabled()) {
    throw new ActError("FatSecret is switched off right now. Pass servings, or log Carlos's own numbers.", 503)
  }
  let food
  try {
    ;({ food } = await getFatSecretFood(ref.foodId))
  } catch {
    throw new ActError("FatSecret is unavailable right now. Pass servings instead of grams, or try again shortly.", 502)
  }
  if (!food) throw new ActError(`FatSecret has no food ${ref.foodId} any more. Search again.`, 404)
  const serving = pickServing(food, ref.servingId)
  if (!serving) throw new ActError(`FatSecret food ${ref.foodId} has no serving ${ref.servingId}. Search again.`, 404)
  const grams = servingWeightG(serving)
  if (grams == null) throw new ActError("That FatSecret serving has no weight in grams. Pass servings instead.")
  return grams
}

/**
 * How much was eaten: `servings` (of the serving food.search showed, default 1),
 * `amt` in servings, or `amt` with unit g or oz when the serving has a weight.
 */
export async function fatSecretPortionOf(
  ref: AgentFatSecretRef,
  args: Record<string, unknown>,
  defaultServings = 1,
): Promise<FatSecretPortion> {
  const amount = num(args.amt ?? args.amount)
  const unitText = str(args.unit ?? args.portionUnit).toLowerCase()
  const unit = unitText === "" || unitText === "servings" ? "serving" : unitText
  if (amount != null) {
    if (amount <= 0) throw new ActError("amt must be greater than 0.")
    if (unit === "g" || unit === "oz") {
      const grams = unit === "g" ? amount : amount * OZ_IN_G
      return { servings: checkServings(grams / (await servingGrams(ref))), amount, unit }
    }
    if (unit !== "serving") {
      throw new ActError("For a FatSecret food pass servings, amt in servings, or amt with unit g or oz.")
    }
    const servings = checkServings(amount)
    return { servings, amount: servings, unit: "serving" }
  }
  const servings = checkServings(num(args.servings ?? args.qty ?? args.scale) ?? defaultServings)
  return { servings, amount: servings, unit: "serving" }
}

export interface AgentNutrition {
  name: string
  kcal: number
  p: number | null
  c: number | null
  f: number | null
}

export interface ResolvedForAgent {
  values: AgentNutrition
  /** Link columns to write: the ids, or NO_FATSECRET_LINK when it ended as the user's own numbers. */
  link: FatSecretLinkColumns
  servingWeightG: number | null
  note?: string
}

/**
 * FatSecret's name and numbers for `servings` of a food. `fallback` is what
 * the agent (or the row being copied) already has; it is used only when
 * FatSecret can't give values, and without it that is an error. `sentKcal` is
 * the kcal the agent sent, to tell it when FatSecret's number differs.
 */
export async function resolveFatSecretForAgent(
  ref: AgentFatSecretRef,
  servings: number,
  fallback: AgentNutrition | null,
  sentKcal: number | null = null,
): Promise<ResolvedForAgent> {
  if (!isFatSecretEnabled()) {
    if (!fallback) {
      throw new ActError("FatSecret is switched off right now. Log Carlos's own numbers (name + kcal) instead.", 503)
    }
    return {
      values: fallback,
      link: NO_FATSECRET_LINK,
      servingWeightG: null,
      note: "FatSecret is switched off, so this was saved as a custom food with the numbers sent.",
    }
  }
  const resolved = await resolveFatSecretLink({ ...ref, servings })
  if (!resolved) {
    if (!fallback) {
      throw new ActError(`FatSecret has no food ${ref.foodId} with serving ${ref.servingId} any more. Search again.`, 404)
    }
    return {
      values: fallback,
      link: NO_FATSECRET_LINK,
      servingWeightG: null,
      note: `FatSecret no longer has food ${ref.foodId}; saved as a custom food with the numbers sent.`,
    }
  }
  const n = resolved.nutrition
  if (!n) {
    if (!fallback) {
      throw new ActError("FatSecret is unavailable right now. Try again shortly, or log Carlos's own numbers.", 502)
    }
    return {
      values: fallback,
      link: resolved.columns,
      servingWeightG: null,
      note: "FatSecret didn't answer; the numbers sent stand in until the hourly refresh replaces them with FatSecret's.",
    }
  }
  const values = { name: n.description, kcal: n.calories, p: n.protein, c: n.carbs, f: n.fat }
  const differs = sentKcal != null && Math.abs(sentKcal - n.calories) > Math.max(10, n.calories * 0.05)
  return {
    values,
    link: resolved.columns,
    servingWeightG: n.servingWeightG,
    ...(differs
      ? {
          note: `Saved FatSecret's ${n.calories} kcal for ${n.description}, not the ${Math.round(sentKcal)} sent. If Carlos's number should win, log.update this id with kcal (it then becomes his custom food).`,
        }
      : {}),
  }
}
