/**
 * The viewed day's food log: entries, the "you usually eat" suggestions and
 * one-tap quick add. Port of `useFoodLog` in CaloriesExpandShell.tsx, plus the
 * pure grouping helpers of FoodTimeline.tsx and the emoji table of
 * FoodFallbackIcon.tsx (those live in web component files, so they are copied).
 */
import { useCallback, useEffect, useMemo, useState } from "react"

import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import { fatsecretRefOfRow, fatsecretRequestFields } from "@/lib/calories/log-food"
import type { CalorieEntry } from "@/lib/calories/log-food"
import { MEAL_SLOTS, currentMealSlot, resolveMealSlot, type MealSlot } from "@/lib/calories/meal-slots"

import { API_URL } from "~/api/client"
import { apiSend, useApi, useLogSaved } from "~/data/query"
import { useActiveDate } from "~/state/ActiveDate"
import { haptic } from "~/ui/haptics"

export type SuggestionMap = Partial<Record<MealSlot, FrequentFoodSuggestion[]>>

export type SlotTotals = {
  calories: number
  protein: number
  fat: number
  carbs: number
  /** True when at least one entry reported that macro. */
  hasMacros: boolean
}

export type SlotGroup = {
  slot: MealSlot
  entries: CalorieEntry[]
  totals: SlotTotals
}

/** Calories plus whichever macros were actually recorded. */
export function totalsForEntries(entries: readonly CalorieEntry[]): SlotTotals {
  return entries.reduce<SlotTotals>(
    (acc, entry) => {
      acc.calories += entry.calories
      if (entry.protein != null) {
        acc.protein += entry.protein
        acc.hasMacros = true
      }
      if (entry.fat != null) {
        acc.fat += entry.fat
        acc.hasMacros = true
      }
      if (entry.carbs != null) {
        acc.carbs += entry.carbs
        acc.hasMacros = true
      }
      return acc
    },
    { calories: 0, protein: 0, fat: 0, carbs: 0, hasMacros: false },
  )
}

/** One group per block, always all three, ordered through the day. */
export function groupEntriesBySlot(entries: readonly CalorieEntry[]): SlotGroup[] {
  const bySlot = new Map<MealSlot, CalorieEntry[]>(MEAL_SLOTS.map((slot) => [slot, []]))
  for (const entry of entries) {
    bySlot.get(resolveMealSlot(entry))?.push(entry)
  }
  return MEAL_SLOTS.map((slot) => {
    const slotEntries = [...(bySlot.get(slot) ?? [])].sort((a, b) => {
      const left = a.createdAt ?? ""
      const right = b.createdAt ?? ""
      return left < right ? -1 : left > right ? 1 : a.id.localeCompare(b.id)
    })
    return { slot, entries: slotEntries, totals: totalsForEntries(slotEntries) }
  })
}

const FOOD_EMOJI_RULES: Array<[RegExp, string]> = [
  [/\b(beer|lager|ale|ipa)\b/i, "🍺"],
  [/\b(wine|merlot|cabernet|pinot)\b/i, "🍷"],
  [/\b(coffee|latte|espresso|cappuccino|mocha)\b/i, "☕"],
  [/\b(pizza)\b/i, "🍕"],
  [/\b(taco|burrito|quesadilla|nacho)\b/i, "🌮"],
  [/\b(burger|hamburger|cheeseburger|whopper)\b/i, "🍔"],
  [/\b(fries|french fry|potato|hash brown)\b/i, "🍟"],
  [/\b(chicken|turkey|poultry)\b/i, "🍗"],
  [/\b(steak|beef|barbacoa|carnitas)\b/i, "🥩"],
  [/\b(fish|salmon|tuna|shrimp|seafood)\b/i, "🐟"],
  [/\b(egg|omelet|omelette)\b/i, "🍳"],
  [/\b(rice|grain|quinoa)\b/i, "🍚"],
  [/\b(pasta|spaghetti|noodle|mac(?:aroni)?(?: and| &)? cheese)\b/i, "🍝"],
  [/\b(salad|greens|vegetable|veggie|broccoli|spinach)\b/i, "🥗"],
  [/\b(apple|fruit|berries|berry|banana|orange)\b/i, "🍎"],
  [/\b(bread|toast|bagel|biscuit|sandwich|sub)\b/i, "🥪"],
  [/\b(cookie|oreo)\b/i, "🍪"],
  [/\b(donut|doughnut)\b/i, "🍩"],
  [/\b(cake|cupcake|brownie|dessert)\b/i, "🍰"],
  [/\b(shake|smoothie|juice|soda|drink)\b/i, "🥤"],
  [/\b(soup|chili|stew|bowl)\b/i, "🥣"],
  [/\b(cheese)\b/i, "🧀"],
  [/\b(protein bar|granola bar|energy bar)\b/i, "🍫"],
]

