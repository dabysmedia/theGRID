/**
 * Finding a food: the Search shelves (favorites, this block's picks, recents,
 * and, while typing, the user's own foods above the food database) and the
 * Library (saved foods by category, recipes, restaurant menus). Tapping a food
 * opens its portion; the + adds it at its usual portion. Port of
 * src/components/calories/UnifiedFoodSearch.tsx; the results are one FlatList.
 */
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  PencilLine,
  Plus,
  Search,
  Store,
  Utensils,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, FlatList, Keyboard, ScrollView, StyleSheet, View } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated"

import {
  foodSearchRelevance,
  normalizeFoodSearchText,
  rankByFoodSearch,
} from "@/lib/calories/food-search-ranking"
import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import type { Recipe, SavedMeal } from "@/lib/calories/log-food"
import { MEAL_SLOT_LABEL, type MealSlot } from "@/lib/calories/meal-slots"
import {
  availableFoodUnits,
  convertFoodAmount,
  foodPortionMultiplier,
  isFoodMeasurementUnit,
  type FoodMeasurementUnit,
} from "@/lib/calories/measurements"
import {
  categoryFromSearchQuery,
  groupBySavedFoodCategory,
  inferSavedFoodCategory,
  type SavedFoodCategory,
} from "@/lib/calories/saved-food-category"

