import {
  createContext,
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { AppState } from "react-native"

import { stepsDayKey } from "@/lib/steps-day"
import { clampViewedDate, shiftViewedDate } from "@/lib/viewed-date"

import { useIdleValue } from "~/ui/idle"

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
const PickedDateContext = createContext<string | null>(null)

/**
 * The app's counterpart of the web app's DateContext: which day is being
 * viewed. "Today" is the tracking day, so between midnight and 5am it is still
 * yesterday, exactly as on the web.
 *
 * A day is picked in two steps. The controls that pick it (the calendar's
 * selection, the header's date) follow it on the tap itself (`usePickedDate`);
 * everything that shows the day follows it a moment later, as a render React
 * can set aside (`useDeferredValue`). Moving the whole hub to another day
 * takes a phone most of a second, and a tap that waited for all of it before
 * its ring moved felt stuck. Now the ring moves at once, and a quick run of
 * taps across the week only ever builds the day it ends on: a day the hub was
 * still moving to when the next tap came is dropped, not finished first.
 */
export function ActiveDateProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState(() => stepsDayKey())
  const todayRef = useRef(today)
  const [picked, setActiveDateRaw] = useState(today)
  const activeDate = useDeferredValue(picked)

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
  return (
    <PickedDateContext.Provider value={picked}>
      <ActiveDateContext.Provider value={value}>{children}</ActiveDateContext.Provider>
    </PickedDateContext.Provider>
  )
}

export function useActiveDate(): ActiveDateValue {
  const value = useContext(ActiveDateContext)
  if (!value) throw new Error("useActiveDate must be used inside ActiveDateProvider")
  return value
}

/**
 * The day just picked, ahead of `activeDate`: it changes on the tap itself,
 * while the rest of the app is still moving to it. Only for what marks the
 * picked day (a selected ring, the date in the header) and for stepping on
 * from it (the month arrows), so the tap is answered at once; anything that
 * shows the day's data reads `useActiveDate`.
 */
export function usePickedDate(): string {
  const value = useContext(PickedDateContext)
  if (value == null) throw new Error("usePickedDate must be used inside ActiveDateProvider")
  return value
}

/**
 * For a surface out of sight (the profile under the feed, a screen built
 * ahead): it follows the viewed day only while the app is idle, so a day
 * change costs only what is on screen. `live` (the surface is being shown)
 * brings it to the day at once, and keeps it there.
 */
export function IdleDateProvider({ live, children }: { live: boolean; children: ReactNode }) {
  const outer = useActiveDate()
  const activeDate = useIdleValue(outer.activeDate, live)
  const { today, setActiveDate, goToday, goPrev, goNext } = outer
  const value = useMemo(
    () => ({ activeDate, today, isToday: activeDate === today, setActiveDate, goToday, goPrev, goNext }),
    [activeDate, today, setActiveDate, goToday, goPrev, goNext],
  )
  return <ActiveDateContext.Provider value={value}>{children}</ActiveDateContext.Provider>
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
