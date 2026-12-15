"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"
import { format } from "date-fns"
import { useActiveDate } from "@/context/DateContext"
import { useUser } from "@/context/UserContext"
import { parseLocalDate } from "@/lib/utils"
import { apiFetch } from "@/lib/api-fetch"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"
import type { PhotoEstimatePrefill } from "@/components/calories/PhotoCalorieEstimator"
import {
  savedMealTagList,
  draftMealItemTotals,
  type CalorieEntry,
  type DraftMealItem,
  type PendingSavedMealDelete,
  type Recipe,
  type SavedMeal,
} from "@/lib/calories/log-food"
import { isFoodMeasurementUnit } from "@/lib/calories/measurements"
import {
  LEGACY_MEAL_TYPE_FOR_SLOT,
  currentMealSlot,
  legacyMealTagsForSlot,
  resolveMealSlot,
  type MealSlot,
} from "@/lib/calories/meal-slots"
import {
  inferSavedFoodCategory,
  type SavedFoodCategory,
} from "@/lib/calories/saved-food-category"
import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import { fatsecretRefOfFood, fatsecretRefOfRow, fatsecretRequestFields } from "@/lib/calories/log-food"
import type {
  CatalogFoodResult,
  PortionSelection,
} from "@/components/calories/UnifiedFoodSearch"

export interface EditingMeal {
  mealSlot: MealSlot
  entries: CalorieEntry[]
}

export interface UseLogFoodDialogOptions {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** New, empty meal slots begin in food search instead of an empty review. */
  startInFoodSearch?: boolean
  editingEntry?: CalorieEntry | null
  onEditingEntryChange?: (entry: CalorieEntry | null) => void
  editingMeal?: EditingMeal | null
  onEditingMealChange?: (meal: EditingMeal | null) => void
  draftMealItems?: DraftMealItem[]
  onDraftMealItemsChange?: Dispatch<SetStateAction<DraftMealItem[]>>
  onPosted?: (created: CalorieEntry[]) => void
  onUpdated?: (entry: CalorieEntry) => void
  onMealUpdated?: (entries: CalorieEntry[], previousIds: string[]) => void
  initialMealSlot?: MealSlot | null
}