import { apiFetch } from "~/api/client"
import { Tx } from "~/features/hub/areas/food/parts"
import {
  CategoryChips,
  FOOD_PRIMARY,
  FavoriteArtwork,
  FoodArtwork,
  FoodRow,
  GUTTER,
  GroupLabel,
  RowAccessory,
  SectionHeading,
} from "~/features/foodlog/parts"
import { PortionView, type PortionBasis } from "~/features/foodlog/PortionView"
import { Pulse, Reveal, Settle, useHeld, useSwapped } from "~/features/profile/motion"
import type { CatalogFoodResult, PortionSelection } from "~/features/foodlog/types"
import { colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { ease, easeGlide, enter } from "~/ui/motion"

type SelectedFood =
  | { kind: "catalog"; food: CatalogFoodResult }
  | { kind: "saved"; food: SavedMeal }
  | { kind: "frequent"; food: FrequentFoodSuggestion }

/** Which shelf of foods the composer is showing. */
export type FoodBrowseMode = "search" | "library"

/** A match from the user's own foods, ranked across history and saved foods. */
type LocalHit =
  | { kind: "frequent"; food: FrequentFoodSuggestion; score: number }
  | { kind: "saved"; food: SavedMeal; score: number }

type CategoryFilter = "all" | SavedFoodCategory
type CategoryOption = { id: SavedFoodCategory; label: string; count: number }

type FoodItem = {
  type: "food"
  key: string
  name: string
  calories: number | null
  protein: number | null
  fat: number | null
  carbs: number | null
  portion: string | null
  image: string | null
  recipe?: boolean
  /** What the row opens and adds. */
  target: SelectedFood | { kind: "recipe"; recipe: Recipe }
  accessory: "edit" | "hide" | "save" | null
}

/** One row of the results list. `gap` marks the first row of a shelf. */
type BrowseItem =
  | { type: "hiddenList"; key: string }
  | {
      type: "heading"
      key: string
      icon: LucideIcon
      title: string
      caption?: string
      action?: "newRecipe" | "restaurants"
      gap: boolean
    }
  | { type: "chips"; key: string; scope: "library" | "catalog"; options: CategoryOption[] }
  | { type: "group"; key: string; label: string }
  | { type: "favorites"; key: string; gap: boolean }
  | { type: "note"; key: string; text: string }
  | { type: "skeleton"; key: string }
  | { type: "catalogError"; key: string; message: string }
  | { type: "empty"; key: string }
  | FoodItem

function catalogCategoryOf(food: CatalogFoodResult): SavedFoodCategory {
  return inferSavedFoodCategory({
    name: [food.brand_name, food.food_name].filter(Boolean).join(" "),
    calories: food.calories,
  })
}

function portionLabel(food: FrequentFoodSuggestion): string {
  const rounded = Math.round((food.portionAmount || 1) * 100) / 100
  return `${rounded} ${food.portionUnit}`
}

function frequentUnit(food: FrequentFoodSuggestion): FoodMeasurementUnit {
  return isFoodMeasurementUnit(food.portionUnit) ? food.portionUnit : "serving"
}

const nameOf = (selected: SelectedFood) => (selected.kind === "catalog" ? selected.food.food_name : selected.food.name)

export function FoodBrowser({
  savedMeals,
  recipes,
  mealSlot,
  query,
  mode,
  barcodeScan,
  suggestionRevision,
  onSuggestionsChanged,
  onOpenRestaurants,
  onCreateRecipe,
  onAddCatalog,
  onAddSaved,
  onAddFrequent,
  onAddRecipe,
  onSaveCatalog,
  onEditSaved,
  onPortionChange,
}: {
  savedMeals: SavedMeal[]
  recipes: Recipe[]
  /** Time block the picked food will be logged into. */
  mealSlot: MealSlot
  /** Search text, owned by the composer above the results. */
  query: string
  mode: FoodBrowseMode
  /** A read barcode. Carries an id so scanning the same code twice still re-runs the lookup. */
  barcodeScan: { code: string; id: number } | null
  /** Changes when the suggestions should be read again. */
  suggestionRevision: number
  onSuggestionsChanged: () => void
  /** Opens the restaurant menus from the Library's shelf. */
  onOpenRestaurants: () => void
  /** Opens the recipe builder from the Library's Recipes shelf. */
  onCreateRecipe: () => void
  onAddCatalog: (food: CatalogFoodResult, portion: PortionSelection) => void
  onAddSaved: (food: SavedMeal, portion: PortionSelection) => void
  onAddFrequent: (food: FrequentFoodSuggestion, portion: PortionSelection) => void
  onAddRecipe: (recipe: Recipe) => void
  onSaveCatalog: (food: CatalogFoodResult) => Promise<boolean>
  onEditSaved: (food: SavedMeal) => void
  /** The portion view took over (the composer hides its tabs, search field and tray). */
  onPortionChange: (open: boolean) => void
}) {
  const [catalog, setCatalog] = useState<CatalogFoodResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<SelectedFood | null>(null)
  const [customWeight, setCustomWeight] = useState("")
  const [amount, setAmount] = useState("1")
  const [unit, setUnit] = useState<FoodMeasurementUnit>("serving")
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set())
  const [picks, setPicks] = useState<FrequentFoodSuggestion[]>([])
  const [recent, setRecent] = useState<FrequentFoodSuggestion[]>([])
  const [library, setLibrary] = useState<FrequentFoodSuggestion[]>([])
  const [hiddenFoods, setHiddenFoods] = useState<string[]>([])
  const [hiddenListOpen, setHiddenListOpen] = useState(false)
  const [hiddenName, setHiddenName] = useState<string | null>(null)
  const [suggestionBusy, setSuggestionBusy] = useState(false)
  const [suggestionError, setSuggestionError] = useState<string | null>(null)
  const [addedName, setAddedName] = useState<string | null>(null)
  const [libraryCategory, setLibraryCategory] = useState<CategoryFilter>("all")
  // The database filter belongs to one search: typing something else shows everything again.
  const [catalogFilter, setCatalogFilter] = useState<{ query: string; value: CategoryFilter }>({ query: "", value: "all" })
  const requestRef = useRef(0)
  const frequentRequestRef = useRef(0)

  const catalogCategory = catalogFilter.query === query ? catalogFilter.value : "all"
  // Held so each feedback line folds away with its words still on it.
  const heldError = useHeld(suggestionError)
  const heldHidden = useHeld(hiddenName)
  const heldAdded = useHeld(addedName)
  const slotLabel = MEAL_SLOT_LABEL[mealSlot]

  useEffect(() => {
    if (!addedName) return
    const timer = setTimeout(() => setAddedName(null), 2200)
    return () => clearTimeout(timer)
  }, [addedName])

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

  useEffect(() => {
    const requestId = ++frequentRequestRef.current
    const list = (value: unknown) => (Array.isArray(value) ? value : [])
    void apiFetch(`/api/calories/frequent?slot=${encodeURIComponent(mealSlot)}`)
      .then(async (response) => {
        const data = (await response.json()) as Record<string, unknown> | null
        if (requestId !== frequentRequestRef.current) return
        const ok = response.ok && data != null
        setHiddenFoods(ok ? (list(data.hiddenNames) as string[]) : [])
        setPicks(ok ? (list(data.picks) as FrequentFoodSuggestion[]) : [])
        setRecent(ok ? (list(data.recent) as FrequentFoodSuggestion[]) : [])
        setLibrary(ok ? (list(data.library) as FrequentFoodSuggestion[]) : [])
      })
      .catch(() => {
        if (requestId !== frequentRequestRef.current) return
        setPicks([])
        setRecent([])
        setLibrary([])
      })
  }, [mealSlot, suggestionRevision])

  async function searchCatalog(value: string, barcode = false) {
    const trimmed = value.trim()
    if (!barcode && trimmed.length < 2) {
      setCatalog([])
      return
    }
    const requestId = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const response = await apiFetch(`/api/food-search?${barcode ? "barcode" : "q"}=${encodeURIComponent(trimmed)}`)
      const data = (await response.json()) as { foods?: unknown; error?: unknown } | null
      if (requestId !== requestRef.current) return
      setCatalog(Array.isArray(data?.foods) ? (data.foods as CatalogFoodResult[]) : [])
      if (!response.ok || data?.error) {
        setError(typeof data?.error === "string" ? data.error : "Food search is unavailable.")
      }
    } catch {
      if (requestId !== requestRef.current) return
      setCatalog([])
      setError("Food search is unavailable.")
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }
  // The effects below only ever need the latest version of the search.
  const searchRef = useRef(searchCatalog)
  useEffect(() => {
    searchRef.current = searchCatalog
  })

  // Typing searches the food database once it pauses, as on the web (260ms).
  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2 || mode !== "search") {
      requestRef.current += 1
      setCatalog([])
      setLoading(false)
      setError(null)
      return
    }
    // A bare run of digits is a barcode: that lookup is the scan's, not the typing's.
    if (/^\d{4,18}$/.test(trimmed)) return
    const timeout = setTimeout(() => void searchRef.current(trimmed), 260)
    return () => clearTimeout(timeout)
  }, [mode, query])

  const scanId = barcodeScan?.id
  const scanCode = barcodeScan?.code
  useEffect(() => {
    if (scanId == null || scanCode == null) return
    void searchRef.current(scanCode, true)
  }, [scanId, scanCode])

  useEffect(() => {
    onPortionChange(selected != null)
  }, [selected, onPortionChange])
  useEffect(() => () => onPortionChange(false), [onPortionChange])

  const localQuery = query.trim()
  const categoryQuery = categoryFromSearchQuery(localQuery)

  const matchingSaved = (() => {
    if (!localQuery) {
      return [...savedMeals].sort((left, right) => right.useCount - left.useCount || left.name.localeCompare(right.name))
    }
    const ranked = rankByFoodSearch(savedMeals, localQuery, (food) => ({ name: food.name }), 20)
    if (!categoryQuery) return ranked
    const seen = new Set(ranked.map((food) => food.id))
    const categorized = savedMeals.filter((food) => food.foodCategory === categoryQuery && !seen.has(food.id))
    return [...ranked, ...categorized].slice(0, 24)
  })()

  const matchingRecipes = !localQuery
    ? recipes
    : rankByFoodSearch(
        recipes,
        localQuery,
        (recipe) => ({ name: recipe.name, extra: recipe.ingredients.map((ingredient) => ingredient.name).join(" ") }),
        20,
      )

  /**
   * While searching, everything the user already eats collapses into one
   * ranked list: their own history and saved foods together, scored against
   * the same relevance function and shown above the food database.
   */
  const yourFoods = ((): LocalHit[] => {
    if (!localQuery) return []
    const score = (name: string) =>
      foodSearchRelevance({ food_name: name, brand_name: null, serving_description: null }, localQuery)
    const hits: LocalHit[] = []
    for (const food of savedMeals) {
      const relevance = score(food.name)
      const categoryHit = categoryQuery != null && food.foodCategory === categoryQuery
      // Saved foods are deliberate picks, so they edge out a bare log.
      if (relevance != null || categoryHit) {
        hits.push({ kind: "saved", food, score: (relevance ?? 48) + 25 + (categoryHit ? 12 : 0) })
      }
    }
    for (const food of library) {
      const relevance = score(food.name)
      // A food logged many times is more likely the one being reached for.
      if (relevance != null) hits.push({ kind: "frequent", food, score: relevance + Math.min(food.logCount, 10) * 4 })
    }
    const seen = new Set<string>()
    return hits
      .sort((left, right) => right.score - left.score)
      .filter((hit) => {
        const key = normalizeFoodSearchText(hit.food.name)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, 12)
  })()

  /* ── portion ──────────────────────────────────────────── */

  const typedWeight = Number(customWeight) > 0 ? Number(customWeight) : null
  const selectedBasis: PortionBasis | null = !selected
    ? null
    : selected.kind === "catalog"
      ? {
          amount: 1,
          unit: "serving",
          weightG: selected.food.serving_size_g || typedWeight,
          calories: selected.food.calories,
          protein: selected.food.protein,
          carbs: selected.food.carbs,
          fat: selected.food.fat,
        }
      : {
          amount: selected.kind === "frequent" ? selected.food.portionAmount || 1 : selected.food.servingAmount || 1,
          unit: selected.kind === "frequent" ? frequentUnit(selected.food) : selected.food.servingUnit || "serving",
          weightG: (selected.kind === "frequent" ? null : selected.food.servingWeightG) || typedWeight,
          calories: selected.food.calories,
          protein: selected.food.protein,
          carbs: selected.food.carbs,
          fat: selected.food.fat,
        }

  const numericAmount = Number(amount)
  const multiplier =
    selectedBasis == null
      ? null
      : foodPortionMultiplier({
          amount: numericAmount,
          unit,
          basisAmount: selectedBasis.amount,
          basisUnit: selectedBasis.unit,
          servingWeightG: selectedBasis.weightG,
        })

  function openPortion(next: SelectedFood) {
    setCustomWeight("")
    const basisUnit =
      next.kind === "catalog" ? "serving" : next.kind === "frequent" ? frequentUnit(next.food) : next.food.servingUnit || "serving"
    const basisAmount =
      next.kind === "catalog" ? 1 : next.kind === "frequent" ? next.food.portionAmount || 1 : next.food.servingAmount || 1
    Keyboard.dismiss()
    setSelected(next)
    const weight =
      next.kind === "catalog" ? next.food.serving_size_g : next.kind === "saved" ? next.food.servingWeightG : null
    const grams = convertFoodAmount(basisAmount, basisUnit, "g", weight)
    setUnit(grams != null ? "g" : basisUnit)
    setAmount(String(grams ?? basisAmount))
  }

  function confirmPortion() {
    if (!selected || multiplier == null || multiplier <= 0) return
    Keyboard.dismiss()
    setAddedName(nameOf(selected))
    const portion = { amount: numericAmount, unit, multiplier }
    if (selected.kind === "catalog") onAddCatalog(selected.food, portion)
    else if (selected.kind === "saved") onAddSaved(selected.food, portion)
    else onAddFrequent(selected.food, portion)
    setSelected(null)
  }

  /** The + button logs the food at its usual portion, with no extra screen. */
  function addNow(next: SelectedFood) {
    setAddedName(nameOf(next))
    if (next.kind === "catalog") {
      onAddCatalog(next.food, { amount: 1, unit: "serving", multiplier: 1 })
    } else if (next.kind === "saved") {
      onAddSaved(next.food, {
        amount: next.food.servingAmount || 1,
        unit: next.food.servingUnit || "serving",
        multiplier: 1,
      })
    } else {
      onAddFrequent(next.food, { amount: next.food.portionAmount || 1, unit: frequentUnit(next.food), multiplier: 1 })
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

  // Search, Library and a food's details are separate views: each change settles the new one in.
  const viewSwapped = useSwapped(selected && selectedBasis ? "portion" : mode)

  if (selected && selectedBasis) {
    const image = selected.kind === "catalog" ? selected.food.image_url : selected.food.imageUrl
    return (
      <Settle key="portion" animate={viewSwapped} {...DETAIL_IN} style={styles.fill}>
        <PortionView
          name={nameOf(selected)}
          subtitle={
            selected.kind === "catalog"
              ? selected.food.brand_name || selected.food.serving_description
              : selected.kind === "frequent"
                ? `${selected.food.logCount} ${slotLabel.toLowerCase()} logs`
                : "Saved food"
          }
          artwork={<FoodArtwork src={image} label={nameOf(selected)} />}
          basis={selectedBasis}
          amount={amount}
          onAmount={setAmount}
          unit={unit}
          onUnit={setUnit}
          unitOptions={availableFoodUnits(selectedBasis.unit, selectedBasis.weightG)}
          customWeight={customWeight}
          onCustomWeight={setCustomWeight}
          multiplier={multiplier}
          slotLabel={slotLabel}
          onBack={() => {
            Keyboard.dismiss()
            setSelected(null)
          }}
          onConfirm={confirmPortion}
        />
      </Settle>
    )
  }

  /* ── browse / results ─────────────────────────────────── */

  const restaurantCatalog = catalog.filter((food) => food.source === "restaurant")
  const generalCatalog = catalog.filter((food) => food.source !== "restaurant")
  const catalogCategoryOptions = groupBySavedFoodCategory(generalCatalog, catalogCategoryOf)
  const visibleCatalog =
    catalogCategory === "all" ? generalCatalog : generalCatalog.filter((food) => catalogCategoryOf(food) === catalogCategory)
  const catalogGroups = groupBySavedFoodCategory(visibleCatalog, catalogCategoryOf)
  const savedCategoryOptions = groupBySavedFoodCategory(matchingSaved, (food) => food.foodCategory)
  const visibleSaved =
    libraryCategory === "all" ? matchingSaved : matchingSaved.filter((food) => food.foodCategory === libraryCategory)
  const savedGroups = groupBySavedFoodCategory(visibleSaved, (food) => food.foodCategory)
  const favorites = !localQuery ? matchingSaved.slice(0, 8) : []
  const showLibrary = mode === "library"
  const showSearchShelves = mode === "search"

  const savedRow = (food: SavedMeal, key: string): FoodItem => ({
    type: "food",
    key,
    name: food.name,
    calories: food.calories,
    protein: food.protein,
    fat: food.fat,
    carbs: food.carbs,
    portion: `${food.servingAmount} ${food.servingUnit}`,
    image: food.imageUrl,
    target: { kind: "saved", food },
    accessory: "edit",
  })
  const frequentRow = (food: FrequentFoodSuggestion, key: string): FoodItem => ({
    type: "food",
    key,
    name: food.name,
    calories: food.calories,
    protein: food.protein,
    fat: food.fat,
    carbs: food.carbs,
    portion: portionLabel(food),
    image: food.imageUrl,
    target: { kind: "frequent", food },
    accessory: "hide",
  })
  const catalogRow = (food: CatalogFoodResult): FoodItem => ({
    type: "food",
    key: `catalog-${food.food_id}`,
    name: food.food_name,
    calories: food.calories,
    protein: food.protein,
    fat: food.fat,
    carbs: food.carbs,
    portion: [food.brand_name, food.serving_description].filter(Boolean).join(" · "),
    image: food.image_url,
    target: { kind: "catalog", food },
    accessory: "save",
  })

  const items: BrowseItem[] = []
  let shelves = 0
  const heading = (
    key: string,
    icon: LucideIcon,
    title: string,
    extra: { caption?: string; action?: "newRecipe" | "restaurants" } = {},
  ) => {
    items.push({ type: "heading", key, icon, title, gap: shelves > 0, ...extra })
    shelves += 1
  }


  if (showLibrary) {
    if (hiddenFoods.length > 0) {
      items.push({ type: "hiddenList", key: "hidden-list" })
      shelves += 1
    }
    if (matchingSaved.length > 0) {
      heading("saved", Bookmark, "Saved foods", { caption: `${visibleSaved.length}` })
      const grouped = savedCategoryOptions.length > 1
      if (grouped) {
        items.push({
          type: "chips",
          key: "saved-chips",
          scope: "library",
          options: savedCategoryOptions.map((group) => ({ id: group.id, label: group.label, count: group.items.length })),
        })
      }
      for (const group of savedGroups) {
        if (libraryCategory === "all" && grouped) items.push({ type: "group", key: `saved-group-${group.id}`, label: group.label })
        for (const food of group.items) items.push(savedRow(food, `saved-${food.id}`))
      }
    }
    heading("recipes", BookOpen, "Recipes", { action: "newRecipe" })
    if (matchingRecipes.length === 0) {
      items.push({
        type: "note",
        key: "recipes-empty",
        text: "Build a recipe once — the ingredients, the photo, the totals — then log the whole thing in a tap.",
      })
    }
    for (const recipe of matchingRecipes) {
      items.push({
        type: "food",
        key: `recipe-${recipe.id}`,
        name: recipe.name,
        calories: recipe.calories,
        protein: recipe.protein,
        fat: recipe.fat,
        carbs: recipe.carbs,
        portion: `${recipe.ingredients.length} ingredient${recipe.ingredients.length === 1 ? "" : "s"}`,
        image: recipe.imageUrl,
        recipe: true,
        target: { kind: "recipe", recipe },
        accessory: null,
      })
    }
    heading("restaurants", Store, "Restaurant menus", { action: "restaurants" })
  }

  if (showSearchShelves) {
    if (!localQuery && favorites.length > 0) {
      items.push({ type: "favorites", key: "favorites", gap: shelves > 0 })
      shelves += 1
    }
    // Searching: one ranked list of foods the user already eats.
    if (localQuery && yourFoods.length > 0) {
      heading("yours", Utensils, "Your foods", { caption: `${yourFoods.length} saved or logged` })
      for (const hit of yourFoods) {
        items.push(
          hit.kind === "saved"
            ? savedRow(hit.food, `yours-saved-${hit.food.id}`)
            : frequentRow(hit.food, `yours-log-${hit.food.id}`),
        )
      }
    }
    // Idle: the block's regulars, then what was logged most recently.
    if (!localQuery && picks.length > 0) {
      heading("picks", Utensils, `${slotLabel} picks`, { caption: "Learned from your history" })
      for (const food of picks) items.push(frequentRow(food, `pick-${food.id}`))
    }
    if (!localQuery && recent.length > 0) {
      heading("recent", Utensils, "Recent", { caption: "Most recently logged" })
      for (const food of recent) {
        if (!picks.some((pick) => pick.id === food.id)) items.push(frequentRow(food, `recent-${food.id}`))
      }
    }
    if (restaurantCatalog.length > 0) {
      heading("restaurant-matches", Store, "Restaurant menus", { caption: `${restaurantCatalog.length} matches` })
      for (const food of restaurantCatalog) items.push(catalogRow(food))
    }
    if (generalCatalog.length > 0 || loading || error) {
      heading("database", Search, "Food database", {
        caption: loading ? "Searching…" : `${visibleCatalog.length} matches`,
      })
      if (loading && catalog.length === 0) {
        for (const index of [0, 1, 2]) items.push({ type: "skeleton", key: `skeleton-${index}` })
      }
      if (error) items.push({ type: "catalogError", key: "catalog-error", message: error })
      const grouped = catalogCategoryOptions.length > 1
      if (grouped) {
        items.push({
          type: "chips",
          key: "catalog-chips",
          scope: "catalog",
          options: catalogCategoryOptions.map((group) => ({ id: group.id, label: group.label, count: group.items.length })),
        })
      }
      for (const group of catalogGroups) {
        if (catalogCategory === "all" && grouped) items.push({ type: "group", key: `catalog-group-${group.id}`, label: group.label })
        for (const food of group.items) items.push(catalogRow(food))
      }
    }
  }

  const nothingToShow =
    !loading &&
    !showLibrary &&
    yourFoods.length === 0 &&
    picks.length === 0 &&
    recent.length === 0 &&
    matchingSaved.length === 0 &&
    matchingRecipes.length === 0 &&
    catalog.length === 0
  if (nothingToShow) items.push({ type: "empty", key: "empty" })

  function renderFood(item: FoodItem) {
    const { target, name, calories, protein, fat, carbs, portion, image, recipe } = item
    const row = { name, calories, protein, fat, carbs, portion, image, recipe }
    if (target.kind === "recipe") {
      const add = () => {
        setAddedName(target.recipe.name)
        onAddRecipe(target.recipe)
      }
      return (
        <Animated.View entering={rowIn}>
          <FoodRow {...row} onOpen={add} onAdd={add} />
        </Animated.View>
      )
    }
    const accessory =
      target.kind === "saved" ? (
        <RowAccessory icon={PencilLine} label={`Edit ${target.food.name}`} onPress={() => onEditSaved(target.food)} />
      ) : target.kind === "frequent" ? (
        <RowAccessory
          icon={EyeOff}
          tone={0.5}
          disabled={suggestionBusy}
          label={`Hide ${target.food.name} from suggestions`}
          onPress={() => void changeSuggestion(target.food.name, true)}
        />
      ) : (
        <SaveCatalogButton
          food={target.food}
          saving={savingId === target.food.food_id}
          saved={savedIds.has(target.food.food_id)}
          onSave={(food) => void saveCatalogFood(food)}
        />
      )
    return (
      <Animated.View entering={rowIn}>
        <FoodRow {...row} onOpen={() => openPortion(target)} onAdd={() => addNow(target)} accessory={accessory} />
      </Animated.View>
    )
  }

  function renderItem({ item }: { item: BrowseItem }) {
    switch (item.type) {
      case "food":
        return renderFood(item)
      case "hiddenList":
        return (
          <View style={styles.hiddenList}>
            <Press
              onPress={() => setHiddenListOpen((open) => !open)}
              pressedOpacity={0.6}
              accessibilityState={{ expanded: hiddenListOpen }}
              style={styles.hiddenSummary}
            >
              <Chevron open={hiddenListOpen} />
              <T v="sm" c={colors.mutedForeground}>
                Hidden suggestions · {hiddenFoods.length}
              </T>
            </Press>
            <Collapse open={hiddenListOpen} lazy duration={240}>
              <T v="xs" c={colors.mutedForeground} style={styles.hiddenCaption}>
                These foods remain in your past logs.
              </T>
              {hiddenFoods.map((name) => (
                <View key={name} style={styles.hiddenRow}>
                  <T v="sm" numberOfLines={1} style={[styles.fill, styles.capitalize]}>
                    {name}
                  </T>
                  <Press
                    onPress={() => void changeSuggestion(name, false)}
                    disabled={suggestionBusy}
                    pressedOpacity={0.6}
                    accessibilityLabel={`Restore ${name}`}
                    style={styles.textButton}
                  >
                    <T v="sm" c={FOOD_PRIMARY}>
                      Restore
                    </T>
                  </Press>
                </View>
              ))}
            </Collapse>
          </View>
        )
      case "heading":
        if (item.action === "restaurants") {
          return (
            <Press
              onPress={onOpenRestaurants}
              pressedOpacity={0.6}
              accessibilityLabel="Restaurant menus"
              style={item.gap && styles.shelfGap}
            >
              <SectionHeading
                icon={item.icon}
                title={item.title}
                trailing={<ChevronRight size={sp(3.5)} color={mutedFg(0.5)} strokeWidth={2} />}
              />
            </Press>
          )
        }
        return (
          <View style={item.gap && styles.shelfGap}>
            <SectionHeading
              icon={item.icon}
              title={item.title}
              caption={item.caption}
              trailing={
                item.action === "newRecipe" ? (
                  <Press onPress={onCreateRecipe} accessibilityLabel="New recipe" hitSlop={8} style={styles.newPill}>
                    <Plus size={sp(3)} color={fg(0.75)} strokeWidth={2} />
                    <T v="hudMicro" c={fg(0.75)}>
                      New
                    </T>
                  </Press>
                ) : undefined
              }
            />
          </View>
        )
      case "chips":
        return item.scope === "library" ? (
          <CategoryChips value={libraryCategory} options={item.options} onChange={setLibraryCategory} />
        ) : (
          <CategoryChips
            value={catalogCategory}
            options={item.options}
            onChange={(value) => setCatalogFilter({ query, value })}
          />
        )
      case "group":
        return <GroupLabel label={item.label} />
      case "favorites":
        return (
          <View style={item.gap && styles.shelfGap}>
            <SectionHeading icon={Bookmark} title="Favorites" caption="Tap to add" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.favoritesScroll}
              contentContainerStyle={styles.favorites}
            >
              {favorites.map((food) => (
                <Press
                  key={food.id}
                  onPress={() => addNow({ kind: "saved", food })}
                  feedback={false}
                  accessibilityLabel={`Add ${food.name}, ${Math.round(food.calories)} calories`}
                  style={styles.favorite}
                >
                  <FavoriteArtwork src={food.imageUrl} label={food.name} />
                  <Tx size={px(10)} w="medium" c={fg(0.8)} numberOfLines={2} style={styles.favoriteName}>
                    {food.name}
                  </Tx>
                  <Tx size={px(9)} c={mutedFg(0.5)} tabular>
                    {Math.round(food.calories)} cal
                  </Tx>
                </Press>
              ))}
            </ScrollView>
          </View>
        )
      case "note":
        return (
          <Tx size={px(11)} c={mutedFg(0.55)} style={styles.note}>
            {item.text}
          </Tx>
        )
      case "skeleton":
        return (
          <Pulse style={styles.skeleton}>
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.skeletonArt} />
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.skeletonLines}>
              <View style={styles.skeletonName} />
              <View style={styles.skeletonMeta} />
            </View>
          </Pulse>
        )
      case "catalogError":
        return (
          <Tx size={px(11)} c={colors.destructive} accessibilityRole="alert" style={styles.catalogError}>
            {item.message}
          </Tx>
        )
      case "empty":
        return (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Utensils size={sp(5)} color={mutedFg(0.4)} strokeWidth={2} />
            </View>
            <T v="sm" w="semibold" style={styles.emptyTitle}>
              {localQuery ? "No foods found" : "Nothing logged yet"}
            </T>
            <Tx size={px(11)} c={mutedFg(0.65)} style={styles.emptyBody}>
              {localQuery
                ? "Try a shorter name or a brand, or scan the barcode. Spelling does not need to be perfect."
                : "Search for a food, or save one from Quick add. Saved foods and repeats show up here."}
            </Tx>
          </View>
        )
    }
  }

  const feedback = (
    <>
      <Reveal open={suggestionError != null}>
        <T v="sm" c={colors.destructive} accessibilityRole="alert" style={styles.feedback}>
          {heldError}
        </T>
      </Reveal>
      <Reveal open={hiddenName != null}>
        <View style={[styles.feedback, styles.hiddenNote]}>
          <T v="xs" numberOfLines={2} style={styles.fill}>
            Hidden from picks: {heldHidden}
          </T>
          <Press
            onPress={() => {
              if (heldHidden) void changeSuggestion(heldHidden, false)
            }}
            disabled={suggestionBusy}
            pressedOpacity={0.6}
            style={styles.textButton}
          >
            <T v="xs" w="semibold" c={FOOD_PRIMARY}>
              Undo
            </T>
          </Press>
        </View>
      </Reveal>
      <Reveal open={addedName != null}>
        <View style={[styles.feedback, styles.added]} accessibilityLiveRegion="polite">
          <Check size={sp(4)} color={FOOD_PRIMARY} strokeWidth={2} />
          <T v="sm" c={FOOD_PRIMARY} numberOfLines={2} style={styles.fill}>
            {heldAdded} added to meal
          </T>
        </View>
      </Reveal>
    </>
  )

  // Search and Library are two views: switching settles the new one in, as the web keys it by mode.
  return (
    <Settle key={mode} animate={viewSwapped} {...BROWSE_IN} style={styles.fill}>
      <LayoutAnimationConfig skipEntering>
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={renderItem}
          ListHeaderComponent={feedback}
          style={styles.fill}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          initialNumToRender={14}
          windowSize={9}
        />
      </LayoutAnimationConfig>
    </Settle>
  )
}

