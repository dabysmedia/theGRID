import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"

import { useLogSaved } from "~/data/query"
import { LogFoodSheet } from "~/features/quicklog/LogFoodSheet"
import { LogSleepSheet } from "~/features/quicklog/LogSleepSheet"
import { LogStepsSheet } from "~/features/quicklog/LogStepsSheet"
import { haptic } from "~/ui/haptics"

/** The logs that can be opened from anywhere (the web app's QuickLogContext). */
export type QuickLogKind = "calories" | "steps" | "sleep"

/** What every quick-log sheet receives. Call `onSaved` after a successful save: it closes the sheet and refreshes every screen. */
export type QuickLogSheetProps = {
  open: boolean
  onClose: () => void
  onSaved: () => void
}

const QuickLogContext = createContext<{ openQuickLog: (kind: QuickLogKind) => void } | null>(null)

/** `const { openQuickLog } = useQuickLog(); openQuickLog("steps")` opens that log's sheet over the current screen. */
export function useQuickLog() {
  const value = useContext(QuickLogContext)
  if (!value) throw new Error("useQuickLog must be used inside QuickLogProvider")
  return value
}

export function QuickLogProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<QuickLogKind | null>(null)
  const logSaved = useLogSaved()

  const openQuickLog = useCallback((kind: QuickLogKind) => setActive(kind), [])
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
      <LogFoodSheet open={active === "calories"} onClose={close} onSaved={saved} />
      <LogStepsSheet open={active === "steps"} onClose={close} onSaved={saved} />
      <LogSleepSheet open={active === "sleep"} onClose={close} onSaved={saved} />
    </QuickLogContext.Provider>
  )
}
