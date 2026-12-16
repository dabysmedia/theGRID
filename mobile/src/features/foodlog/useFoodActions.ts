/**
 * What can be done to a food besides logging it: hide one the app keeps
 * suggesting (and bring it back), or keep a food with the saved foods and take
 * it off again.
 * The log-food screen owns these, so the lists and a food's details view share
 * one state: a food hidden from its details shows "Hidden from picks · Undo"
 * in the list it came back to, and one saved there shows as saved everywhere.
 * Moved out of FoodBrowser; the same calls the web's UnifiedFoodSearch makes.
 */
import { useState } from "react"

import { apiFetch } from "~/api/client"
import type { SaveTarget } from "~/features/foodlog/useLogFood"
import { haptic } from "~/ui/haptics"

export type FoodActions = ReturnType<typeof useFoodActions>

export function useFoodActions({
  onSuggestionsChanged,
  isSaved,
  onSave,
  onRemove,
}: {
  /** The suggestions changed: the lists read them again. */
  onSuggestionsChanged: () => void
  isSaved: (target: SaveTarget) => boolean
  onSave: (target: SaveTarget) => Promise<boolean>
  onRemove: (target: SaveTarget) => Promise<boolean>
}) {
  const [suggestionBusy, setSuggestionBusy] = useState(false)
  const [suggestionError, setSuggestionError] = useState<string | null>(null)
  /** The food just hidden, for the "Hidden from picks · Undo" line. */
  const [hiddenName, setHiddenName] = useState<string | null>(null)
  const [saveBusy, setSaveBusy] = useState(false)
  const [saveError, setSaveError] = useState<{ food: SaveTarget["food"]; message: string } | null>(null)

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

  /** Save food ↔ Saved: keeps the food with the saved foods, or takes it off. */
  async function toggleSaved(target: SaveTarget) {
    if (saveBusy) return
    const saved = isSaved(target)
    setSaveBusy(true)
    setSaveError(null)
    try {
      if (await (saved ? onRemove(target) : onSave(target))) haptic(saved ? "light" : "success")
      else
        setSaveError({
          food: target.food,
          message: saved ? "Could not remove it. Please try again." : "Could not save it. Please try again.",
        })
    } finally {
      setSaveBusy(false)
    }
  }

  return {
    suggestionBusy,
    suggestionError,
    hiddenName,
    changeSuggestion,
    isSaved,
    saveBusy,
    saveError,
    toggleSaved,
  }
}
