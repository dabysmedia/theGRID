"use client"

import {
  createContext,
  useContext,
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
  type ReactNode,
} from "react"
import { stepsDayKey } from "@/lib/steps-day"
import {
  canScrubForward,
  clampViewedDate,
  shiftViewedDate,
  viewedDateOnScopeChange,
} from "@/lib/viewed-date"

const STORAGE_KEY = "theGRID_activeDate"

interface DateContextValue {
  activeDate: string
  setActiveDate: (date: string) => void
  isToday: boolean
  goToday: () => void
  goPrev: () => void
  goNext: () => void
  /** False when a no-future scope (the workouts screen) is showing today. */
  canGoNext: boolean
  /**
   * Mark a no-future screen as showing; returns the release callback. While any
   * scope is held, the viewed date can't move past today, and releasing the
   * last one returns the view to today. Use {@link useNoFutureDateScope}.
   */
  enterNoFutureScope: () => () => void
}

const DateContext = createContext<DateContextValue | null>(null)

function readStoredDate(): string | null {
  if (typeof window === "undefined") return null
  try {
    const v = sessionStorage.getItem(STORAGE_KEY)
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  } catch {}
  return null
}

export function DateProvider({ children }: { children: ReactNode }) {
  // Start on the 5am tracking day, never the midnight calendar date: between
  // midnight and 5am a calendar default would point every screen at a day that
  // hasn't started yet. (The initial value is already client-specific via the
  // sessionStorage read below; the refresh effect keeps it current after mount.)
  const [todayStr, setTodayStr] = useState(() => stepsDayKey())
  const todayRef = useRef(todayStr)

  const [activeDate, setActiveDateRaw] = useState(() => {
    const stored = readStoredDate()
    return stored ?? todayStr
  })

  const isToday = activeDate === todayStr
  // Count of mounted no-future scopes; the ref is read inside setters, the state drives `canGoNext`.
  const noFutureScopesRef = useRef(0)
  const [noFuture, setNoFuture] = useState(false)

  useEffect(() => {
    const refreshTrackingDay = () => {
      const nextToday = stepsDayKey()
      const previousToday = todayRef.current
      if (nextToday === previousToday) return
      todayRef.current = nextToday
      setTodayStr(nextToday)
      setActiveDateRaw((current) => (current === previousToday ? nextToday : current))
    }

    const initialRefresh = window.setTimeout(refreshTrackingDay, 0)
    const interval = window.setInterval(refreshTrackingDay, 30_000)
    window.addEventListener("focus", refreshTrackingDay)
    document.addEventListener("visibilitychange", refreshTrackingDay)
    return () => {
      window.clearTimeout(initialRefresh)
      window.clearInterval(interval)
      window.removeEventListener("focus", refreshTrackingDay)
      document.removeEventListener("visibilitychange", refreshTrackingDay)
    }
  }, [])

  useEffect(() => {
    try {
      if (activeDate === todayStr) {
        sessionStorage.removeItem(STORAGE_KEY)
      } else {
        sessionStorage.setItem(STORAGE_KEY, activeDate)
      }
    } catch {}
  }, [activeDate, todayStr])

  const setActiveDate = useCallback((date: string) => {
    setActiveDateRaw(clampViewedDate(date, stepsDayKey(), noFutureScopesRef.current > 0))
  }, [])

  const goToday = useCallback(() => {
    setActiveDateRaw(stepsDayKey())
  }, [])

  const goPrev = useCallback(() => {
    setActiveDateRaw((prev) =>
      shiftViewedDate(prev, -1, stepsDayKey(), noFutureScopesRef.current > 0),
    )
  }, [])

  const goNext = useCallback(() => {
    setActiveDateRaw((prev) =>
      shiftViewedDate(prev, 1, stepsDayKey(), noFutureScopesRef.current > 0),
    )
  }, [])

  const enterNoFutureScope = useCallback(() => {
    const wasActive = noFutureScopesRef.current > 0
    noFutureScopesRef.current += 1
    setNoFuture(true)
    setActiveDateRaw((current) =>
      viewedDateOnScopeChange(wasActive, true, current, stepsDayKey()),
    )
    let released = false
    return () => {
      if (released) return
      released = true
      noFutureScopesRef.current = Math.max(0, noFutureScopesRef.current - 1)
      if (noFutureScopesRef.current > 0) return
      setNoFuture(false)
      setActiveDateRaw((current) => viewedDateOnScopeChange(true, false, current, stepsDayKey()))
    }
  }, [])

  const canGoNext = canScrubForward(activeDate, todayStr, noFuture)

  const value = useMemo<DateContextValue>(
    () => ({
      activeDate,
      setActiveDate,
      isToday,
      goToday,
      goPrev,
      goNext,
      canGoNext,
      enterNoFutureScope,
    }),
    [activeDate, setActiveDate, isToday, goToday, goPrev, goNext, canGoNext, enterNoFutureScope]
  )

  return <DateContext value={value}>{children}</DateContext>
}

export function useActiveDate(): DateContextValue {
  const ctx = useContext(DateContext)
  if (!ctx) throw new Error("useActiveDate must be used within DateProvider")
  return ctx
}

/**
 * Hold a no-future date scope while `active` (the workouts screen is showing):
 * the header scrubber and planner can't move the viewed date past today, a
 * planned-ahead future date snaps back to today on entry, and leaving returns
 * the view to today.
 */
export function useNoFutureDateScope(active: boolean): void {
  const { enterNoFutureScope } = useActiveDate()
  useEffect(() => (active ? enterNoFutureScope() : undefined), [active, enterNoFutureScope])
}