export function useLogFoodDialog({
  open,
  onOpenChange,
  editingEntry: controlledEditingEntry,
  onEditingEntryChange,
  editingMeal: controlledEditingMeal,
  onEditingMealChange,
  draftMealItems: controlledDraft,
  onDraftMealItemsChange,
  onPosted,
  onUpdated,
  onMealUpdated,
  initialMealSlot,
}: UseLogFoodDialogOptions) {
  const { activeDate } = useActiveDate()
  const { user } = useUser()
  const today = activeDate

  const [internalDraft, setInternalDraft] = useState<DraftMealItem[]>([])
  const draftMealItems = controlledDraft ?? internalDraft
  const setDraftMealItems = onDraftMealItemsChange ?? setInternalDraft

  const editingEntry = controlledEditingEntry ?? null
  const editingMeal = controlledEditingMeal ?? null

  const [mealSlot, setMealSlot] = useState<MealSlot | null>(initialMealSlot ?? null)
  const [description, setDescription] = useState("")
  const [calories, setCalories] = useState("")
  const [protein, setProtein] = useState("")
  const [carbs, setCarbs] = useState("")
  const [fat, setFat] = useState("")
  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null)
  const [lastAddedDraftId, setLastAddedDraftId] = useState<string | null>(null)

  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [savedMealSearch, setSavedMealSearch] = useState("")
  const [savedMealCategory, setSavedMealCategory] =
    useState<"all" | SavedFoodCategory>("all")
  const [showCreateMeal, setShowCreateMeal] = useState(false)
  const [newMealName, setNewMealName] = useState("")
  const [newMealCal, setNewMealCal] = useState("")
  const [newMealProtein, setNewMealProtein] = useState("")
  const [newMealCarbs, setNewMealCarbs] = useState("")
  const [newMealFat, setNewMealFat] = useState("")
  const [newMealTags, setNewMealTags] = useState<string[]>([])
  const [newMealCategory, setNewMealCategory] = useState<SavedFoodCategory>("meal")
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
  const [quickSavedMealId, setQuickSavedMealId] = useState<string | null>(null)
  const [quickSavedSignature, setQuickSavedSignature] = useState<string | null>(null)
  const [quickSaveBusy, setQuickSaveBusy] = useState(false)
  const [quickSaveError, setQuickSaveError] = useState<string | null>(null)
  const [saveMealError, setSaveMealError] = useState<string | null>(null)
  const [logFoodMode, setLogFoodMode] = useState<"saved" | "search" | "estimate">("saved")
  const [logFoodPhotoOpen, setLogFoodPhotoOpen] = useState(false)
  const [showEstimateMacros, setShowEstimateMacros] = useState(false)
  const [flashSavedMealId, setFlashSavedMealId] = useState<string | null>(null)
  const [postingMeal, setPostingMeal] = useState(false)
  const [postMealError, setPostMealError] = useState<string | null>(null)
  const [showRecipeCreator, setShowRecipeCreator] = useState(false)
  const [recipeName, setRecipeName] = useState("")
  const [recipeImageUrl, setRecipeImageUrl] = useState<string | null>(null)
  const [recipeSaving, setRecipeSaving] = useState(false)
  const [recipeImageUploading, setRecipeImageUploading] = useState(false)
  const [recipeError, setRecipeError] = useState<string | null>(null)
  const [pendingSavedDelete, setPendingSavedDelete] =
    useState<PendingSavedMealDelete | null>(null)
  const [pendingSavedDeleteBusy, setPendingSavedDeleteBusy] = useState(false)

  const vacationBlocksLog = useMemo(
    () => isVacationBlockingCalendarDay(user?.vacationResumeDate, today),
    [user?.vacationResumeDate, today]
  )

  const vacationBlocksEditingEntry = useMemo(
    () => {
      const entry = editingEntry ?? editingMeal?.entries[0]
      return entry
        ? isVacationBlockingCalendarDay(
            user?.vacationResumeDate,
            entry.date.split("T")[0],
          )
        : false
    },
    [user?.vacationResumeDate, editingEntry, editingMeal]
  )

  const vacationResumeLabel =
    user?.vacationResumeDate != null && user.vacationResumeDate !== ""
      ? format(parseLocalDate(user.vacationResumeDate), "MMM d, yyyy")
      : null

  const fetchSavedMeals = useCallback(async () => {
    try {
      const r = await apiFetch("/api/saved-meals")
      const data = await r.json()
      setSavedMeals(Array.isArray(data) ? data : [])
    } catch {
      setSavedMeals([])
    }
  }, [])

  const fetchRecipes = useCallback(async () => {
    try {
      const response = await apiFetch("/api/recipes")
      const data = await response.json()
      setRecipes(Array.isArray(data) ? data : [])
    } catch {
      setRecipes([])
    }
  }, [])

  useEffect(() => {
    if (open) void Promise.all([fetchSavedMeals(), fetchRecipes()])
  }, [open, fetchSavedMeals, fetchRecipes])

  useEffect(() => {
    if (!open) {
      setLogFoodMode("saved")
      setLogFoodPhotoOpen(false)
      setShowEstimateMacros(false)
      setEditingSavedMealId(null)
      setEditSavedError(null)
      setSavedMealSearch("")
      setSavedMealCategory("all")
      setShowRecipeCreator(false)
      setRecipeError(null)
      setPostMealError(null)
      return
    }
    if (!editingEntry && !editingMeal) {
      setMealSlot(initialMealSlot ?? currentMealSlot())
      setLogFoodMode("saved")
      setLogFoodPhotoOpen(false)
      setShowEstimateMacros(false)
    }
  }, [open, editingEntry, editingMeal, initialMealSlot])

  useEffect(() => {
    if (!open) return
    const html = document.documentElement
    const body = document.body
    const prevHtml = html.style.overflow
    const prevBody = body.style.overflow
    html.style.overflow = "hidden"
    body.style.overflow = "hidden"
    return () => {
      html.style.overflow = prevHtml
      body.style.overflow = prevBody
    }
  }, [open])

  useEffect(() => {
    if (!editingEntry || !open) return
    setMealSlot(resolveMealSlot(editingEntry))
    setDescription(editingEntry.description ?? "")
    setCalories(String(editingEntry.calories))
    setProtein(editingEntry.protein != null ? String(editingEntry.protein) : "")
    setCarbs(editingEntry.carbs != null ? String(editingEntry.carbs) : "")
    setFat(editingEntry.fat != null ? String(editingEntry.fat) : "")
    setCurrentImageUrl(editingEntry.imageUrl)
    setQuickSavedMealId(null)
    setQuickSavedSignature(null)
    setQuickSaveError(null)
    setLogFoodMode("estimate")
    setShowEstimateMacros(
      editingEntry.protein != null || editingEntry.carbs != null || editingEntry.fat != null
    )
  }, [editingEntry, open])

  useEffect(() => {
    if (!editingMeal || !open) return
    setMealSlot(editingMeal.mealSlot)
    setDraftMealItems(
      editingMeal.entries.map((entry) => ({
        id: `entry-${entry.id}`,
        entryId: entry.id,
        mealSlot: editingMeal.mealSlot,
        description: entry.description,
        quantity: 1,
        unitCalories: entry.calories,
        unitProtein: entry.protein,
        unitCarbs: entry.carbs,
        unitFat: entry.fat,
        imageUrl: entry.imageUrl,
        portionAmount: entry.portionAmount ?? 1,
        portionUnit: isFoodMeasurementUnit(entry.portionUnit)
          ? entry.portionUnit
          : "serving",
        oneOff: entry.oneOff === true,
        fatsecret: fatsecretRefOfRow(entry),
      })),
    )
    setPostMealError(null)
  }, [editingMeal, open, setDraftMealItems])

  const displayedSavedMeals = useMemo(() => {
    const sorted = [...savedMeals].sort((a, b) => b.useCount - a.useCount || a.name.localeCompare(b.name))
    const query = savedMealSearch.trim().toLowerCase()
    const slotTags = mealSlot ? legacyMealTagsForSlot(mealSlot) : null
    return sorted.filter((meal) => {
      if (slotTags && !savedMealTagList(meal).some((tag) => slotTags.includes(tag))) return false
      if (savedMealCategory !== "all" && meal.foodCategory !== savedMealCategory) return false
      if (query && !meal.name.toLowerCase().includes(query)) return false
      return true
    })
  }, [savedMeals, mealSlot, savedMealCategory, savedMealSearch])

  const savedMealCategoryCounts = useMemo(() => {
    const counts = new Map<SavedFoodCategory, number>()
    const slotTags = mealSlot ? legacyMealTagsForSlot(mealSlot) : null
    for (const meal of savedMeals) {
      if (slotTags && !savedMealTagList(meal).some((tag) => slotTags.includes(tag))) continue
      counts.set(meal.foodCategory, (counts.get(meal.foodCategory) ?? 0) + 1)
    }
    return counts
  }, [savedMeals, mealSlot])

  const estimateCalDisplay =
    calories.trim() === ""
      ? null
      : (() => {
          const c = parseFloat(calories)
          if (Number.isNaN(c) || c <= 0) return null
          return Math.round(c)
        })()

  const draftTotals = useMemo(() => {
    return draftMealItems.reduce(
      (acc, item) => {
        const t = draftMealItemTotals(item)
        acc.calories += t.calories
        if (t.protein != null) acc.protein += t.protein
        if (t.carbs != null) acc.carbs += t.carbs
        if (t.fat != null) acc.fat += t.fat
        return acc
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    )
  }, [draftMealItems])

  const savedMealCountsInDraft = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of draftMealItems) {
      if (!item.savedMealId) continue
      counts.set(item.savedMealId, (counts.get(item.savedMealId) ?? 0) + item.quantity)
    }
    return counts
  }, [draftMealItems])

  function createDraftItem(
    fields: Omit<DraftMealItem, "id" | "quantity"> & { quantity?: number }
  ): DraftMealItem {
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      entryId: fields.entryId,
      quantity: fields.quantity ?? 1,
      mealSlot: fields.mealSlot,
      description: fields.description,
      unitCalories: fields.unitCalories,
      unitProtein: fields.unitProtein,
      unitCarbs: fields.unitCarbs,
      unitFat: fields.unitFat,
      imageUrl: fields.imageUrl,
      savedMealId: fields.savedMealId,
      recipeId: fields.recipeId,
      portionAmount: fields.portionAmount,
      portionUnit: fields.portionUnit,
      oneOff: fields.oneOff,
      fatsecret: fields.fatsecret,
    }
  }

  function pushDraftItem(item: DraftMealItem) {
    const existing = item.savedMealId
      ? draftMealItems.find((candidate) => candidate.savedMealId === item.savedMealId)
      : draftMealItems.find(
          (candidate) =>
            !candidate.savedMealId &&
            candidate.mealSlot === item.mealSlot &&
            candidate.description === item.description &&
            candidate.unitCalories === item.unitCalories,
        )
    const highlightedId = existing?.id ?? item.id

    setLastAddedDraftId(highlightedId)
    window.setTimeout(() => {
      setLastAddedDraftId((current) => (current === highlightedId ? null : current))
    }, 1200)

    setDraftMealItems((previous) => {
      const currentExisting = previous.find((candidate) =>
        item.savedMealId
          ? candidate.savedMealId === item.savedMealId
          : !candidate.savedMealId &&
            candidate.mealSlot === item.mealSlot &&
            candidate.description === item.description &&
            candidate.unitCalories === item.unitCalories,
      )
      if (currentExisting) {
        const nextQuantity = Math.round((currentExisting.quantity + 1) * 4) / 4
        return previous.map((candidate) =>
          candidate.id === currentExisting.id
            ? { ...candidate, quantity: nextQuantity }
            : candidate,
        )
      }
      return [...previous, item]
    })
  }

  function handleFoodSelect(
    food: CatalogFoodResult,
    portion: PortionSelection = { amount: 1, unit: "serving", multiplier: 1 },
  ) {
    if (vacationBlocksLog) return
    const cal = food.calories != null ? food.calories * portion.multiplier : null
    if (cal == null || cal <= 0) return

    const label = food.brand_name ? `${food.food_name} (${food.brand_name})` : food.food_name
    const effectiveSlot = mealSlot ?? currentMealSlot()
    pushDraftItem(
      createDraftItem({
        mealSlot: effectiveSlot,
        description: label,
        unitCalories: Math.round(cal),
        unitProtein: food.protein != null ? Math.round(food.protein * portion.multiplier * 10) / 10 : null,
        unitCarbs: food.carbs != null ? Math.round(food.carbs * portion.multiplier * 10) / 10 : null,
        unitFat: food.fat != null ? Math.round(food.fat * portion.multiplier * 10) / 10 : null,
        imageUrl: food.image_url ?? null,
        portionAmount: portion.amount,
        portionUnit: portion.unit,
        fatsecret: fatsecretRefOfFood(food, portion.multiplier),
      })
    )
  }

  const handlePhotoPrefill = useCallback(
    (prefill: PhotoEstimatePrefill) => {
      if (vacationBlocksLog && !editingEntry) return
      setDescription(prefill.description)
      setCalories(String(Math.round(prefill.calories)))
      setProtein(prefill.protein != null ? String(prefill.protein) : "")
      setCarbs(prefill.carbs != null ? String(prefill.carbs) : "")
      setFat(prefill.fat != null ? String(prefill.fat) : "")
      setCurrentImageUrl(prefill.imageUrl)
      setQuickSavedMealId(null)
      setQuickSavedSignature(null)
      setQuickSaveError(null)
      setShowEstimateMacros(
        prefill.protein != null || prefill.carbs != null || prefill.fat != null
      )
      setLogFoodMode("estimate")
      setLogFoodPhotoOpen(false)
    },
    [vacationBlocksLog, editingEntry]
  )

  function addCalories(n: number) {
    const cur = parseFloat(calories)
    const base = Number.isNaN(cur) ? 0 : cur
    setCalories(String(Math.round(base + n)))
  }

  const currentQuickSignature = [
    description.trim().toLowerCase(),
    calories.trim(),
    protein.trim(),
    carbs.trim(),
    fat.trim(),
  ].join("|")
  const quickFoodSaved =
    quickSavedMealId != null && quickSavedSignature === currentQuickSignature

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

    const effectiveSlot = mealSlot ?? currentMealSlot()
    pushDraftItem(
      createDraftItem({
        mealSlot: effectiveSlot,
        description: description.trim() || null,
        unitCalories: Math.round(cal),
        unitProtein: Number.isFinite(p) ? p : null,
        unitCarbs: Number.isFinite(c) ? c : null,
        unitFat: Number.isFinite(f) ? f : null,
        imageUrl: currentImageUrl,
        savedMealId: quickFoodSaved ? quickSavedMealId ?? undefined : undefined,
        oneOff: !quickFoodSaved,
      })
    )
    if (quickFoodSaved && quickSavedMealId) {
      void apiFetch(`/api/saved-meals?id=${quickSavedMealId}`, { method: "PATCH" })
        .then(() => fetchSavedMeals())
        .catch(() => {})
    }
    resetCurrentItemFields()
    setShowEstimateMacros(false)
    setLogFoodMode("saved")
  }

  function updateDraftItemQuantity(id: string, nextQuantity: number) {
    if (!Number.isFinite(nextQuantity) || nextQuantity < 0.5) return
    const quantity = Math.round(nextQuantity * 2) / 2
    setDraftMealItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, quantity } : item))
    )
  }

  function adjustDraftItemQuantity(id: string, delta: number) {
    setDraftMealItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item
        const next = Math.max(0.5, Math.round((item.quantity + delta) * 2) / 2)
        return { ...item, quantity: next }
      })
    )
  }

  function cancelEdit() {
    onEditingEntryChange?.(null)
    onEditingMealChange?.(null)
    setDraftMealItems([])
    resetCurrentItemFields()
    setMealSlot(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!calories) return

    if (editingEntry) {
      if (vacationBlocksEditingEntry) return
      const effectiveSlot = mealSlot ?? resolveMealSlot(editingEntry)
      const res = await apiFetch("/api/calories", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingEntry.id,
          date: editingEntry.date.split("T")[0],
          mealSlot: effectiveSlot,
          description: description || null,
          calories,
          protein: protein || null,
          carbs: carbs || null,
          fat: fat || null,
          imageUrl: currentImageUrl,
          portionAmount: editingEntry.portionAmount,
          portionUnit: editingEntry.portionUnit,
        }),
      })

      if (res.ok) {
        const updated = (await res.json()) as CalorieEntry
        onUpdated?.(updated)
        cancelEdit()
        onOpenChange(false)
      }
      return
    }
    addCurrentItemToMeal()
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
    const effectiveSlot = mealSlot ?? currentMealSlot()
    pushDraftItem(
      createDraftItem({
        mealSlot: effectiveSlot,
        description: meal.name,
        unitCalories: Math.round(meal.calories * portion.multiplier),
        unitProtein: meal.protein != null ? Math.round(meal.protein * portion.multiplier * 10) / 10 : null,
        unitCarbs: meal.carbs != null ? Math.round(meal.carbs * portion.multiplier * 10) / 10 : null,
        unitFat: meal.fat != null ? Math.round(meal.fat * portion.multiplier * 10) / 10 : null,
        imageUrl: meal.imageUrl,
        savedMealId: meal.id,
        portionAmount: portion.amount,
        portionUnit: portion.unit,
        fatsecret: fatsecretRefOfRow(meal, portion.multiplier),
      })
    )
    setFlashSavedMealId(meal.id)
    window.setTimeout(() => setFlashSavedMealId(null), 900)
    void apiFetch(`/api/saved-meals?id=${meal.id}`, { method: "PATCH" })
      .then(() => fetchSavedMeals())
      .catch(() => {})
  }

  function handleUseFrequentFood(
    food: FrequentFoodSuggestion,
    portion: PortionSelection,
  ) {
    if (vacationBlocksLog) return
    const effectiveSlot = mealSlot ?? currentMealSlot()
    pushDraftItem(
      createDraftItem({
        mealSlot: effectiveSlot,
        description: food.name,
        unitCalories: Math.round(food.calories * portion.multiplier),
        unitProtein:
          food.protein != null
            ? Math.round(food.protein * portion.multiplier * 10) / 10
            : null,
        unitCarbs:
          food.carbs != null
            ? Math.round(food.carbs * portion.multiplier * 10) / 10
            : null,
        unitFat:
          food.fat != null
            ? Math.round(food.fat * portion.multiplier * 10) / 10
            : null,
        imageUrl: food.imageUrl,
        portionAmount: portion.amount,
        portionUnit: portion.unit,
        fatsecret: fatsecretRefOfRow(food, portion.multiplier),
      }),
    )
  }

  function handleUseRecipe(recipe: Recipe) {
    if (vacationBlocksLog) return
    const effectiveSlot = mealSlot ?? currentMealSlot()
    const nextItems = recipe.ingredients.map((ingredient) =>
      createDraftItem({
        mealSlot: effectiveSlot,
        description: ingredient.name,
        unitCalories: ingredient.calories,
        unitProtein: ingredient.protein,
        unitCarbs: ingredient.carbs,
        unitFat: ingredient.fat,
        imageUrl: ingredient.imageUrl,
        recipeId: recipe.id,
        portionAmount: ingredient.portionAmount,
        portionUnit: ingredient.portionUnit,
        fatsecret: fatsecretRefOfRow(ingredient),
      }),
    )
    setDraftMealItems((current) => [...current, ...nextItems])
    if (nextItems[0]) setLastAddedDraftId(nextItems[0].id)
    void apiFetch(`/api/recipes?id=${recipe.id}`, { method: "PATCH" })
      .then(() => fetchRecipes())
      .catch(() => {})
  }

  function openEditSavedMeal(meal: SavedMeal) {
    setSaveMealError(null)
    setShowCreateMeal(false)
    setEditingSavedMealId(meal.id)
    setEditSavedError(null)
    setEditSavedName(meal.name)
    setEditSavedCal(String(meal.calories))
    setEditSavedProtein(meal.protein != null ? String(meal.protein) : "")
    setEditSavedCarbs(meal.carbs != null ? String(meal.carbs) : "")
    setEditSavedFat(meal.fat != null ? String(meal.fat) : "")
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
      const res = await apiFetch(`/api/saved-meals?id=${editingSavedMealId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editSavedName.trim(),
          mealTags: editSavedTags,
          foodCategory: editSavedCategory,
          calories: editSavedCal,
          protein: editSavedProtein || null,
          carbs: editSavedCarbs || null,
          fat: editSavedFat || null,
        }),
      })
      if (!res.ok) {
        let message = "Could not update meal."
        try {
          const err = await res.json()
          if (err && typeof err.error === "string") message = err.error
        } catch {
          /* ignore */
        }
        setEditSavedError(message)
        return
      }
      await fetchSavedMeals()
      cancelEditSavedMeal()
    } catch {
      setEditSavedError("Could not save food. Check your connection and try again.")
    } finally {
      setSavingSavedMealEdit(false)
    }
  }

  async function handlePostMealToDay() {
    if (
      (vacationBlocksLog && !editingMeal) ||
      (draftMealItems.length === 0 && !editingMeal) ||
      vacationBlocksEditingEntry ||
      postingMeal
    ) return
    setPostingMeal(true)
    setPostMealError(null)
    try {
      const date = editingMeal?.entries[0]?.date.split("T")[0] ?? today
      const entries = draftMealItems.map((item) => {
        const totals = draftMealItemTotals(item)
        return {
          ...(item.entryId ? { id: item.entryId } : {}),
          date,
          mealSlot: mealSlot ?? item.mealSlot,
          description: item.description,
          calories: totals.calories,
          protein: totals.protein,
          carbs: totals.carbs,
          fat: totals.fat,
          imageUrl: item.imageUrl ?? null,
          portionAmount:
            item.portionAmount != null
              ? Math.round(item.portionAmount * item.quantity * 100) / 100
              : item.quantity,
          portionUnit: item.portionUnit ?? "serving",
          oneOff: item.oneOff === true,
          ...fatsecretRequestFields(item.fatsecret, item.quantity),
        }
      })
      const response = await apiFetch("/api/calories", {
        method: editingMeal ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries,
          ...(editingMeal
            ? {
                deleteIds: editingMeal.entries
                  .map((entry) => entry.id)
                  .filter((id) => !draftMealItems.some((item) => item.entryId === id)),
              }
            : {}),
        }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setPostMealError(
          data && typeof data.error === "string"
            ? data.error
            : editingMeal
              ? "Your meal could not be updated. Nothing was changed."
              : "Your meal could not be posted. Nothing was changed.",
        )
        return
      }
      const created = (await response.json()) as CalorieEntry[]
      if (editingMeal) {
        onMealUpdated?.(created, editingMeal.entries.map((entry) => entry.id))
        onEditingMealChange?.(null)
      } else {
        onPosted?.(created)
      }
      setDraftMealItems([])
      onOpenChange(false)
    } catch {
      setPostMealError("Your meal could not be posted. Check your connection and try again.")
    } finally {
      setPostingMeal(false)
    }
  }

  async function handleRecipeImage(file: File) {
    if (recipeImageUploading) return
    setRecipeError(null)
    setRecipeImageUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const response = await apiFetch("/api/recipes/upload", {
        method: "POST",
        body: formData,
      })
      const data = await response.json()
      if (!response.ok || typeof data.url !== "string") {
        setRecipeError(
          typeof data.error === "string" ? data.error : "Picture upload failed.",
        )
        return
      }
      setRecipeImageUrl(data.url)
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
      const ingredients = draftMealItems.map((item) => {
        const totals = draftMealItemTotals(item)
        return {
          name: item.description || "Recipe ingredient",
          ...totals,
          portionAmount:
            item.portionAmount != null
              ? Math.round(item.portionAmount * item.quantity * 100) / 100
              : item.quantity,
          portionUnit: item.portionUnit ?? "serving",
          imageUrl: item.imageUrl ?? null,
          ...fatsecretRequestFields(item.fatsecret, item.quantity),
        }
      })
      const response = await apiFetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: recipeName.trim(),
          mealTags: [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot ?? draftMealItems[0]?.mealSlot ?? currentMealSlot()]],
          imageUrl: recipeImageUrl,
          ingredients,
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setRecipeError(
          data && typeof data.error === "string"
            ? data.error
            : "Could not save recipe.",
        )
        return false
      }
      setRecipes((current) => [
        data as Recipe,
        ...current.filter((recipe) => recipe.id !== data.id),
      ])
      resetRecipeCreator()
      return true
    } finally {
      setRecipeSaving(false)
    }
  }

  async function handleDeleteRecipe(recipe: Recipe) {
    const response = await apiFetch(`/api/recipes?id=${recipe.id}`, {
      method: "DELETE",
    })
    if (response.ok) {
      setRecipes((current) => current.filter((item) => item.id !== recipe.id))
    }
  }

  async function handleCreateMeal() {
    setSaveMealError(null)
    if (!newMealName.trim() || !newMealCal.trim()) return
    if (newMealTags.length === 0) {
      setSaveMealError("Pick at least one meal tag (breakfast, lunch, …).")
      return
    }

    const res = await apiFetch("/api/saved-meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newMealName.trim(),
        mealTags: newMealTags,
        foodCategory: newMealCategory,
        calories: newMealCal,
        protein: newMealProtein || null,
        carbs: newMealCarbs || null,
        fat: newMealFat || null,
      }),
    })

    if (!res.ok) {
      let message = "Could not save meal."
      try {
        const err = await res.json()
        if (err && typeof err.error === "string") message = err.error
      } catch {
        /* ignore */
      }
      setSaveMealError(message)
      return
    }

    await fetchSavedMeals()
    setShowCreateMeal(false)
    setNewMealName("")
    setNewMealCal("")
    setNewMealProtein("")
    setNewMealCarbs("")
    setNewMealFat("")
    setNewMealTags(mealSlot ? [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot]] : [])
    setNewMealCategory("meal")
  }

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
      const tags = [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot ?? currentMealSlot()]]
      const foodCategory = inferSavedFoodCategory({
        name,
        mealType: tags.join(","),
        calories: cal,
      })
      const payload = {
        name,
        mealTags: tags,
        foodCategory,
        calories: cal,
        protein: protein || null,
        carbs: carbs || null,
        fat: fat || null,
        imageUrl: currentImageUrl,
      }

      if (quickSavedMealId) {
        const res = await apiFetch(`/api/saved-meals?id=${quickSavedMealId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
        if (!res.ok) {
          setQuickSaveError("Could not update this saved food.")
          return
        }
        const saved = (await res.json()) as SavedMeal
        setSavedMeals((current) =>
          current.map((meal) => (meal.id === saved.id ? { ...meal, ...saved } : meal)),
        )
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

      const res = await apiFetch("/api/saved-meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        let message = "Could not save food."
        try {
          const err = await res.json()
          if (err && typeof err.error === "string") message = err.error
        } catch {
          /* ignore */
        }
        setQuickSaveError(message)
        return
      }
      const saved = (await res.json()) as SavedMeal
      setSavedMeals((current) => [saved, ...current.filter((meal) => meal.id !== saved.id)])
      setQuickSavedMealId(saved.id)
      setQuickSavedSignature(currentQuickSignature)
    } catch {
      setQuickSaveError("Could not save food. Check your connection and try again.")
    } finally {
      setQuickSaveBusy(false)
    }
  }

  async function handleSaveSearchFood(food: CatalogFoodResult): Promise<boolean> {
    if (food.calories == null || food.calories <= 0) return false
    const roundedCalories = Math.round(food.calories)
    const name = food.brand_name ? `${food.food_name} (${food.brand_name})` : food.food_name
    const existing = savedMeals.find(
      (meal) =>
        meal.name.toLowerCase() === name.toLowerCase() && meal.calories === roundedCalories,
    )
    if (existing) {
      setFlashSavedMealId(existing.id)
      return true
    }

    const res = await apiFetch("/api/saved-meals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        mealTags: [LEGACY_MEAL_TYPE_FOR_SLOT[mealSlot ?? currentMealSlot()]],
        calories: roundedCalories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        imageUrl: food.image_url ?? null,
        servingAmount: 1,
        servingUnit: "serving",
        servingWeightG: food.serving_size_g,
        ...fatsecretRequestFields(fatsecretRefOfFood(food)),
      }),
    })
    if (!res.ok) return false
    const saved = (await res.json()) as SavedMeal
    setSavedMeals((current) => [saved, ...current.filter((meal) => meal.id !== saved.id)])
    setFlashSavedMealId(saved.id)
    return true
  }

  function requestDeleteSavedMeal(id: string, name: string) {
    setPendingSavedDelete({ id, name })
  }

  async function executePendingSavedDelete() {
    if (!pendingSavedDelete || pendingSavedDeleteBusy) return
    setPendingSavedDeleteBusy(true)
    try {
      const id = pendingSavedDelete.id
      const res = await apiFetch(`/api/saved-meals?id=${id}`, { method: "DELETE" })
      if (res.ok) {
        window.dispatchEvent(new Event("grid:food-suggestions-changed"))
        setSavedMeals((prev) => prev.filter((m) => m.id !== id))
        setEditingSavedMealId((cur) => (cur === id ? null : cur))
        // Keep the draft nutrition snapshot; deleting a library item must not
        // silently remove food the user is about to log.
        setDraftMealItems((prev) => prev.map((i) => i.savedMealId === id ? { ...i, savedMealId: undefined } : i))
      }
      if (!res.ok) {
        setEditSavedError("Could not delete food. Please try again.")
        return
      }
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
    setMealSlot,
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
    currentImageUrl,
    lastAddedDraftId,
    updateDraftItemQuantity,
    adjustDraftItemQuantity,
    savedMeals,
    recipes,
    savedMealSearch,
    setSavedMealSearch,
    savedMealCategory,
    setSavedMealCategory,
    savedMealCategoryCounts,
    showCreateMeal,
    setShowCreateMeal,
    newMealName,
    setNewMealName,
    newMealCal,
    setNewMealCal,
    newMealProtein,
    setNewMealProtein,
    newMealCarbs,
    setNewMealCarbs,
    newMealFat,
    setNewMealFat,
    newMealTags,
    setNewMealTags,
    newMealCategory,
    setNewMealCategory,
    editingSavedMealId,
    setEditingSavedMealId,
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
    editSavedTags,
    setEditSavedTags,
    editSavedCategory,
    setEditSavedCategory,
    editSavedError,
    savingSavedMealEdit,
    quickFoodSaved,
    quickSaveBusy,
    quickSaveError,
    saveMealError,
    setSaveMealError: setSaveMealError,
    logFoodMode,
    setLogFoodMode,
    logFoodPhotoOpen,
    setLogFoodPhotoOpen,
    showEstimateMacros,
    setShowEstimateMacros,
    flashSavedMealId,
    postingMeal,
    postMealError,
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
    displayedSavedMeals,
    estimateCalDisplay,
    draftTotals,
    savedMealCountsInDraft,
    handleFoodSelect,
    handlePhotoPrefill,
    addCalories,
    handleSubmit,
    handleUseSavedMeal,
    handleUseFrequentFood,
    handleUseRecipe,
    openEditSavedMeal,
    cancelEditSavedMeal,
    handleUpdateSavedMeal,
    handlePostMealToDay,
    handleCreateMeal,
    handleSaveCurrentAsFrequent,
    handleSaveSearchFood,
    handleRecipeImage,
    handleSaveRecipe,
    resetRecipeCreator,
    handleDeleteRecipe,
    requestDeleteSavedMeal,
    cancelEdit,
    pendingSavedDelete,
    setPendingSavedDelete,
    pendingSavedDeleteBusy,
    executePendingSavedDelete,
  }
}

export type LogFoodDialogState = ReturnType<typeof useLogFoodDialog>
