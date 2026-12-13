import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"

import { useLogSaved } from "~/data/query"
import { foodLogRequest, type FoodLogOptions, type FoodLogRequest } from "~/features/foodlog/types"
import { LogFoodSheet } from "~/features/quicklog/LogFoodSheet"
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
 * `openQuickLog("steps")` opens that log's sheet over the current screen.
 * Food takes options, all optional: `openQuickLog("calories", { mealSlot: "evening" })`
 * logs into that time block (without one, the block being lived in right now);
 * `{ editingMeal }` opens a whole block for editing and `{ editingEntry }` one
 * logged food. The other logs ignore options.
 */
export type OpenQuickLog = (kind: QuickLogKind, options?: FoodLogOptions) => void

const QuickLogContext = createContext<{ openQuickLog: OpenQuickLog } | null>(null)

/** `const { openQuickLog } = useQuickLog(); openQuickLog("steps")` opens that log's sheet over the current screen. */
export function useQuickLog() {
  const value = useContext(QuickLogContext)
  if (!value) throw new Error("useQuickLog must be used inside QuickLogProvider")
  return value
}

export function QuickLogProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<QuickLogKind | null>(null)
  // The food sheet's current opening: each one starts clean, in the block it was asked for.
  const [food, setFood] = useState<FoodLogRequest | null>(null)
  const logSaved = useLogSaved()

  const openQuickLog = useCallback<OpenQuickLog>((kind, options) => {
    if (kind === "calories") setFood((current) => foodLogRequest((current?.session ?? 0) + 1, options))
    setActive(kind)
  }, [])
  const close = useCallback(() => setActive(null), [])
  const saved = useCallback(() => {
    setActive(null)
    haptic("success")
    void logSaved()
  }, [logSaved])

  const value = useMemo(() => ({ openQuickLog }), [openQuickLog])

  return (
    <QuickLogContext.Provider value={value}>
      {children}
      <LogFoodSheet open={active === "calories"} onClose={close} onSaved={saved} request={food} />
      <LogStepsSheet open={active === "steps"} onClose={close} onSaved={saved} />
      <LogSleepSheet open={active === "sleep"} onClose={close} onSaved={saved} />
    </QuickLogContext.Provider>
  )
}
