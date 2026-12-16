/**
 * The meal being built on the log-food screen, held above the screen as the
 * web's QuickLogContext holds it: a meal that was not logged yet is still in
 * the tray when the screen is opened again for the same time block. Every
 * opening otherwise starts clean (the screen is remounted per opening).
 */
import { useCallback, useState, type SetStateAction } from "react"

import { isFoodMeasurementUnit } from "@/lib/calories/measurements"
import { fatsecretRefOfRow, type DraftMealItem } from "@/lib/calories/log-food"
import { draftIngredientOfRow } from "@/lib/calories/recipe-draft"

import type { FoodLogRequest } from "~/features/foodlog/types"

type Draft = { session: number; items: DraftMealItem[] }

/** The meal an opening starts with. */
function initialDraft(request: FoodLogRequest, leftover: DraftMealItem[]): DraftMealItem[] {
  // Editing a block: every food in it becomes an editable line.
  if (request.editingMeal) {
    const { mealSlot, entries } = request.editingMeal
    return entries.map((entry): DraftMealItem => {
      const ingredients =
        entry.ingredients && entry.ingredients.length > 0 ? entry.ingredients.map(draftIngredientOfRow) : undefined
      return {
        id: `entry-${entry.id}`,
        entryId: entry.id,
        mealSlot,
        description: entry.description,
        quantity: 1,
        unitCalories: entry.calories,
        unitProtein: entry.protein,
        unitCarbs: entry.carbs,
        unitFat: entry.fat,
        imageUrl: entry.imageUrl,
        portionAmount: entry.portionAmount ?? 1,
        portionUnit: isFoodMeasurementUnit(entry.portionUnit) ? entry.portionUnit : "serving",
        oneOff: entry.oneOff === true,
        fatsecret: fatsecretRefOfRow(entry),
        // A recipe logged whole stays one food, with its ingredients as they were logged.
        ...(ingredients ? { ingredients, recipeId: entry.recipeId ?? undefined } : {}),
      }
    })
  }
  if (request.editingEntry) return []
  // Adding: keep what was gathered for this block and never logged.
  return leftover.filter((item) => !item.entryId && item.mealSlot === request.slot)
}

/** The current opening's meal, and its setter. A new opening (a new `request.session`) starts from initialDraft. */
export function useFoodLogDraft(request: FoodLogRequest | null) {
  const [draft, setDraft] = useState<Draft>({ session: 0, items: [] })
  const session = request?.session ?? 0

  const itemsFor = useCallback(
    (current: Draft) => (current.session === session || !request ? current.items : initialDraft(request, current.items)),
    [request, session],
  )
  const setDraftMealItems = useCallback(
    (action: SetStateAction<DraftMealItem[]>) =>
      setDraft((current) => {
        const items = itemsFor(current)
        return { session, items: typeof action === "function" ? action(items) : action }
      }),
    [itemsFor, session],
  )
  return [itemsFor(draft), setDraftMealItems] as const
}