/** `food-browse-in`: up 6pt and in over 220ms. */
const BROWSE_IN = { y: 6, duration: 220, easing: easeGlide }
/** `food-detail-in`: a food's details come in from the right, 12pt over 260ms. */
const DETAIL_IN = { x: 12, duration: 260, easing: easeGlide }
/** A row that was not there a moment ago (results landing, a new match while typing). */
const rowIn = enter.fade

/** The hidden-suggestions chevron turns as the list opens. */
function Chevron({ open }: { open: boolean }) {
  const turn = useDerivedValue(
    () => withTiming(open ? 1 : 0, { duration: 240, easing: ease, reduceMotion: ReduceMotion.System }),
    [open],
  )
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${(turn.value - 1) * 90}deg` }] }))
  return (
    <Animated.View style={animated}>
      <ChevronDown size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
    </Animated.View>
  )
}

function SaveCatalogButton({
  food,
  saving,
  saved,
  onSave,
}: {
  food: CatalogFoodResult
  saving: boolean
  saved: boolean
  onSave: (food: CatalogFoodResult) => void
}) {
  return (
    <Press
      onPress={() => onSave(food)}
      disabled={saving || saved}
      accessibilityLabel={saved ? `${food.food_name} saved` : `Save ${food.food_name}`}
      pressedOpacity={0.6}
      hitSlop={6}
      style={styles.saveButton}
    >
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={saving ? "saving" : saved ? "saved" : "save"} entering={enter.fade} style={styles.saveIcon}>
          {saving ? (
            <ActivityIndicator size="small" color={mutedFg(0.6)} />
          ) : saved ? (
            <Check size={sp(3.5)} color={fg(0.7)} strokeWidth={2} />
          ) : (
            <Bookmark size={sp(3.5)} color={mutedFg(0.4)} strokeWidth={2} />
          )}
        </Animated.View>
      </LayoutAnimationConfig>
    </Press>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  capitalize: { textTransform: "capitalize" },
  list: { paddingHorizontal: GUTTER, paddingTop: sp(4), paddingBottom: sp(6) },
  shelfGap: { marginTop: sp(5) },

  feedback: { marginBottom: sp(3) },
  hiddenNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    paddingLeft: sp(3),
  },
  added: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  textButton: { minHeight: sp(11), justifyContent: "center", paddingHorizontal: sp(3) },

  hiddenList: { borderRadius: radius.xl, borderWidth: 1, borderColor: white(0.08), padding: sp(3) },
  hiddenSummary: { flexDirection: "row", alignItems: "center", gap: sp(1.5), paddingVertical: sp(2) },
  hiddenCaption: { marginBottom: sp(2) },
  hiddenRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.05),
  },

  newPill: {
    height: sp(7),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(2.5),
    marginVertical: -sp(1.5),
  },
  note: { paddingHorizontal: sp(1), paddingVertical: sp(4), lineHeight: px(11) * 1.625 },

  favoritesScroll: { marginHorizontal: -sp(1) },
  favorites: { gap: sp(2), paddingHorizontal: sp(1), paddingTop: sp(2.5), paddingBottom: sp(1) },
  favorite: {
    width: rem(5.5),
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.02),
    paddingHorizontal: sp(2),
    paddingVertical: sp(2.5),
  },
  favoriteName: { textAlign: "center", lineHeight: px(10) * 1.25 },

  skeleton: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingVertical: sp(2.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.05),
  },
  skeletonArt: { width: sp(11), height: sp(11), borderRadius: radius.xl, backgroundColor: white(0.05) },
  skeletonLines: { flex: 1, gap: sp(2) },
  skeletonName: { height: sp(3), width: "66%", borderRadius: 4, backgroundColor: white(0.07) },
  skeletonMeta: { height: sp(2), width: "33%", borderRadius: 4, backgroundColor: white(0.04) },
  catalogError: { paddingVertical: sp(3) },

  empty: { alignItems: "center", paddingHorizontal: sp(5), paddingVertical: sp(12) },
  emptyIcon: {
    width: sp(12),
    height: sp(12),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius["2xl"],
    backgroundColor: white(0.035),
  },
  emptyTitle: { marginTop: sp(3) },
  emptyBody: { marginTop: sp(1), maxWidth: rem(20), textAlign: "center", lineHeight: px(11) * 1.625 },

  saveButton: { width: sp(8), height: sp(8), alignItems: "center", justifyContent: "center", borderRadius: radius.lg },
  saveIcon: { position: "absolute" },
})
