/**
 * The hub's plan-ahead mode, from anywhere (the calendar's Plan ahead button, the bell's
 * "Plan it", settings): the hub goes to its calendar, the last seven days give way to the
 * next seven, and tapping a day opens its planner in place (PlanDay). Save (`close`) puts the
 * rolling week back. The grade calendar listens here.
 *
 *   planWeek.open()               // from tomorrow
 *   planWeek.open("2026-12-21")   // from a later day (the bell's "next week")
 *   planWeek.open(undefined, { scroll: false })  // from the calendar itself: stay put
 *   planWeek.close()
 */
import { useSyncExternalStore } from "react"

import { hubView } from "~/features/hub/hubView"

let planning = false
/** Counts the openings: each one moves the calendar to the next open day again. */
let requests = 0
/** yyyy-MM-dd: the first day the last opening asked about (null: tomorrow). */
let from: string | null = null
/** Whether the last opening should bring the calendar into view (not when it came from the calendar). */
let scroll = true
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const notify = () => listeners.forEach((listener) => listener())

export const planWeek = {
  open: (start?: string, options?: { scroll?: boolean }) => {
    hubView.show("feed")
    scroll = options?.scroll ?? true
    planning = true
    from = start ?? null
    requests += 1
    notify()
  },
  close: () => {
    if (!planning) return
    planning = false
    notify()
  },
}

/** Plan-ahead mode is on. */
export function usePlanAhead(): boolean {
  return useSyncExternalStore(subscribe, () => planning, () => planning)
}

/** The day the last opening asked to start from, or null for tomorrow. */
export function planWeekFrom(): string | null {
  return from
}

/** The last opening asked to scroll the hub up to the calendar. */
export function planWeekScrolls(): boolean {
  return scroll
}

/** The number of openings so far: act when it changes. */
export function usePlanWeekRequests(): number {
  return useSyncExternalStore(subscribe, () => requests, () => requests)
}
