/**
 * Finding a food: the Search shelves (favorites, this block's picks, recents,
 * and, while typing, the user's own foods above the food database) and the
 * Library (saved foods by category, recipes, restaurant menus). Each shelf is
 * a card in the food timeline's language, its foods the timeline's rows.
 * Tapping a food hands it to the log-food screen, which slides its details in
 * over everything (see portion.tsx: the portion, and hiding, editing or saving
 * the food); the + adds it at its usual portion. Port of
 * src/components/calories/UnifiedFoodSearch.tsx; the shelves are one FlatList.
 * The screen mounts one browser per page (Search, Library), each with its own query.
 */
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Plus,
  Search,
  Sparkles,
  Store,
  Utensils,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { FlatList, ScrollView, StyleSheet, View } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
} from "react-native-reanimated"

import {
  foodSearchRelevance,
  normalizeFoodSearchText,
  rankByFoodSearch,
} from "@/lib/calories/food-search-ranking"
import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import type { Recipe, SavedMeal } from "@/lib/calories/log-food"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL, type MealSlot } from "@/lib/calories/meal-slots"
import {
  categoryFromSearchQuery,
  groupBySavedFoodCategory,
  inferSavedFoodCategory,
  type SavedFoodCategory,
} from "@/lib/calories/saved-food-category"

import { apiFetch } from "~/api/client"
import { FOOD_COLOR, MACRO_COLOR, Tx, blockCardStyle } from "~/features/hub/areas/food/parts"
import {
  CategoryChips,
  FOOD_PRIMARY,
  FoodChips,
  FoodRow,
  GUTTER,
  GroupLabel,
  LinkCard,
  ShelfCard,
  ShelfNote,
} from "~/features/foodlog/parts"
import type { FoodActions } from "~/features/foodlog/useFoodActions"
import { frequentUnit, nameOf, type SelectedFood } from "~/features/foodlog/portion"
import { FatSecretAttribution, showsFatSecret } from "~/features/foodlog/FatSecretAttribution"
import { Pulse, Reveal, useHeld } from "~/features/profile/motion"
import type { CatalogFoodResult, PortionSelection } from "~/features/foodlog/types"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { ease, enter, useTimedValue } from "~/ui/motion"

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
}

/** What a shelf's card holds, top to bottom. */
type ShelfPart =
  | { type: "chips"; key: string; scope: "library" | "catalog"; options: CategoryOption[] }
  | { type: "group"; key: string; label: string }
  | { type: "note"; key: string; text: string }
  | { type: "skeleton"; key: string }
  | { type: "catalogError"; key: string; message: string }
  | FoodItem

type Shelf = {
  type: "shelf"
  key: string
  icon: LucideIcon
  title: string
  caption?: string
  /** The card's colour; null is a neutral card. */
  accent: string | null
  strong?: boolean
  action?: "newRecipe"
  parts: ShelfPart[]
}

