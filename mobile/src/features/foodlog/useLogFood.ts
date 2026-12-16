/**
 * The log-food sheet's state machine: the meal being built, Quick add's
 * fields, the saved-food editor, the recipe builder, and every save. Port of
 * src/components/calories/useLogFoodDialog.ts. Each opening of the sheet
 * mounts this fresh, so what the web resets when its dialog closes simply
 * starts empty here. State the web hook keeps but its dialog never shows (the
 * old "create meal" form and saved-meal filters) is left out.
 */
import { useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { Platform } from "react-native"

import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import {
  draftMealItemTotals,
  fatsecretRefOfFood,
  fatsecretRefOfRow,
  fatsecretRequestFields,
  savedMealTagList,
  type DraftMealItem,
  type PendingSavedMealDelete,
  type Recipe,
  type SavedMeal,
} from "@/lib/calories/log-food"
import { LEGACY_MEAL_TYPE_FOR_SLOT, type MealSlot } from "@/lib/calories/meal-slots"
import {
  draftIngredientOfRow,
  ingredientRequestFields,
  ingredientTotals,
  ingredientsOfDraft,
  sameIngredients,
  type DraftIngredient,
} from "@/lib/calories/recipe-draft"
import { inferSavedFoodCategory, type SavedFoodCategory } from "@/lib/calories/saved-food-category"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { localFilePart } from "~/api/filePart"
import { apiFetch } from "~/api/client"
import type { CatalogFoodResult, FoodLogRequest, PhotoEstimatePrefill, PortionSelection } from "~/features/foodlog/types"
import { useUser } from "~/session/SessionContext"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { haptic } from "~/ui/haptics"

const JSON_HEADERS = { "Content-Type": "application/json" }

/** A request to the web API: whether it succeeded, and its JSON (null when it had none). */
async function call(path: string, init?: RequestInit): Promise<{ ok: boolean; data: unknown }> {
  const response = await apiFetch(path, init)
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    // No JSON body.
  }
  return { ok: response.ok, data }
}

function send(method: "POST" | "PUT", path: string, body: unknown) {
  return call(path, { method, headers: JSON_HEADERS, body: JSON.stringify(body) })
}

/** A food that can be kept with the saved foods or taken off them. */
export type SaveTarget =
  | { kind: "catalog"; food: CatalogFoodResult }
  | { kind: "saved"; food: SavedMeal }
  | { kind: "frequent"; food: FrequentFoodSuggestion }

/** What a saved food made from this one would be matched on: its FatSecret ids, else name and calories. */
function saveProbeOf(target: SaveTarget) {
  if (target.kind === "catalog") {
    const food = target.food
    return {
      name: food.brand_name ? `${food.food_name} (${food.brand_name})` : food.food_name,
      calories: Math.round(food.calories ?? 0),
      fatsecretFoodId: food.source === "fatsecret" ? food.fatsecret_food_id : undefined,
      fatsecretServingId: food.source === "fatsecret" ? food.fatsecret_serving_id : undefined,
    }
  }
  const food = target.food
  return {
    name: food.name,
    calories: Math.round(food.calories),
    fatsecretFoodId: food.fatsecretFoodId ?? undefined,
    fatsecretServingId: food.fatsecretServingId ?? undefined,
  }
}

/** The server's own message, when it sent one. */
function errorOf(data: unknown): string | null {
  return data != null && typeof data === "object" && "error" in data && typeof data.error === "string"
    ? data.error
    : null
}

const optionalText = (value: number | null) => (value != null ? String(value) : "")

function createDraftItem(fields: Omit<DraftMealItem, "id" | "quantity"> & { quantity?: number }): DraftMealItem {
  return {
    ...fields,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    quantity: fields.quantity ?? 1,
  }
}

const scaleMacro = (value: number | null, multiplier: number) =>
  value != null ? Math.round(value * multiplier * 10) / 10 : null

