import { router } from "expo-router"
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode, type SetStateAction } from "react"

import type { DraftMealItem } from "@/lib/calories/log-food"

import { useLogSaved } from "~/data/query"
import { useFoodLogDraft } from "~/features/foodlog/draft"
import { foodLogRequest, type FoodLogOptions, type FoodLogRequest } from "~/features/foodlog/types"
import { LogSleepSheet } from "~/features/quicklog/LogSleepSheet"
import { LogStepsSheet } from "~/features/quicklog/LogStepsSheet"
import { haptic } from "~/ui/haptics"

/** The logs that can be opened from anywhere (the web app's QuickLogContext). */
export type QuickLogKind = "calories" | "steps" | "sleep"

export type { FoodLogOptions } from "~/features/foodlog/types"

/** What every quick-log sheet receives. Call `onSaved` after a successful save: it closes the sheet and refreshes every screen. */
export type QuickLogSheetProps = {
  open: boolean
  onClose: () => void
  onSaved: () => void
}

/**
 * `openQuickLog("steps")` opens that log's sheet over the current screen;
 * food opens the log-food screen (a pushed screen, app/log-food.tsx).
 * Food takes options, all optional: `openQuickLog("calories", { mealSlot: "evening" })`
 * logs into that time block (without one, the block being lived in right now);
 * `{ editingMeal }` opens a whole block for editing and `{ editingEntry }` one
 * logged food. The other logs ignore options.
 */
export type OpenQuickLog = (kind: QuickLogKind, options?: FoodLogOptions) => void

const QuickLogContext = createContext<{ openQuickLog: OpenQuickLog } | null>(null)

/** What the log-food screen works on: the current opening, the meal being built, and what a save does. */
export type FoodLogSession = {
  /** The current (or last) opening; null until food is first opened. */
  request: FoodLogRequest | null
  draftMealItems: DraftMealItem[]
  setDraftMealItems: (action: SetStateAction<DraftMealItem[]>) => void
  /** After a successful save: back to where food was opened from, with every screen refreshed. */
  onSaved: () => void
}

const FoodLogContext = createContext<FoodLogSession | null>(null)

/** The log-food screen's opening and meal (see FoodLogSession). */
export function useFoodLogSession() {
  const value = useContext(FoodLogContext)
  if (!value) throw new Error("useFoodLogSession must be used inside QuickLogProvider")
  return value
}

/** `const { openQuickLog } = useQuickLog(); openQuickLog("steps")` opens that log's sheet over the current screen. */
export function useQuickLog() {
  const value = useContext(QuickLogContext)
  if (!value) throw new Error("useQuickLog must be used inside QuickLogProvider")
  return value
}

export function QuickLogProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<QuickLogKind | null>(null)
  // The log-food screen's current opening: each one starts clean, in the block it was asked for.
  const [food, setFood] = useState<FoodLogRequest | null>(null)
  const [draftMealItems, setDraftMealItems] = useFoodLogDraft(food)
  const logSaved = useLogSaved()

  const openQuickLog = useCallback<OpenQuickLog>((kind, options) => {
    if (kind === "calories") {
      setFood((current) => foodLogRequest((current?.session ?? 0) + 1, options))
      router.push("/log-food")
      return
    }
    setActive(kind)
  }, [])
  const close = useCallback(() => setActive(null), [])
  const saved = useCallback(() => {
    setActive(null)
    haptic("success")
    void logSaved()
  }, [logSaved])

  const foodSaved = useCallback(() => {
    haptic("success")
    void logSaved()
    if (router.canGoBack()) router.back()
  }, [logSaved])

  const value = useMemo(() => ({ openQuickLog }), [openQuickLog])
  const foodSession = useMemo<FoodLogSession>(
    () => ({ request: food, draftMealItems, setDraftMealItems, onSaved: foodSaved }),
    [food, draftMealItems, setDraftMealItems, foodSaved],
  )

  return (
    <QuickLogContext.Provider value={value}>
      <FoodLogContext.Provider value={foodSession}>
        {children}
        <LogStepsSheet open={active === "steps"} onClose={close} onSaved={saved} />
        <LogSleepSheet open={active === "sleep"} onClose={close} onSaved={saved} />
      </FoodLogContext.Provider>
    </QuickLogContext.Provider>
  )
}
