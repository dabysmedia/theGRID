/**
 * The Cardio area's data: the viewed day's sessions (`/api/cardio`), anything
 * planned for it (`/api/cardio-plans`), the week's summary
 * (`/api/cardio/summary`) and the writes the web's CardioTracker makes.
 */
import { format } from "date-fns"
import { useCallback, useMemo, useState } from "react"

import type { CardioActivity } from "@/lib/cardio"
import type { CardioIntensity } from "@/lib/cardio-intensity"
import type { PlannedCardioRow } from "@/lib/cardio-plan"
import type { CardioSessionHeartRate } from "@/lib/cardio-session-heart-rate"
import type { CardioSummary } from "@/lib/cardio-summary"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"

import { ApiError } from "~/api/client"
import { apiSend, useApi, useLogSaved } from "~/data/query"
import { useRemoveEntry } from "~/features/hub/RemoveEntryButton"
import { useActiveDate } from "~/state/ActiveDate"
import { haptic } from "~/ui/haptics"

const DEFAULT_GOAL_MIN: number = TRACKING_TARGET_DEFAULTS.cardio

export interface CardioSession {
  id: string
  activityType: string
  displayName: string | null
  minutes: number
  calories: number | null
  distanceMeters: number | null
  avgHeartRate: number | null
  startTime: string
  endTime: string
  source: string | null
  heartRate?: CardioSessionHeartRate
  /** LISS, tempo, HIIT, … from heart rate (see classifyCardioIntensity). */
  intensity?: CardioIntensity | null
}

interface CardioResponse {
  sessions?: CardioSession[]
  totalMinutes?: number
  goalMinutes?: number
}

export function formatMinutes(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

/** "5:05 PM" */
export function formatSessionTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : format(date, "h:mm a")
}

const finite = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback

export function useCardio() {
  const { activeDate } = useActiveDate()
  const day = useApi<CardioResponse>(`/api/cardio?date=${activeDate}`)
  const plans = useApi<{ plans?: PlannedCardioRow[] }>(`/api/cardio-plans?from=${activeDate}&to=${activeDate}`)
  // Four weeks of history for the feed card; fine for it to land after the day's list.
  const history = useApi<CardioSummary>(`/api/cardio/summary?date=${activeDate}`)
  const logSaved = useLogSaved()
  const removeEntry = useRemoveEntry()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sessions = useMemo(() => (Array.isArray(day.data?.sessions) ? day.data.sessions : []), [day.data])
  /** Cardio planned for this day (Community calendar / planner); counts only once logged. */
  const planned = useMemo(
    () =>
      Array.isArray(plans.data?.plans)
        ? (plans.data.plans.find((plan) => utcCalendarDayKeyFromIso(plan.date) === activeDate) ?? null)
        : null,
    [plans.data, activeDate],
  )
  const summary = history.data && Array.isArray(history.data.week?.days) ? history.data : null

  const clearError = useCallback(() => setError(null), [])

  /** Runs one write, then refreshes every screen. Resolves true when it went through. */
  const write = useCallback(
    async (send: () => Promise<unknown>, fallback: string): Promise<boolean> => {
      setBusy(true)
      setError(null)
      try {
        await send()
        await logSaved()
        return true
      } catch (cause) {
        setError(cause instanceof Error && cause.message ? cause.message : fallback)
        haptic("error")
        return false
      } finally {
        setBusy(false)
      }
    },
    [logSaved],
  )

  const add = useCallback(
    (minutes: number, activityType: CardioActivity) =>
      write(() => apiSend("POST", "/api/cardio", { date: activeDate, minutes, activityType }), "Could not log that session."),
    [activeDate, write],
  )

  /** Log the planned cardio as a real session (the server creates the entry and drops the plan). */
  const completePlanned = useCallback(() => {
    if (!planned) return Promise.resolve(false)
    return write(async () => {
      try {
        await apiSend("POST", "/api/cardio-plans/complete", { id: planned.id })
      } catch (cause) {
        // Already completed elsewhere: the day is up to date either way.
        if (!(cause instanceof ApiError && cause.status === 404)) throw cause
      }
    }, "Could not log the planned cardio.")
  }, [planned, write])

  /**
   * Takes back a session logged by accident; resolves true once it is gone. A
   * synced one stays gone: the server keeps a tombstone so the next Google
   * Health pull does not bring it back. `settleMs` holds the refresh while the
   * removed row folds away (see ~/features/hub/RemoveEntryButton).
   */
  const removeSession = useCallback(
    (id: string, settleMs = 0) => removeEntry(`/api/cardio?id=${encodeURIComponent(id)}`, { settleMs }),
    [removeEntry],
  )

  const saveGoal = useCallback(
    (goalMinutes: number) => write(() => apiSend("PUT", "/api/cardio", { goalMinutes }), "Could not save the goal."),
    [write],
  )

  return {
    /** The viewed day's sessions, newest first. */
    sessions,
    totalMinutes: finite(day.data?.totalMinutes, 0),
    goalMinutes: Math.max(finite(day.data?.goalMinutes, DEFAULT_GOAL_MIN), 1),
    planned,
    /** The week's summary; null until loaded. */
    summary,
    /** True until the first response for this profile arrives. */
    loading: day.data == null && day.isLoading,
    /** The day could not be read at all. */
    failed: day.data == null && day.error != null,
    busy,
    error,
    clearError,
    add,
    completePlanned,
    removeSession,
    saveGoal,
  }
}

export type CardioState = ReturnType<typeof useCardio>
