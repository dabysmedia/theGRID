import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppState } from "react-native"

import { stepsDayKey } from "@/lib/steps-day"
import { clampViewedDate, shiftViewedDate } from "@/lib/viewed-date"

type ActiveDateValue = {
  /** The day every screen is showing, as YYYY-MM-DD (a 5am→5am tracking day). */
  activeDate: string
  /** Today's tracking day. */
  today: string
  isToday: boolean
  setActiveDate: (date: string) => void
  goToday: () => void
  goPrev: () => void
  goNext: () => void
}

const ActiveDateContext = createContext<ActiveDateValue | null>(null)

/**
 * The app's counterpart of the web app's DateContext: which day is being
 * viewed. "Today" is the tracking day, so between midnight and 5am it is still
 * yesterday, exactly as on the web.
 */
export function ActiveDateProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState(() => stepsDayKey())
  const todayRef = useRef(today)
  const [activeDate, setActiveDateRaw] = useState(today)

  useEffect(() => {
    const refresh = () => {
      const next = stepsDayKey()
      const previous = todayRef.current
      if (next === previous) return
      todayRef.current = next
      setToday(next)
      // Follow the day over the 5am line only if the user was looking at today.
      setActiveDateRaw((current) => (current === previous ? next : current))
    }
    const interval = setInterval(refresh, 30_000)
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh()
    })
    return () => {
      clearInterval(interval)
      subscription.remove()
    }
  }, [])

  const setActiveDate = useCallback((date: string) => {
    setActiveDateRaw(clampViewedDate(date, stepsDayKey(), false))
  }, [])
  const goToday = useCallback(() => setActiveDateRaw(stepsDayKey()), [])
  const goPrev = useCallback(() => setActiveDateRaw((d) => shiftViewedDate(d, -1, stepsDayKey(), false)), [])
  const goNext = useCallback(() => setActiveDateRaw((d) => shiftViewedDate(d, 1, stepsDayKey(), false)), [])

  const value = useMemo(
    () => ({ activeDate, today, isToday: activeDate === today, setActiveDate, goToday, goPrev, goNext }),
    [activeDate, today, setActiveDate, goToday, goPrev, goNext],
  )
  return <ActiveDateContext.Provider value={value}>{children}</ActiveDateContext.Provider>
}

export function useActiveDate(): ActiveDateValue {
  const value = useContext(ActiveDateContext)
  if (!value) throw new Error("useActiveDate must be used inside ActiveDateProvider")
  return value
}

/** Parse YYYY-MM-DD as local midnight (the web app's `parseLocalDate`). */
export function parseDayKey(day: string): Date {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d)
}

/** Format a Date as YYYY-MM-DD in local time (the web app's `formatDate`). */
export function dayKeyOf(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}