/** The stand-in picture for a food with no image of its own. */
export function foodEmojiForLabel(label: string): string {
  return FOOD_EMOJI_RULES.find(([pattern]) => pattern.test(label))?.[1] ?? "🥣"
}

/** Food art is stored as a server path (`/uploads/…`) or a full address. */
export function resolveFoodImage(url: string | null | undefined): string | null {
  const value = url?.trim()
  if (!value) return null
  if (/^(https?:|data:|file:|blob:)/i.test(value)) return value
  if (!API_URL) return null
  return `${API_URL}${value.startsWith("/") ? "" : "/"}${value}`
}

export type FoodLogStatus = "loading" | "ready" | "error"

/** Daily macro targets in grams, as plan setup saves them (`GET /api/onboarding/targets`). */
export type MacroTargets = { protein: number | null; carbs: number | null; fat: number | null }

const gramsTarget = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null

export function useFoodLog() {
  const { activeDate } = useActiveDate()
  const logSaved = useLogSaved()
  const entriesQuery = useApi<CalorieEntry[]>(`/api/calories?date=${activeDate}`)
  const suggestionsQuery = useApi<SuggestionMap>(`/api/calories/frequent?slots=${MEAL_SLOTS.join(",")}`)
  // Protein / carb / fat targets from plan setup. Every save refetches every
  // query, so a target changed anywhere is re-read (the web's grid:goals-updated).
  const targetsQuery = useApi<Partial<MacroTargets> | null>("/api/onboarding/targets")
  const targetData = targetsQuery.data
  const macroTargets = useMemo<MacroTargets | null>(
    () =>
      targetData && typeof targetData === "object"
        ? { protein: gramsTarget(targetData.protein), carbs: gramsTarget(targetData.carbs), fat: gramsTarget(targetData.fat) }
        : null,
    [targetData],
  )
  const [quickAddPendingId, setQuickAddPendingId] = useState<string | null>(null)

  // The block being lived in right now: which row the timeline marks as Now.
  const [currentSlot, setCurrentSlot] = useState<MealSlot>(() => currentMealSlot())
  useEffect(() => {
    const tick = setInterval(() => setCurrentSlot(currentMealSlot()), 60_000)
    return () => clearInterval(tick)
  }, [])

  // Another day's rows are never shown under this day: until its own answer
  // arrives the log is loading, as on the web.
  const settled = Array.isArray(entriesQuery.data) && !entriesQuery.isPlaceholderData
  const status: FoodLogStatus = settled ? "ready" : entriesQuery.isError ? "error" : "loading"
  const rows = entriesQuery.data
  const entries = useMemo(() => (settled && rows ? rows : []), [settled, rows])
  const groups = useMemo(() => groupEntriesBySlot(entries), [entries])
  const dayTotals = useMemo(() => totalsForEntries(entries), [entries])

  const suggestionData = suggestionsQuery.data
  const suggestions: SuggestionMap =
    suggestionData != null && typeof suggestionData === "object" && !Array.isArray(suggestionData) ? suggestionData : {}

  /**
   * One tap logs a food the user already eats in this block, at the portion
   * they last used: no composer, no search.
   */
  const onQuickAdd = useCallback(
    async (slot: MealSlot, food: FrequentFoodSuggestion) => {
      if (quickAddPendingId) return
      setQuickAddPendingId(food.id)
      try {
        await apiSend("POST", "/api/calories", {
          date: activeDate,
          mealSlot: slot,
          description: food.name,
          calories: food.calories,
          protein: food.protein,
          carbs: food.carbs,
          fat: food.fat,
          imageUrl: food.imageUrl,
          portionAmount: food.portionAmount,
          portionUnit: food.portionUnit,
          ...fatsecretRequestFields(fatsecretRefOfRow(food)),
        })
        haptic("success")
        await logSaved()
      } catch {
        // Leave the log untouched; the chip stays available to retry.
        haptic("error")
      } finally {
        setQuickAddPendingId(null)
      }
    },
    [activeDate, logSaved, quickAddPendingId],
  )

  const refetchEntries = entriesQuery.refetch
  const refetchSuggestions = suggestionsQuery.refetch
  const onRetry = useCallback(() => {
    void refetchEntries()
    void refetchSuggestions()
  }, [refetchEntries, refetchSuggestions])

  return {
    entries,
    groups,
    dayTotals,
    /** The plan's daily macro targets; null until read (or when the profile has none). */
    macroTargets,
    status,
    currentSlot,
    suggestions,
    quickAddPendingId,
    onQuickAdd,
    onRetry,
  }
}

export type FoodLog = ReturnType<typeof useFoodLog>
