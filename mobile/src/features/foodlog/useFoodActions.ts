/**
 * What can be done to a food besides logging it: hide one the app keeps
 * suggesting (and bring it back), or keep a database food in the library.
 * The log-food screen owns these, so the lists and a food's details view share
 * one state: a food hidden from its details shows "Hidden from picks · Undo"
 * in the list it came back to, and one saved there shows as saved everywhere.
 * Moved out of FoodBrowser; the same calls the web's UnifiedFoodSearch makes.
 */
import { useState } from "react"

import { apiFetch } from "~/api/client"
import type { CatalogFoodResult } from "~/features/foodlog/types"
import { haptic } from "~/ui/haptics"

export type FoodActions = ReturnType<typeof useFoodActions>

export function useFoodActions({
  onSuggestionsChanged,
  onSaveCatalog,
}: {
  /** The suggestions changed: the lists read them again. */
  onSuggestionsChanged: () => void
  onSaveCatalog: (food: CatalogFoodResult) => Promise<boolean>
}) {
  const [suggestionBusy, setSuggestionBusy] = useState(false)
  const [suggestionError, setSuggestionError] = useState<string | null>(null)
  /** The food just hidden, for the "Hidden from picks · Undo" line. */
  const [hiddenName, setHiddenName] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set())

  async function changeSuggestion(name: string, hidden: boolean) {
    if (suggestionBusy) return
    setSuggestionBusy(true)
    setSuggestionError(null)
    try {
      const response = await apiFetch("/api/calories/frequent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, hidden }),
      })
      if (!response.ok) throw new Error("failed")
      setHiddenName(hidden ? name : null)
      onSuggestionsChanged()
    } catch {
      setSuggestionError("Could not update picks. Please try again.")
    } finally {
      setSuggestionBusy(false)
    }
  }

  async function saveCatalogFood(food: CatalogFoodResult) {
    if (savingId) return
    setSavingId(food.food_id)
    try {
      if (await onSaveCatalog(food)) {
        haptic("success")
        setSavedIds((current) => new Set(current).add(food.food_id))
      }
    } finally {
      setSavingId(null)
    }
  }

  return {
    suggestionBusy,
    suggestionError,
    hiddenName,
    changeSuggestion,
    savingId,
    savedIds,
    saveCatalogFood,
  }
}
