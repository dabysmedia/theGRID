/**
 * A recipe as one food in the meal being built: its ingredients ride along
 * with the item (amounts for one of it; the item's quantity multiplies them),
 * so the log keeps what went into it and FatSecret's ingredients stay
 * re-requestable. The server totals them again when it saves (see
 * /api/calories), so these numbers are what the screen shows until then.
 */
import {
  draftMealItemTotals,
  fatsecretRefOfRow,
  fatsecretRequestFields,
  type DraftMealItem,
  type FatSecretRef,
} from "@/lib/calories/log-food"
import { isFoodMeasurementUnit, type FoodMeasurementUnit } from "@/lib/calories/measurements"

/** One ingredient, at the amount it goes in at. */
export interface DraftIngredient {
  name: string
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  portionAmount: number
  portionUnit: FoodMeasurementUnit
  imageUrl: string | null
  fatsecret?: FatSecretRef
}

/** A stored ingredient row (a recipe's, or a logged recipe's). */
export type IngredientRow = {
  name: string
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  portionAmount: number | null
  portionUnit: string | null
  imageUrl: string | null
  fatsecretFoodId?: string | null
  fatsecretServingId?: string | null
  fatsecretServings?: number | null
}

const round1 = (value: number) => Math.round(value * 10) / 10
const roundAmount = (value: number) => Math.round(value * 10000) / 10000

export function draftIngredientOfRow(row: IngredientRow): DraftIngredient {
  return {
    name: row.name,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    portionAmount: row.portionAmount && row.portionAmount > 0 ? row.portionAmount : 1,
    portionUnit: isFoodMeasurementUnit(row.portionUnit) ? row.portionUnit : "serving",
    imageUrl: row.imageUrl,
    fatsecret: fatsecretRefOfRow(row),
  }
}

/** The same ingredient, `factor` times as much (its FatSecret servings too). */
export function scaleIngredient(item: DraftIngredient, factor: number): DraftIngredient {
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return item
  const macro = (value: number | null) => (value == null ? null : round1(value * factor))
  return {
    ...item,
    calories: Math.round(item.calories * factor),
    protein: macro(item.protein),
    carbs: macro(item.carbs),
    fat: macro(item.fat),
    portionAmount: roundAmount(item.portionAmount * factor),
    fatsecret: item.fatsecret
      ? { ...item.fatsecret, servings: Math.round(item.fatsecret.servings * factor * 1000) / 1000 }
      : undefined,
  }
}

/** The ingredient at a new amount, in the unit it is measured in. */
export function withIngredientAmount(item: DraftIngredient, amount: number): DraftIngredient {
  if (!Number.isFinite(amount) || amount <= 0 || item.portionAmount <= 0) return item
  return { ...scaleIngredient(item, amount / item.portionAmount), portionAmount: roundAmount(amount) }
}

/**
 * What the ingredients come to, as the server adds them up: whole calories
 * per ingredient, a missing macro counted as none. Macros are null only when
 * no ingredient has that macro at all.
 */
export function ingredientTotals(items: DraftIngredient[]) {
  const sum = (pick: (item: DraftIngredient) => number | null) =>
    items.some((item) => pick(item) != null)
      ? round1(items.reduce((total, item) => total + (pick(item) ?? 0), 0))
      : null
  return {
    calories: items.reduce((total, item) => total + Math.round(item.calories), 0),
    protein: sum((item) => item.protein),
    carbs: sum((item) => item.carbs),
    fat: sum((item) => item.fat),
  }
}

/** The ingredient as a request sends it, for `quantity` of the item it belongs to. */
export function ingredientRequestFields(item: DraftIngredient, quantity = 1) {
  const scaled = scaleIngredient(item, quantity > 0 ? quantity : 1)
  return {
    name: scaled.name.trim() || "Ingredient",
    calories: Math.round(scaled.calories),
    protein: scaled.protein,
    carbs: scaled.carbs,
    fat: scaled.fat,
    portionAmount: scaled.portionAmount,
    portionUnit: scaled.portionUnit,
    imageUrl: scaled.imageUrl,
    ...fatsecretRequestFields(item.fatsecret, quantity),
  }
}

/**
 * A food from the meal tray's world as ingredients: one ingredient for an
 * ordinary food (its numbers and amount for its quantity), or a recipe's own
 * ingredients, scaled, so a recipe put into a recipe keeps its FatSecret links.
 */
export function ingredientsOfDraft(item: DraftMealItem): DraftIngredient[] {
  const quantity = item.quantity > 0 ? item.quantity : 1
  if (item.ingredients && item.ingredients.length > 0) {
    return item.ingredients.map((ingredient) => scaleIngredient(ingredient, quantity))
  }
  const totals = draftMealItemTotals(item)
  const amount = item.portionAmount && item.portionAmount > 0 ? item.portionAmount : 1
  return [
    {
      name: item.description?.trim() || "Ingredient",
      calories: totals.calories,
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
      portionAmount: roundAmount(amount * quantity),
      portionUnit: isFoodMeasurementUnit(item.portionUnit) ? item.portionUnit : "serving",
      imageUrl: item.imageUrl ?? null,
      fatsecret: item.fatsecret
        ? { ...item.fatsecret, servings: Math.round(item.fatsecret.servings * quantity * 1000) / 1000 }
        : undefined,
    },
  ]
}

/** Same ingredients, same amounts: an edited recipe that ends up as it was is not a change. */
export function sameIngredients(left: DraftIngredient[], right: DraftIngredient[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => {
    const other = right[index]
    return (
      item.name === other.name &&
      item.portionUnit === other.portionUnit &&
      Math.abs(item.portionAmount - other.portionAmount) < 0.0001 &&
      Math.round(item.calories) === Math.round(other.calories) &&
      item.fatsecret?.foodId === other.fatsecret?.foodId &&
      item.fatsecret?.servingId === other.fatsecret?.servingId
    )
  })
}
