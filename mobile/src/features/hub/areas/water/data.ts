/**
 * The Water area's data: the viewed day's drinks (`/api/water`), the last
 * seven days (`/api/water/history`) and the writes the web's WaterTracker
 * makes. Adds and undos show at once and are confirmed by the server after.
 * A drink removed from the full view's list folds away first, then the area
 * reloads without it (the web's `removeDrink`).
 */
import { useCallback, useMemo, useRef, useState } from "react"

import { apiSend, useApi, useLogSaved } from "~/data/query"
import { REMOVE_SETTLE_MS, useRemoveEntry } from "~/features/hub/RemoveEntryButton"
import { useActiveDate } from "~/state/ActiveDate"
import { haptic } from "~/ui/haptics"

const DEFAULT_BOTTLE_OZ = 32
const DEFAULT_GOAL_OZ = 32

export interface WaterEntry {
  id: string
  amountOz: number
  createdAt: string
}

interface WaterResponse {
  entries?: WaterEntry[]
  totalOz?: number
  bottleOz?: number
  goalOz?: number
}

export type WaterHistoryDay = { date: string; totalOz: number }

/** A drink shown before the server has it. */
type PendingDrink = { key: string; date: string; amountOz: number; createdAt: string; id?: string }

export const formatOunces = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1))

const finite = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback

export function useWater() {
  const { activeDate } = useActiveDate()
  const day = useApi<WaterResponse>(`/api/water?date=${activeDate}`)
  const week = useApi<{ days?: WaterHistoryDay[] }>(`/api/water/history?date=${activeDate}`)
  const logSaved = useLogSaved()
  const removeEntry = useRemoveEntry()
  const [pending, setPending] = useState<PendingDrink[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const counter = useRef(0)

  const saved = useMemo(() => (Array.isArray(day.data?.entries) ? day.data.entries : []), [day.data])

  // Newest first, like the server's list: drinks still on their way lead it.
  const entries = useMemo<WaterEntry[]>(() => {
    const known = new Set(saved.map((entry) => entry.id))
    const waiting = pending
      .filter((drink) => drink.date === activeDate && !(drink.id && known.has(drink.id)))
      .map((drink) => ({ id: drink.id ?? drink.key, amountOz: drink.amountOz, createdAt: drink.createdAt }))
    return [...waiting, ...saved.filter((entry) => !removed.includes(entry.id))]
  }, [saved, pending, removed, activeDate])

  const totalOz = useMemo(() => {
    const serverTotal = finite(day.data?.totalOz, 0)
    const savedSum = saved.reduce((sum, entry) => sum + entry.amountOz, 0)
    const shownSum = entries.reduce((sum, entry) => sum + entry.amountOz, 0)
    return Math.max(0, Math.round((serverTotal - savedSum + shownSum) * 10) / 10)
  }, [day.data, saved, entries])

  const clearError = useCallback(() => setError(null), [])

  const fail = useCallback((cause: unknown, fallback: string) => {
    setError(cause instanceof Error && cause.message ? cause.message : fallback)
    haptic("error")
  }, [])

  /** Log a drink. Resolves true once the server has it. */
  const add = useCallback(
    async (amountOz: number): Promise<boolean> => {
      const key = `pending-${Date.now()}-${counter.current++}`
      setError(null)
      setPending((list) => [{ key, date: activeDate, amountOz, createdAt: new Date().toISOString() }, ...list])
      try {
        const entry = await apiSend<WaterEntry>("POST", "/api/water", { date: activeDate, amountOz })
        setPending((list) => list.map((drink) => (drink.key === key ? { ...drink, id: entry?.id } : drink)))
        await logSaved()
        return true
      } catch (cause) {
        fail(cause, "Could not log that drink.")
        return false
      } finally {
        setPending((list) => list.filter((drink) => drink.key !== key))
      }
    },
    [activeDate, logSaved, fail],
  )

  /** The latest drink the server knows about, i.e. the one Undo removes. */
  const lastSaved = entries.find((entry) => saved.some((row) => row.id === entry.id)) ?? null
  const undoable = entries.length > 0 && entries[0].id === lastSaved?.id

  const undoLast = useCallback(async (): Promise<boolean> => {
    if (!lastSaved || !undoable) return false
    const id = lastSaved.id
    setError(null)
    setRemoved((ids) => [...ids, id])
    try {
      await apiSend("DELETE", `/api/water?id=${encodeURIComponent(id)}`)
      await logSaved()
      return true
    } catch (cause) {
      fail(cause, "Could not undo that drink.")
      return false
    } finally {
      setRemoved((ids) => ids.filter((entry) => entry !== id))
    }
  }, [lastSaved, undoable, logSaved, fail])

  /**
   * Takes back one drink logged by accident, from the list in the full view.
   * Resolves true once it is gone; the totals follow when the area reloads,
   * after the drink's row has folded away.
   */
  const remove = useCallback(
    (id: string) => removeEntry(`/api/water?id=${encodeURIComponent(id)}`, { settleMs: REMOVE_SETTLE_MS }),
    [removeEntry],
  )

  const saveGoal = useCallback(
    async (goalOz: number): Promise<boolean> => {
      setError(null)
      try {
        await apiSend("PUT", "/api/water", { goalOz })
        await logSaved()
        return true
      } catch (cause) {
        fail(cause, "Could not save the goal.")
        return false
      }
    },
    [logSaved, fail],
  )

  return {
    entries,
    totalOz,
    goalOz: Math.max(finite(day.data?.goalOz, DEFAULT_GOAL_OZ), 0.1),
    bottleOz: Math.max(finite(day.data?.bottleOz, DEFAULT_BOTTLE_OZ), 0.1),
    /** Last seven days, oldest first; null until loaded. */
    history: Array.isArray(week.data?.days) ? week.data.days : null,
    /** True until the first response for this profile arrives. */
    loading: day.data == null && day.isLoading,
    /** The day could not be read at all. */
    failed: day.data == null && day.error != null,
    /** A write is in flight. */
    busy: pending.length > 0 || removed.length > 0,
    undoable,
    error,
    clearError,
    add,
    undoLast,
    remove,
    saveGoal,
  }
}

export type WaterState = ReturnType<typeof useWater>
