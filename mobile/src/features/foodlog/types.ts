/**
 * Types of the log-food flow. The first three live in web component files
 * (food-search-types.ts, PhotoCalorieEstimator.tsx, useLogFoodDialog.ts), which
 * the app cannot import, so they are copied here. The rest is how the flow is
 * opened (the web's LogFoodDialog props) and what the three capture components
 * built in `features/foodlog/capture/` are handed when they are mounted.
 */
import type { CalorieEntry } from "@/lib/calories/log-food"
import { currentMealSlot, resolveMealSlot, type MealSlot } from "@/lib/calories/meal-slots"
import type { FoodMeasurementUnit } from "@/lib/calories/measurements"

/** One food from /api/food-search (the food database, restaurant menus, a barcode). */
export interface CatalogFoodResult {
  food_id: string
  food_name: string
  brand_name: string | null
  food_type: string
  serving_description: string | null
  serving_size_g: number | null
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  image_url: string | null
  source?: "catalog" | "openfoodfacts" | "fatsecret" | "usda" | "restaurant"
  /** FatSecret results only: the ids the logged row keeps (their terms allow nothing else). */
  fatsecret_food_id?: string
  fatsecret_serving_id?: string
}

/** The amount picked for a food; `multiplier` scales the food's own nutrition. */
export interface PortionSelection {
  amount: number
  unit: FoodMeasurementUnit
  multiplier: number
}

/** What a photo estimate hands back: it only ever fills the Quick add form. */
export interface PhotoEstimatePrefill {
  description: string
  calories: number
  protein: number | null
  carbs: number | null
  fat: number | null
  imageUrl: string | null
}

/** A whole time block opened for editing: every food in it becomes a line. */
export interface EditingMeal {
  mealSlot: MealSlot
  entries: CalorieEntry[]
}

/**
 * What `openQuickLog("calories", options)` accepts: the web dialog's
 * `initialMealSlot`, `editingMeal` and `editingEntry`. All optional; with none,
 * food lands in the block being lived in right now.
 */
export type FoodLogOptions = {
  /** The time block to log into. */
  mealSlot?: MealSlot | null
  /** Edit a whole block: change amounts, remove foods, add more, save in one go. */
  editingMeal?: EditingMeal | null
  /** Edit one logged food's numbers. */
  editingEntry?: CalorieEntry | null
}

/** One opening of the sheet. `session` changes every time, so each opening starts clean. */
export type FoodLogRequest = {
  session: number
  /** The block this opening logs into, resolved once when it opens. */
  slot: MealSlot
  editingMeal: EditingMeal | null
  editingEntry: CalorieEntry | null
}

export function foodLogRequest(session: number, options: FoodLogOptions | undefined): FoodLogRequest {
  const editingMeal = options?.editingMeal ?? null
  const editingEntry = options?.editingEntry ?? null
  return {
    session,
    slot: editingEntry
      ? resolveMealSlot(editingEntry)
      : editingMeal
        ? editingMeal.mealSlot
        : (options?.mealSlot ?? currentMealSlot()),
    editingMeal,
    editingEntry,
  }
}

/* ── Hand-off: props of the three capture components ────────────────────── */

/** `capture/BarcodeScanner`: fills the sheet's body; reads one barcode. */
export type BarcodeScannerProps = {
  /** Leave without a code (back to the search list). */
  onClose: () => void
  /** A code was read (or typed): the digits only. */
  onDetected: (barcode: string) => void
}

/** `capture/PhotoCalorieEstimator`: fills the sheet's body; estimates a meal from a picture. */
export type PhotoCalorieEstimatorProps = {
  /** Leave without using an estimate (back to Quick add). */
  onClose: () => void
  /** The user picked an item or the total: Quick add is filled with it. */
  onUsePrefill: (prefill: PhotoEstimatePrefill) => void
  /** Vacation mode: nothing may be logged. */
  disabled?: boolean
}

/** `capture/RestaurantMenuBrowser`: fills the sheet's body above the meal tray. */
export type RestaurantMenuBrowserProps = {
  /** Leave the menus (back to the Library). */
  onClose: () => void
  /** A menu item at a chosen portion: it goes into the meal being built. */
  onAdd: (food: CatalogFoodResult, portion: PortionSelection) => void
}