/** One card of the list. */
type BrowseItem =
  | { type: "hiddenList"; key: string }
  | { type: "favorites"; key: string }
  | { type: "restaurants"; key: string }
  | { type: "empty"; key: string }
  | { type: "suggestions"; key: string; words: string[] }
  | { type: "attribution"; key: string }
  | Shelf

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
  onOpenFood,
  onQueryChange,
  actions,
  added,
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
  /** A food was tapped: the screen opens its details. */
  onOpenFood: (food: SelectedFood) => void
  /** Hiding and restoring suggestions, shared with the details view. */
  actions: FoodActions
  /** The last food added from a portion view; a new id shows "… added to meal" again. */
  added: { name: string; id: number } | null
  /** Replaces the search text (a tapped autocomplete suggestion). Search page only. */
  onQueryChange?: (query: string) => void
}) {
  const [catalog, setCatalog] = useState<CatalogFoodResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picks, setPicks] = useState<FrequentFoodSuggestion[]>([])
  const [recent, setRecent] = useState<FrequentFoodSuggestion[]>([])
  const [library, setLibrary] = useState<FrequentFoodSuggestion[]>([])
  const [hiddenFoods, setHiddenFoods] = useState<string[]>([])
  const [hiddenListOpen, setHiddenListOpen] = useState(false)
  const [addedName, setAddedName] = useState<string | null>(null)
  const [libraryCategory, setLibraryCategory] = useState<CategoryFilter>("all")
  // The database filter belongs to one search: typing something else shows everything again.
  const [catalogFilter, setCatalogFilter] = useState<{ query: string; value: CategoryFilter }>({ query: "", value: "all" })
  const requestRef = useRef(0)
  const frequentRequestRef = useRef(0)
  // FatSecret's search-as-you-type suggestions for the words being typed.
  const [suggested, setSuggested] = useState<{ query: string; words: string[] }>({ query: "", words: [] })
  const suggestRequestRef = useRef(0)

  const catalogCategory = catalogFilter.query === query ? catalogFilter.value : "all"
  // Held so each feedback line folds away with its words still on it.
  const { suggestionBusy, suggestionError, hiddenName, changeSuggestion } = actions
  const heldError = useHeld(suggestionError)
  const heldHidden = useHeld(hiddenName)
  const heldAdded = useHeld(addedName)
  const slotLabel = MEAL_SLOT_LABEL[mealSlot]
  const slotAccent = MEAL_SLOT_ACCENT[mealSlot]

  useEffect(() => {
    if (!addedName) return
    const timer = setTimeout(() => setAddedName(null), 2200)
    return () => clearTimeout(timer)
  }, [addedName])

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
      // fs=1: this client sends FatSecret's ids back when it logs, so FatSecret results may come too.
      const response = await apiFetch(`/api/food-search?${barcode ? "barcode" : "q"}=${encodeURIComponent(trimmed)}&fs=1`)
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

  // Suggestions follow the words being typed (search page only, never for a barcode).
  useEffect(() => {
    const trimmed = query.trim()
    const requestId = ++suggestRequestRef.current
    if (mode !== "search" || !onQueryChange || trimmed.length < 2 || trimmed.length > 40 || /^\d+$/.test(trimmed)) {
      setSuggested({ query: "", words: [] })
      return
    }
    const timeout = setTimeout(() => {
      void apiFetch(`/api/food-search/autocomplete?q=${encodeURIComponent(trimmed)}`)
        .then(async (response) => {
          const data = (await response.json()) as { suggestions?: unknown } | null
          if (requestId !== suggestRequestRef.current) return
          const words = Array.isArray(data?.suggestions)
            ? (data.suggestions as unknown[]).filter((word): word is string => typeof word === "string")
            : []
          setSuggested({ query: trimmed, words })
        })
        .catch(() => {
          if (requestId === suggestRequestRef.current) setSuggested({ query: "", words: [] })
        })
    }, 180)
    return () => clearTimeout(timeout)
  }, [mode, query, onQueryChange])

  const scanId = barcodeScan?.id
  const scanCode = barcodeScan?.code
  useEffect(() => {
    if (scanId == null || scanCode == null) return
    void searchRef.current(scanCode, true)
  }, [scanId, scanCode])

  // A food added from its portion view says so here, like one added with its +.
  const addedId = added?.id
  const addedFromPortion = added?.name
  useEffect(() => {
    if (addedId != null && addedFromPortion) setAddedName(addedFromPortion)
  }, [addedId, addedFromPortion])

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
  })

  const items: BrowseItem[] = []
  const shelf = (
    key: string,
    icon: LucideIcon,
    title: string,
    accent: string | null,
    extra: { caption?: string; action?: "newRecipe"; strong?: boolean } = {},
  ): ShelfPart[] => {
    const parts: ShelfPart[] = []
    items.push({ type: "shelf", key, icon, title, accent, parts, ...extra })
    return parts
  }

  if (showLibrary) {
    if (matchingSaved.length > 0) {
      const parts = shelf("saved", Bookmark, "Saved foods", FOOD_COLOR, { caption: `${visibleSaved.length}` })
      const grouped = savedCategoryOptions.length > 1
      if (grouped) {
        parts.push({
          type: "chips",
          key: "saved-chips",
          scope: "library",
          options: savedCategoryOptions.map((group) => ({ id: group.id, label: group.label, count: group.items.length })),
        })
      }
      for (const group of savedGroups) {
        if (libraryCategory === "all" && grouped) parts.push({ type: "group", key: `saved-group-${group.id}`, label: group.label })
        for (const food of group.items) parts.push(savedRow(food, `saved-${food.id}`))
      }
    }
    const recipeParts = shelf("recipes", BookOpen, "Recipes", MACRO_COLOR.fat, { action: "newRecipe" })
    if (matchingRecipes.length === 0) {
      recipeParts.push({
        type: "note",
        key: "recipes-empty",
        text: "Build a recipe once — the ingredients, the photo, the totals — then log the whole thing in a tap.",
      })
    }
    for (const recipe of matchingRecipes) {
      recipeParts.push({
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
      })
    }
    items.push({ type: "restaurants", key: "restaurants" })
    if (hiddenFoods.length > 0) items.push({ type: "hiddenList", key: "hidden-list" })
  }

  const suggestionWords =
    showSearchShelves && suggested.query === localQuery
      ? suggested.words.filter((word) => normalizeFoodSearchText(word) !== normalizeFoodSearchText(localQuery))
      : []
  if (suggestionWords.length > 0) items.push({ type: "suggestions", key: "suggestions", words: suggestionWords })

  if (showSearchShelves) {
    if (!localQuery && favorites.length > 0) items.push({ type: "favorites", key: "favorites" })
    // Searching: one ranked list of foods the user already eats.
    if (localQuery && yourFoods.length > 0) {
      const parts = shelf("yours", Utensils, "Your foods", FOOD_COLOR, { caption: `${yourFoods.length} saved or logged` })
      for (const hit of yourFoods) {
        parts.push(
          hit.kind === "saved"
            ? savedRow(hit.food, `yours-saved-${hit.food.id}`)
            : frequentRow(hit.food, `yours-log-${hit.food.id}`),
        )
      }
    }
    // Idle: the block's regulars, lit like the block you are in, then what was logged most recently.
    if (!localQuery && picks.length > 0) {
      const parts = shelf("picks", Sparkles, `${slotLabel} picks`, slotAccent, {
        caption: "From your history",
        strong: true,
      })
      for (const food of picks) parts.push(frequentRow(food, `pick-${food.id}`))
    }
    const recentOnly = recent.filter((food) => !picks.some((pick) => pick.id === food.id))
    if (!localQuery && recentOnly.length > 0) {
      const parts = shelf("recent", Clock, "Recent", null, { caption: "Last logged" })
      for (const food of recentOnly) parts.push(frequentRow(food, `recent-${food.id}`))
    }
    if (restaurantCatalog.length > 0) {
      const parts = shelf("restaurant-matches", Store, "Restaurant menus", null, {
        caption: `${restaurantCatalog.length} matches`,
      })
      for (const food of restaurantCatalog) parts.push(catalogRow(food))
    }
    if (generalCatalog.length > 0 || loading || error) {
      const parts = shelf("database", Search, "Food database", null, {
        caption: loading ? "Searching…" : `${visibleCatalog.length} matches`,
      })
      if (loading && catalog.length === 0) {
        for (const index of [0, 1, 2]) parts.push({ type: "skeleton", key: `skeleton-${index}` })
      }
      if (error) parts.push({ type: "catalogError", key: "catalog-error", message: error })
      const grouped = catalogCategoryOptions.length > 1
      if (grouped) {
        parts.push({
          type: "chips",
          key: "catalog-chips",
          scope: "catalog",
          options: catalogCategoryOptions.map((group) => ({ id: group.id, label: group.label, count: group.items.length })),
        })
      }
      for (const group of catalogGroups) {
        if (catalogCategory === "all" && grouped) parts.push({ type: "group", key: `catalog-group-${group.id}`, label: group.label })
        for (const food of group.items) parts.push(catalogRow(food))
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

  // FatSecret's terms: their data never shows without "Powered by fatsecret".
  const shownFoods = items.flatMap((item): { source?: string; fatsecretFoodId?: string | null }[] =>
    item.type !== "shelf"
      ? []
      : item.parts.flatMap((part) => (part.type !== "food" || part.target.kind === "recipe" ? [] : [part.target.food])),
  )
  if (suggestionWords.length > 0 || showsFatSecret(shownFoods)) items.push({ type: "attribution", key: "fatsecret" })

  function renderFood(item: FoodItem) {
    const { target, name, calories, protein, fat, carbs, portion, image, recipe } = item
    const row = { name, calories, protein, fat, carbs, portion, image, recipe, accent: slotAccent }
    if (target.kind === "recipe") {
      const add = () => {
        setAddedName(target.recipe.name)
        onAddRecipe(target.recipe)
      }
      return (
        <Animated.View key={item.key} entering={rowIn}>
          <FoodRow {...row} onOpen={add} onAdd={add} />
        </Animated.View>
      )
    }
    return (
      <Animated.View key={item.key} entering={rowIn}>
        <FoodRow {...row} onOpen={() => onOpenFood(target)} onAdd={() => addNow(target)} />
      </Animated.View>
    )
  }

  function renderPart(part: ShelfPart) {
    switch (part.type) {
      case "food":
        return renderFood(part)
      case "chips":
        return part.scope === "library" ? (
          <CategoryChips
            key={part.key}
            value={libraryCategory}
            options={part.options}
            accent={FOOD_COLOR}
            onChange={setLibraryCategory}
          />
        ) : (
          <CategoryChips
            key={part.key}
            value={catalogCategory}
            options={part.options}
            onChange={(value) => setCatalogFilter({ query, value })}
          />
        )
      case "group":
        return <GroupLabel key={part.key} label={part.label} />
      case "note":
        return <ShelfNote key={part.key}>{part.text}</ShelfNote>
      case "catalogError":
        return (
          <ShelfNote key={part.key} tone="error">
            {part.message}
          </ShelfNote>
        )
      case "skeleton":
        return (
          <Pulse key={part.key} style={styles.skeleton}>
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.skeletonArt} />
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.skeletonLines}>
              <View style={styles.skeletonName} />
              <View style={styles.skeletonMeta} />
            </View>
          </Pulse>
        )
    }
  }

  function renderItem({ item }: { item: BrowseItem }) {
    switch (item.type) {
      case "shelf":
        return (
          <ShelfCard
            icon={item.icon}
            title={item.title}
            caption={item.caption}
            accent={item.accent}
            strong={item.strong}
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
          >
            <View style={styles.shelfBody}>{item.parts.map(renderPart)}</View>
          </ShelfCard>
        )
      case "favorites":
        return (
          <ShelfCard icon={Bookmark} title="Favorites" caption="Tap to add" accent={FOOD_COLOR}>
            <FoodChips
              foods={favorites.map((food) => ({ id: food.id, name: food.name, calories: food.calories }))}
              onAdd={(id) => {
                const food = favorites.find((candidate) => candidate.id === id)
                if (food) addNow({ kind: "saved", food })
              }}
            />
          </ShelfCard>
        )
      case "restaurants":
        return (
          <LinkCard
            icon={Store}
            title="Restaurant menus"
            caption="Chains and their menus, with nutrition"
            accent={null}
            onPress={onOpenRestaurants}
          />
        )
      case "hiddenList":
        return (
          <View style={[blockCardStyle(null), styles.hiddenList]}>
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
      case "suggestions":
        return (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.suggestionsScroll}
            contentContainerStyle={styles.suggestions}
            accessibilityLabel="Suggested searches"
          >
            {item.words.map((word) => (
              <Press
                key={word}
                onPress={() => {
                  haptic("light")
                  onQueryChange?.(word)
                }}
                accessibilityLabel={`Search for ${word}`}
                pressedOpacity={0.6}
                style={styles.suggestion}
              >
                <Search size={sp(3)} color={mutedFg(0.5)} strokeWidth={2} />
                <Tx size={px(11)} c={fg(0.8)} numberOfLines={1}>
                  {word}
                </Tx>
              </Press>
            ))}
          </ScrollView>
        )
      case "attribution":
        return <FatSecretAttribution />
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
        <View
          style={[styles.feedback, styles.added, { borderColor: alpha(slotAccent, 0.3), backgroundColor: alpha(slotAccent, 0.08) }]}
          accessibilityLiveRegion="polite"
        >
          <Check size={sp(4)} color={slotAccent} strokeWidth={2.25} />
          <T v="sm" c={fg(0.9)} numberOfLines={2} style={styles.fill}>
            {heldAdded}{" "}
            <T v="sm" c={mutedFg(0.8)}>
              added to {slotLabel.toLowerCase()}
            </T>
          </T>
        </View>
      </Reveal>
    </>
  )

  return (
    <View style={styles.fill}>
      <LayoutAnimationConfig skipEntering>
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={renderItem}
          ItemSeparatorComponent={ShelfGap}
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
    </View>
  )
}

/** A row that was not there a moment ago (results landing, a new match while typing). */
const rowIn = enter.fade

/** The hidden-suggestions chevron turns as the list opens. */
function Chevron({ open }: { open: boolean }) {
  const turn = useTimedValue(open ? 1 : 0, { duration: 240, easing: ease, reduceMotion: ReduceMotion.System })
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${(turn.value - 1) * 90}deg` }] }))
  return (
    <Animated.View style={animated}>
      <ChevronDown size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
    </Animated.View>
  )
}

/** The room between two cards. */
function ShelfGap() {
  return <View style={styles.gap} />
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  capitalize: { textTransform: "capitalize" },
  list: { paddingHorizontal: GUTTER, paddingTop: sp(3), paddingBottom: sp(6) },
  gap: { height: sp(3) },
  shelfBody: { marginTop: sp(0.5) },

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
  added: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  textButton: { minHeight: sp(11), justifyContent: "center", paddingHorizontal: sp(3) },

  hiddenList: { paddingHorizontal: sp(3), paddingVertical: sp(1) },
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
    marginLeft: "auto",
    height: sp(7),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(2.5),
    marginVertical: -sp(1),
  },

  skeleton: { flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingHorizontal: sp(1.5), paddingVertical: sp(2) },
  skeletonArt: { width: sp(9), height: sp(9), borderRadius: radius.xl, backgroundColor: white(0.05) },
  skeletonLines: { flex: 1, gap: sp(2) },
  skeletonName: { height: sp(3), width: "66%", borderRadius: 4, backgroundColor: white(0.07) },
  skeletonMeta: { height: sp(2), width: "33%", borderRadius: 4, backgroundColor: white(0.04) },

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

  // Search-word suggestions: flat chips, like a shelf's filter, above the cards.
  suggestionsScroll: { marginHorizontal: -GUTTER },
  suggestions: { gap: sp(1.5), paddingHorizontal: GUTTER },
  suggestion: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(3),
  },
})