export function useLogFood({
  request,
  draftMealItems,
  setDraftMealItems,
  onSaved,
}: {
  request: FoodLogRequest
  draftMealItems: DraftMealItem[]
  setDraftMealItems: Dispatch<SetStateAction<DraftMealItem[]>>
  /** Something was logged or updated: the provider closes the sheet and refreshes every screen. */
  onSaved: () => void
}) {
  const { activeDate } = useActiveDate()
  const user = useUser()
  const queryClient = useQueryClient()
  const today = activeDate
  const { editingEntry, editingMeal } = request

  const mealSlot: MealSlot = request.slot
  const [description, setDescription] = useState(editingEntry?.description ?? "")
  const [calories, setCalories] = useState(editingEntry ? String(editingEntry.calories) : "")
  const [protein, setProtein] = useState(editingEntry ? optionalText(editingEntry.protein) : "")
  const [carbs, setCarbs] = useState(editingEntry ? optionalText(editingEntry.carbs) : "")
  const [fat, setFat] = useState(editingEntry ? optionalText(editingEntry.fat) : "")
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(editingEntry?.imageUrl ?? null)

  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  /** Bumped when the "you usually eat" suggestions change (a food hidden, a saved food deleted). */
  const [suggestionRevision, setSuggestionRevision] = useState(0)

  const [editingSavedMealId, setEditingSavedMealId] = useState<string | null>(null)
  const [editSavedName, setEditSavedName] = useState("")
  const [editSavedCal, setEditSavedCal] = useState("")
  const [editSavedProtein, setEditSavedProtein] = useState("")
  const [editSavedCarbs, setEditSavedCarbs] = useState("")
  const [editSavedFat, setEditSavedFat] = useState("")
  const [editSavedTags, setEditSavedTags] = useState<string[]>([])
  const [editSavedCategory, setEditSavedCategory] = useState<SavedFoodCategory>("meal")
  const [editSavedError, setEditSavedError] = useState<string | null>(null)
  const [savingSavedMealEdit, setSavingSavedMealEdit] = useState(false)
  const [pendingSavedDelete, setPendingSavedDelete] = useState<PendingSavedMealDelete | null>(null)
  const [pendingSavedDeleteBusy, setPendingSavedDeleteBusy] = useState(false)

  const [quickSavedMealId, setQuickSavedMealId] = useState<string | null>(null)
  const [quickSavedSignature, setQuickSavedSignature] = useState<string | null>(null)
  const [quickSaveBusy, setQuickSaveBusy] = useState(false)
  const [quickSaveError, setQuickSaveError] = useState<string | null>(null)

  const [postingMeal, setPostingMeal] = useState(false)
  const [postMealError, setPostMealError] = useState<string | null>(null)
  const [savingEntry, setSavingEntry] = useState(false)

  const [showRecipeCreator, setShowRecipeCreator] = useState(false)
  const [recipeName, setRecipeName] = useState("")
  const [recipeImageUrl, setRecipeImageUrl] = useState<string | null>(null)
  const [recipeSaving, setRecipeSaving] = useState(false)
  const [recipeImageUploading, setRecipeImageUploading] = useState(false)
  const [recipeError, setRecipeError] = useState<string | null>(null)

  const vacationBlocksLog = isVacationBlockingCalendarDay(user.vacationResumeDate, today)
  const editedDay = (editingEntry ?? editingMeal?.entries[0])?.date.split("T")[0]
  const vacationBlocksEditingEntry = editedDay
    ? isVacationBlockingCalendarDay(user.vacationResumeDate, editedDay)
    : false
  const vacationResumeLabel =
    user.vacationResumeDate != null && user.vacationResumeDate !== ""
      ? format(parseDayKey(user.vacationResumeDate), "MMM d, yyyy")
      : null

  const fetchSavedMeals = useCallback(async () => {
    try {
      const { data } = await call("/api/saved-meals")
      setSavedMeals(Array.isArray(data) ? (data as SavedMeal[]) : [])
    } catch {
      setSavedMeals([])
    }
  }, [])

  const fetchRecipes = useCallback(async () => {
    try {
      const { data } = await call("/api/recipes")
      setRecipes(Array.isArray(data) ? (data as Recipe[]) : [])
    } catch {
      setRecipes([])
    }
  }, [])

  useEffect(() => {
    void fetchSavedMeals()
    void fetchRecipes()
  }, [fetchSavedMeals, fetchRecipes])

  /** The web's `grid:food-suggestions-changed`: this sheet's shelves and the hub's chips both reload. */
  const suggestionsChanged = useCallback(() => {
    setSuggestionRevision((value) => value + 1)
    void queryClient.invalidateQueries({
      predicate: (query) => {
        const path = query.queryKey[2]
        return query.queryKey[0] === "api" && typeof path === "string" && path.startsWith("/api/calories/frequent")
      },
    })
  }, [queryClient])

  const estimateCalDisplay = (() => {
    if (calories.trim() === "") return null
    const value = parseFloat(calories)
    return Number.isNaN(value) || value <= 0 ? null : Math.round(value)
  })()

  const draftTotals = draftMealItems.reduce(
    (acc, item) => {
      const totals = draftMealItemTotals(item)
      acc.calories += totals.calories
      if (totals.protein != null) acc.protein += totals.protein
      if (totals.carbs != null) acc.carbs += totals.carbs
      if (totals.fat != null) acc.fat += totals.fat
      return acc
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )

  /**
   * While a recipe is being changed and an ingredient is being picked for it,
   * every add (search, a saved food, a restaurant, Quick add) goes to that
   * recipe instead of the meal. Null the rest of the time.
   */
  const addTargetRef = useRef<((item: DraftMealItem) => void) | null>(null)
  const setAddTarget = useCallback((target: ((item: DraftMealItem) => void) | null) => {
    addTargetRef.current = target
  }, [])

  /** Adding a food already in the meal raises its amount instead of listing it twice. */
  function pushDraftItem(item: DraftMealItem) {
    haptic("light")
    if (addTargetRef.current) {
      addTargetRef.current(item)
      return
    }
    setDraftMealItems((previous) => {
      const existing = previous.find((candidate) =>
        item.ingredients || candidate.ingredients
          ? // A recipe merges only with the same recipe, made the same way.
            candidate.recipeId === item.recipeId &&
            candidate.mealSlot === item.mealSlot &&
            sameIngredients(candidate.ingredients ?? [], item.ingredients ?? [])
          : item.savedMealId
            ? candidate.savedMealId === item.savedMealId
            : !candidate.savedMealId &&
              candidate.mealSlot === item.mealSlot &&
              candidate.description === item.description &&
              candidate.unitCalories === item.unitCalories,
      )
      if (existing) {
        const nextQuantity = Math.round((existing.quantity + 1) * 4) / 4
        return previous.map((candidate) =>
          candidate.id === existing.id ? { ...candidate, quantity: nextQuantity } : candidate,
        )
      }
      return [...previous, item]
    })
  }

  /** A food from the database, a restaurant menu or a barcode, at a chosen portion. */
  function handleFoodSelect(
    food: CatalogFoodResult,
    portion: PortionSelection = { amount: 1, unit: "serving", multiplier: 1 },
  ) {
    if (vacationBlocksLog) return
    const cal = food.calories != null ? food.calories * portion.multiplier : null
    if (cal == null || cal <= 0) return
    pushDraftItem(
      createDraftItem({
        mealSlot,
        description: food.brand_name ? `${food.food_name} (${food.brand_name})` : food.food_name,
        unitCalories: Math.round(cal),
        unitProtein: scaleMacro(food.protein, portion.multiplier),
        unitCarbs: scaleMacro(food.carbs, portion.multiplier),
        unitFat: scaleMacro(food.fat, portion.multiplier),
        imageUrl: food.image_url ?? null,
        portionAmount: portion.amount,
        portionUnit: portion.unit,
        fatsecret: fatsecretRefOfFood(food, portion.multiplier),
      }),
    )
  }

  /** A photo estimate fills the Quick add form; nothing is logged yet. */
  function handlePhotoPrefill(prefill: PhotoEstimatePrefill) {
    if (vacationBlocksLog && !editingEntry) return
    setDescription(prefill.description)
    setCalories(String(Math.round(prefill.calories)))
    setProtein(optionalText(prefill.protein))
    setCarbs(optionalText(prefill.carbs))
    setFat(optionalText(prefill.fat))
    setCurrentImageUrl(prefill.imageUrl)
    setQuickSavedMealId(null)
    setQuickSavedSignature(null)
    setQuickSaveError(null)
  }

  const currentQuickSignature = [
    description.trim().toLowerCase(),
    calories.trim(),
    protein.trim(),
    carbs.trim(),
    fat.trim(),
  ].join("|")
  const quickFoodSaved = quickSavedMealId != null && quickSavedSignature === currentQuickSignature

  function resetCurrentItemFields() {
    setDescription("")
    setCalories("")
    setProtein("")
    setCarbs("")
    setFat("")
    setCurrentImageUrl(null)
    setQuickSavedMealId(null)
    setQuickSavedSignature(null)
    setQuickSaveError(null)
  }

  function addCurrentItemToMeal() {
    if (vacationBlocksLog) return
    const cal = parseFloat(calories)
    if (!Number.isFinite(cal) || cal <= 0) return
    const p = protein.trim() === "" ? null : parseFloat(protein)
    const c = carbs.trim() === "" ? null : parseFloat(carbs)
    const f = fat.trim() === "" ? null : parseFloat(fat)
    pushDraftItem(
      createDraftItem({
        mealSlot,
        description: description.trim() || null,
        unitCalories: Math.round(cal),
        unitProtein: p != null && Number.isFinite(p) ? p : null,
        unitCarbs: c != null && Number.isFinite(c) ? c : null,
        unitFat: f != null && Number.isFinite(f) ? f : null,
        imageUrl: currentImageUrl,
        savedMealId: quickFoodSaved ? (quickSavedMealId ?? undefined) : undefined,
        oneOff: !quickFoodSaved,
      }),
    )
    if (quickFoodSaved && quickSavedMealId) {
      void call(`/api/saved-meals?id=${quickSavedMealId}`, { method: "PATCH" })
        .then(() => fetchSavedMeals())
        .catch(() => {})
    }
    resetCurrentItemFields()
  }

  /**
   * Quick add's form: saves the food being edited, or adds what was typed to
   * the meal. Returns true when a food went into the meal.
   */
  async function handleSubmit(): Promise<boolean> {
    if (!calories) return false
    if (!editingEntry) {
      const adds = estimateCalDisplay != null && !vacationBlocksLog
      addCurrentItemToMeal()
      return adds
    }
    if (vacationBlocksEditingEntry || savingEntry) return false
    setSavingEntry(true)
    setPostMealError(null)
    try {
      const { ok, data } = await send("PUT", "/api/calories", {
        id: editingEntry.id,
        date: editingEntry.date.split("T")[0],
        mealSlot,
        description: description || null,
        calories,
        protein: protein || null,
        carbs: carbs || null,
        fat: fat || null,
        imageUrl: currentImageUrl,
        portionAmount: editingEntry.portionAmount,
        portionUnit: editingEntry.portionUnit,
      })
      if (ok) onSaved()
      else {
        haptic("error")
        setPostMealError(errorOf(data) ?? "Your food could not be updated. Nothing was changed.")
      }
    } catch {
      haptic("error")
      setPostMealError("Your food could not be updated. Check your connection and try again.")
    } finally {
      setSavingEntry(false)
    }
    return false
  }

  function handleUseSavedMeal(
    meal: SavedMeal,
    portion: PortionSelection = {
      amount: meal.servingAmount || 1,
      unit: meal.servingUnit || "serving",
      multiplier: 1,
    },
  ) {
    if (vacationBlocksLog) return
    pushDraftItem(
      createDraftItem({
        mealSlot,
        description: meal.name,
        unitCalories: Math.round(meal.calories * portion.multiplier),
        unitProtein: scaleMacro(meal.protein, portion.multiplier),
        unitCarbs: scaleMacro(meal.carbs, portion.multiplier),
        unitFat: scaleMacro(meal.fat, portion.multiplier),
        imageUrl: meal.imageUrl,
        savedMealId: meal.id,
        portionAmount: portion.amount,
        portionUnit: portion.unit,
        fatsecret: fatsecretRefOfRow(meal, portion.multiplier),
      }),
    )
    void call(`/api/saved-meals?id=${meal.id}`, { method: "PATCH" })
      .then(() => fetchSavedMeals())
      .catch(() => {})
  }

  function handleUseFrequentFood(food: FrequentFoodSuggestion, portion: PortionSelection) {
    if (vacationBlocksLog) return
    pushDraftItem(
      createDraftItem({
        mealSlot,
        description: food.name,
        unitCalories: Math.round(food.calories * portion.multiplier),
        unitProtein: scaleMacro(food.protein, portion.multiplier),
        unitCarbs: scaleMacro(food.carbs, portion.multiplier),
        unitFat: scaleMacro(food.fat, portion.multiplier),
        imageUrl: food.imageUrl,
        portionAmount: portion.amount,
        portionUnit: portion.unit,
        fatsecret: fatsecretRefOfRow(food, portion.multiplier),
      }),
    )
  }

  /**
   * A recipe goes into the meal as one food, its ingredients riding along
   * (`ingredients`, for one recipe; `quantity` is how many recipes). The
   * recipe's details view hands over its own, possibly changed, ingredients.
   */
  function handleUseRecipe(
    recipe: Recipe,
    custom?: { ingredients: DraftIngredient[]; quantity: number },
  ) {
    if (vacationBlocksLog) return
    const ingredients = custom?.ingredients ?? recipe.ingredients.map(draftIngredientOfRow)
    if (ingredients.length === 0) return
    pushDraftItem(recipeDraftItem({ name: recipe.name, imageUrl: recipe.imageUrl, recipeId: recipe.id, ingredients }, custom?.quantity))
    void call(`/api/recipes?id=${recipe.id}`, { method: "PATCH" })
      .then(() => fetchRecipes())
      .catch(() => {})
  }

  /** The meal item a recipe makes: named after it, its numbers the sum of its ingredients. */
  function recipeDraftItem(
    recipe: { name: string; imageUrl: string | null; recipeId?: string; ingredients: DraftIngredient[] },
    quantity = 1,
  ): DraftMealItem {
    const totals = ingredientTotals(recipe.ingredients)
    return createDraftItem({
      mealSlot,
      description: recipe.name,
      unitCalories: totals.calories,
      unitProtein: totals.protein,
      unitCarbs: totals.carbs,
      unitFat: totals.fat,
      imageUrl: recipe.imageUrl,
      recipeId: recipe.recipeId,
      portionAmount: 1,
      portionUnit: "serving",
      quantity: quantity > 0 ? quantity : 1,
      ingredients: recipe.ingredients,
    })
  }

  /** A recipe already in the meal, changed in its details view: new ingredients, new amount. */
  function updateDraftRecipe(id: string, ingredients: DraftIngredient[], quantity: number) {
    const totals = ingredientTotals(ingredients)
    setDraftMealItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              unitCalories: totals.calories,
              unitProtein: totals.protein,
              unitCarbs: totals.carbs,
              unitFat: totals.fat,
              portionAmount: 1,
              portionUnit: "serving",
              quantity: quantity > 0 ? quantity : 1,
              ingredients,
            }
          : item,
      ),
    )
  }

  /** Keeps a recipe's changed ingredients as the recipe itself. */
  async function handleUpdateRecipe(recipe: Recipe, ingredients: DraftIngredient[]): Promise<Recipe | null> {
    if (ingredients.length === 0) return null
    try {
      const tags = savedMealTagList(recipe)
      const { ok, data } = await send("PUT", `/api/recipes?id=${recipe.id}`, {
        name: recipe.name,
        mealTags: tags.length > 0 ? tags : [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot]],
        imageUrl: recipe.imageUrl,
        ingredients: ingredients.map((item) => ingredientRequestFields(item)),
      })
      if (!ok) return null
      const saved = data as Recipe
      setRecipes((current) => current.map((item) => (item.id === saved.id ? saved : item)))
      haptic("success")
      return saved
    } catch {
      return null
    }
  }

  async function handleDeleteRecipe(recipe: Recipe): Promise<boolean> {
    try {
      const { ok } = await call(`/api/recipes?id=${recipe.id}`, { method: "DELETE" })
      if (!ok) return false
      setRecipes((current) => current.filter((item) => item.id !== recipe.id))
      return true
    } catch {
      return false
    }
  }

  function openEditSavedMeal(meal: SavedMeal) {
    setEditingSavedMealId(meal.id)
    setEditSavedError(null)
    setEditSavedName(meal.name)
    setEditSavedCal(String(meal.calories))
    setEditSavedProtein(optionalText(meal.protein))
    setEditSavedCarbs(optionalText(meal.carbs))
    setEditSavedFat(optionalText(meal.fat))
    setEditSavedTags(savedMealTagList(meal))
    setEditSavedCategory(meal.foodCategory)
  }

  function cancelEditSavedMeal() {
    setEditingSavedMealId(null)
    setPendingSavedDelete(null)
    setEditSavedError(null)
  }

  async function handleUpdateSavedMeal() {
    if (!editingSavedMealId || savingSavedMealEdit) return
    setEditSavedError(null)
    if (!editSavedName.trim() || !editSavedCal.trim()) {
      setEditSavedError("Name and calories are required.")
      return
    }
    if (editSavedTags.length === 0) {
      setEditSavedError("Pick at least one meal tag.")
      return
    }
    setSavingSavedMealEdit(true)
    try {
      const { ok, data } = await send("PUT", `/api/saved-meals?id=${editingSavedMealId}`, {
        name: editSavedName.trim(),
        mealTags: editSavedTags,
        foodCategory: editSavedCategory,
        calories: editSavedCal,
        protein: editSavedProtein || null,
        carbs: editSavedCarbs || null,
        fat: editSavedFat || null,
      })
      if (!ok) {
        setEditSavedError(errorOf(data) ?? "Could not update meal.")
        return
      }
      await fetchSavedMeals()
      haptic("success")
      cancelEditSavedMeal()
    } catch {
      setEditSavedError("Could not save food. Check your connection and try again.")
    } finally {
      setSavingSavedMealEdit(false)
    }
  }

  /** Logs the meal being built, or saves the edited block (changed amounts, removals, additions). */
  async function handlePostMealToDay() {
    if (
      (vacationBlocksLog && !editingMeal) ||
      (draftMealItems.length === 0 && !editingMeal) ||
      vacationBlocksEditingEntry ||
      postingMeal
    ) {
      return
    }
    setPostingMeal(true)
    setPostMealError(null)
    try {
      const date = editingMeal?.entries[0]?.date.split("T")[0] ?? today
      const entries = draftMealItems.map((item) => {
        const totals = draftMealItemTotals(item)
        return {
          ...(item.entryId ? { id: item.entryId } : {}),
          date,
          mealSlot,
          description: item.description,
          calories: totals.calories,
          protein: totals.protein,
          carbs: totals.carbs,
          fat: totals.fat,
          imageUrl: item.imageUrl ?? null,
          portionAmount:
            item.portionAmount != null ? Math.round(item.portionAmount * item.quantity * 100) / 100 : item.quantity,
          portionUnit: item.portionUnit ?? "serving",
          oneOff: item.oneOff === true,
          ...fatsecretRequestFields(item.fatsecret, item.quantity),
          // A recipe logged whole: the server keeps its ingredients and adds them up itself.
          ...(item.ingredients && item.ingredients.length > 0
            ? {
                recipeId: item.recipeId ?? null,
                ingredients: item.ingredients.map((ingredient) => ingredientRequestFields(ingredient, item.quantity)),
              }
            : {}),
        }
      })
      const { ok, data } = await send(editingMeal ? "PUT" : "POST", "/api/calories", {
        entries,
        ...(editingMeal
          ? {
              deleteIds: editingMeal.entries
                .map((entry) => entry.id)
                .filter((id) => !draftMealItems.some((item) => item.entryId === id)),
            }
          : {}),
      })
      if (!ok) {
        haptic("error")
        setPostMealError(
          errorOf(data) ??
            (editingMeal
              ? "Your meal could not be updated. Nothing was changed."
              : "Your meal could not be posted. Nothing was changed."),
        )
        return
      }
      setDraftMealItems([])
      onSaved()
    } catch {
      haptic("error")
      setPostMealError("Your meal could not be posted. Check your connection and try again.")
    } finally {
      setPostingMeal(false)
    }
  }

  /** Uploads a picked picture for the recipe being built. */
  async function handleRecipeImage(file: { uri: string; name: string; type: string }) {
    if (recipeImageUploading) return
    setRecipeError(null)
    setRecipeImageUploading(true)
    try {
      const form = new FormData()
      if (Platform.OS === "web") {
        form.append("file", await (await fetch(file.uri)).blob(), file.name)
      } else {
        form.append("file", localFilePart(file.uri, file.name, file.type))
      }
      const { ok, data } = await call("/api/recipes/upload", { method: "POST", body: form })
      const url = data != null && typeof data === "object" && "url" in data ? data.url : null
      if (!ok || typeof url !== "string") {
        setRecipeError(errorOf(data) ?? "Picture upload failed.")
        return
      }
      setRecipeImageUrl(url)
    } catch {
      setRecipeError("Picture upload failed.")
    } finally {
      setRecipeImageUploading(false)
    }
  }

  function resetRecipeCreator() {
    setShowRecipeCreator(false)
    setRecipeName("")
    setRecipeImageUrl(null)
    setRecipeError(null)
  }

  async function handleSaveRecipe(): Promise<boolean> {
    if (recipeSaving) return false
    if (draftMealItems.length === 0) {
      setRecipeError("Add at least one ingredient.")
      return false
    }
    if (!recipeName.trim()) {
      setRecipeError("Give this recipe a name.")
      return false
    }
    setRecipeSaving(true)
    setRecipeError(null)
    try {
      // A recipe among the gathered foods brings its own ingredients (and their FatSecret links).
      const ingredients = draftMealItems.flatMap(ingredientsOfDraft).map((item) => ingredientRequestFields(item))
      const { ok, data } = await send("POST", "/api/recipes", {
        name: recipeName.trim(),
        mealTags: [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot]],
        imageUrl: recipeImageUrl,
        ingredients,
      })
      if (!ok) {
        setRecipeError(errorOf(data) ?? "Could not save recipe.")
        return false
      }
      const saved = data as Recipe
      setRecipes((current) => [saved, ...current.filter((recipe) => recipe.id !== saved.id)])
      haptic("success")
      resetRecipeCreator()
      return true
    } catch {
      setRecipeError("Could not save recipe.")
      return false
    } finally {
      setRecipeSaving(false)
    }
  }

  /** Quick add's "Save food": keeps what was typed in the library. */
  async function handleSaveCurrentAsFrequent() {
    if (quickSaveBusy) return
    const name = description.trim()
    const cal = Math.round(parseFloat(calories))
    if (!name || !Number.isFinite(cal) || cal <= 0) {
      setQuickSaveError("Add a name and calories before saving.")
      return
    }
    setQuickSaveBusy(true)
    setQuickSaveError(null)
    try {
      const tags = [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot]]
      const payload = {
        name,
        mealTags: tags,
        foodCategory: inferSavedFoodCategory({ name, mealType: tags.join(","), calories: cal }),
        calories: cal,
        protein: protein || null,
        carbs: carbs || null,
        fat: fat || null,
        imageUrl: currentImageUrl,
      }

      if (quickSavedMealId) {
        const { ok, data } = await send("PUT", `/api/saved-meals?id=${quickSavedMealId}`, payload)
        if (!ok) {
          setQuickSaveError("Could not update this saved food.")
          return
        }
        const saved = data as SavedMeal
        setSavedMeals((current) => current.map((meal) => (meal.id === saved.id ? { ...meal, ...saved } : meal)))
        setQuickSavedSignature(currentQuickSignature)
        return
      }

      const existing = savedMeals.find(
        (meal) => meal.name.toLowerCase() === name.toLowerCase() && meal.calories === cal,
      )
      if (existing) {
        setQuickSavedMealId(existing.id)
        setQuickSavedSignature(currentQuickSignature)
        return
      }

      const { ok, data } = await send("POST", "/api/saved-meals", payload)
      if (!ok) {
        setQuickSaveError(errorOf(data) ?? "Could not save food.")
        return
      }
      const saved = data as SavedMeal
      setSavedMeals((current) => [saved, ...current.filter((meal) => meal.id !== saved.id)])
      setQuickSavedMealId(saved.id)
      setQuickSavedSignature(currentQuickSignature)
      haptic("success")
    } catch {
      setQuickSaveError("Could not save food. Check your connection and try again.")
    } finally {
      setQuickSaveBusy(false)
    }
  }

  /** The bookmark on a search result: keeps that food in the library. */
  async function handleSaveSearchFood(food: CatalogFoodResult): Promise<boolean> {
    if (food.calories == null || food.calories <= 0) return false
    const roundedCalories = Math.round(food.calories)
    const name = food.brand_name ? `${food.food_name} (${food.brand_name})` : food.food_name
    if (savedMeals.some((meal) => meal.name.toLowerCase() === name.toLowerCase() && meal.calories === roundedCalories)) {
      return true
    }
    try {
      const { ok, data } = await send("POST", "/api/saved-meals", {
        name,
        mealTags: [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot]],
        calories: roundedCalories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        imageUrl: food.image_url ?? null,
        servingAmount: 1,
        servingUnit: "serving",
        servingWeightG: food.serving_size_g,
        ...fatsecretRequestFields(fatsecretRefOfFood(food)),
      })
      if (!ok) return false
      const saved = data as SavedMeal
      setSavedMeals((current) => [saved, ...current.filter((meal) => meal.id !== saved.id)])
      return true
    } catch {
      return false
    }
  }

  /** The saved food a pick, a database food or a saved food stands for, if it is saved. */
  function savedMealFor(target: SaveTarget): SavedMeal | undefined {
    // A saved food taken off and put back is a new row: after its id, match it like any food.
    if (target.kind === "saved") {
      const same = savedMeals.find((meal) => meal.id === target.food.id)
      if (same) return same
    }
    const probe = saveProbeOf(target)
    return savedMeals.find((meal) =>
      probe.fatsecretFoodId && meal.fatsecretFoodId
        ? meal.fatsecretFoodId === probe.fatsecretFoodId && meal.fatsecretServingId === probe.fatsecretServingId
        : meal.name.trim().toLowerCase() === probe.name.trim().toLowerCase() && meal.calories === probe.calories,
    )
  }

  /** Keeps a food with the saved foods: a pick, a database or restaurant food, or a saved one put back. */
  async function saveToSavedFoods(target: SaveTarget): Promise<boolean> {
    if (savedMealFor(target)) return true
    if (target.kind === "catalog") return handleSaveSearchFood(target.food)
    const food = target.food
    const body =
      target.kind === "saved"
        ? {
            name: food.name,
            mealTags: savedMealTagList(target.food),
            foodCategory: target.food.foodCategory,
            calories: food.calories,
            protein: food.protein,
            carbs: food.carbs,
            fat: food.fat,
            imageUrl: food.imageUrl,
            servingAmount: target.food.servingAmount,
            servingUnit: target.food.servingUnit,
            servingWeightG: target.food.servingWeightG,
            ...fatsecretRequestFields(fatsecretRefOfRow(target.food)),
          }
        : {
            name: food.name,
            mealTags: [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot]],
            calories: Math.round(food.calories),
            protein: food.protein,
            carbs: food.carbs,
            fat: food.fat,
            imageUrl: food.imageUrl,
            servingAmount: target.food.portionAmount,
            servingUnit: target.food.portionUnit,
            ...fatsecretRequestFields(fatsecretRefOfRow(target.food)),
          }
    try {
      const { ok, data } = await send("POST", "/api/saved-meals", body)
      if (!ok) return false
      const saved = data as SavedMeal
      setSavedMeals((current) => [saved, ...current.filter((meal) => meal.id !== saved.id)])
      return true
    } catch {
      return false
    }
  }

  /** Takes a food off the saved foods at once (the details view offers Save again to undo it). */
  async function removeFromSavedFoods(target: SaveTarget): Promise<boolean> {
    const meal = savedMealFor(target)
    if (!meal) return true
    try {
      const { ok } = await call(`/api/saved-meals?id=${meal.id}`, { method: "DELETE" })
      if (!ok) return false
      suggestionsChanged()
      setSavedMeals((previous) => previous.filter((item) => item.id !== meal.id))
      // A food already in the meal being built keeps its numbers.
      setDraftMealItems((previous) =>
        previous.map((item) => (item.savedMealId === meal.id ? { ...item, savedMealId: undefined } : item)),
      )
      return true
    } catch {
      return false
    }
  }

  function requestDeleteSavedMeal(id: string, name: string) {
    setPendingSavedDelete({ id, name })
  }

  async function executePendingSavedDelete() {
    if (!pendingSavedDelete || pendingSavedDeleteBusy) return
    setPendingSavedDeleteBusy(true)
    try {
      const id = pendingSavedDelete.id
      const { ok } = await call(`/api/saved-meals?id=${id}`, { method: "DELETE" })
      if (!ok) {
        setEditSavedError("Could not delete food. Please try again.")
        return
      }
      suggestionsChanged()
      setSavedMeals((previous) => previous.filter((meal) => meal.id !== id))
      setEditingSavedMealId((current) => (current === id ? null : current))
      // Keep the draft nutrition snapshot; deleting a library item must not
      // silently remove food the user is about to log.
      setDraftMealItems((previous) =>
        previous.map((item) => (item.savedMealId === id ? { ...item, savedMealId: undefined } : item)),
      )
      setPendingSavedDelete(null)
    } catch {
      setEditSavedError("Could not delete food. Check your connection and try again.")
    } finally {
      setPendingSavedDeleteBusy(false)
    }
  }

  return {
    editingEntry,
    editingMeal,
    mealSlot,
    description,
    setDescription,
    calories,
    setCalories,
    protein,
    setProtein,
    carbs,
    setCarbs,
    fat,
    setFat,
    savedMeals,
    recipes,
    suggestionRevision,
    suggestionsChanged,
    editingSavedMealId,
    editSavedName,
    setEditSavedName,
    editSavedCal,
    setEditSavedCal,
    editSavedProtein,
    setEditSavedProtein,
    editSavedCarbs,
    setEditSavedCarbs,
    editSavedFat,
    setEditSavedFat,
    editSavedCategory,
    setEditSavedCategory,
    editSavedError,
    savingSavedMealEdit,
    quickFoodSaved,
    quickSaveBusy,
    quickSaveError,
    postingMeal,
    postMealError,
    savingEntry,
    showRecipeCreator,
    setShowRecipeCreator,
    recipeName,
    setRecipeName,
    recipeImageUrl,
    recipeSaving,
    recipeImageUploading,
    recipeError,
    draftMealItems,
    setDraftMealItems,
    vacationBlocksLog,
    vacationBlocksEditingEntry,
    vacationResumeLabel,
    estimateCalDisplay,
    draftTotals,
    handleFoodSelect,
    handlePhotoPrefill,
    handleSubmit,
    handleUseSavedMeal,
    handleUseFrequentFood,
    handleUseRecipe,
    recipeDraftItem,
    updateDraftRecipe,
    handleUpdateRecipe,
    handleDeleteRecipe,
    setAddTarget,
    openEditSavedMeal,
    cancelEditSavedMeal,
    handleUpdateSavedMeal,
    handlePostMealToDay,
    handleSaveCurrentAsFrequent,
    handleSaveSearchFood,
    savedMealFor,
    saveToSavedFoods,
    removeFromSavedFoods,
    handleRecipeImage,
    handleSaveRecipe,
    resetRecipeCreator,
    requestDeleteSavedMeal,
    pendingSavedDelete,
    setPendingSavedDelete,
    pendingSavedDeleteBusy,
    executePendingSavedDelete,
  }
}

export type LogFoodState = ReturnType<typeof useLogFood>
