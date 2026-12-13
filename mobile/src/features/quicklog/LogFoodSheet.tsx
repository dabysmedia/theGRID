/**
 * The log-food sheet as the quick-log provider mounts it. It holds the meal
 * being built across openings, as the web's QuickLogContext does: a meal that
 * was not logged yet is still in the tray when the sheet is opened again for
 * the same time block. Every opening otherwise starts clean (the composer is
 * remounted per opening). The sheet itself is `features/foodlog/LogFoodComposer`.
 */
import { useCallback, useState, type SetStateAction } from "react"

import { isFoodMeasurementUnit } from "@/lib/calories/measurements"
import type { DraftMealItem } from "@/lib/calories/log-food"

import { LogFoodComposer } from "~/features/foodlog/LogFoodComposer"
import type { FoodLogRequest } from "~/features/foodlog/types"
import type { QuickLogSheetProps } from "~/features/quicklog/QuickLog"

type Draft = { session: number; items: DraftMealItem[] }

/** The meal an opening starts with. */
function initialDraft(request: FoodLogRequest, leftover: DraftMealItem[]): DraftMealItem[] {
  // Editing a block: every food in it becomes an editable line.
  if (request.editingMeal) {
    const { mealSlot, entries } = request.editingMeal
    return entries.map((entry) => ({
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
    }))
  }
  if (request.editingEntry) return []
  // Adding: keep what was gathered for this block and never logged.
  return leftover.filter((item) => !item.entryId && item.mealSlot === request.slot)
}

export function LogFoodSheet({
  open,
  onClose,
  onSaved,
  request,
}: QuickLogSheetProps & {
  /** The current (or last) opening; null until the sheet is first opened. */
  request: FoodLogRequest | null
}) {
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

  if (!request) return null
  return (
    <LogFoodComposer
      key={request.session}
      open={open}
      request={request}
      draftMealItems={itemsFor(draft)}
      setDraftMealItems={setDraftMealItems}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}
