/**
 * The Protocol area's data: every logged injection (`/api/peptides`), three
 * weeks of appetite logs (`/api/peptides/daily`), the days-between-shots
 * setting, and what the web's HubDashboard derives from them for its
 * `peptideSummary`. The requests are held while the protocol is switched off.
 */
import { subDays } from "date-fns"
import { useCallback, useMemo, useSyncExternalStore } from "react"

import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { DEFAULT_INJECTION_INTERVAL_DAYS, computeNextInjection, type NextInjectionInfo } from "@/lib/hub-tile-prefs"
import { countDosedWeeks } from "@/lib/peptides"
import { formatDate, parseLocalDate } from "@/lib/utils"

import { useApi } from "~/data/query"
import { useDashboard } from "~/features/hub/data"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"

export interface PeptideEntry {
  id: string
  injectedAt: string
  doseMg: number
  injectionSite?: string
  compound?: string
}

export interface HungerLog {
  date: string
  hungerLevel: number
}

interface PeptideRow {
  id: string
  injectedAt: string
  doseMg: number
  injectionSite?: string | null
  compound?: string | null
}

interface DailyRow {
  date: string
  hungerLevel?: number | null
}

/** "6", "2.5" */
export function trimMg(value: number): string {
  return String(Math.round(value * 10) / 10)
}

/* ── Days between shots ─────────────────────────────────────────────────── */

// The web keeps this per profile in localStorage under the same key. The app
// has no device storage package, so outside a browser it lasts for the session.
const memory = new Map<string, string>()
const listeners = new Set<() => void>()
const intervalKey = (userId: string) => `theGRID_peptideIntervalDays_${userId}`

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage
  } catch {
    return null
  }
}

function readIntervalDays(userId: string): number {
  let raw: string | null = memory.get(intervalKey(userId)) ?? null
  try {
    raw = storage()?.getItem(intervalKey(userId)) ?? raw
  } catch {
    // Storage blocked: the remembered value stands.
  }
  const days = raw ? Number(raw) : NaN
  return Number.isFinite(days) && days >= 1 && days <= 30 ? Math.round(days) : DEFAULT_INJECTION_INTERVAL_DAYS
}

/** Saves the interval (1–30 days); false when the number is out of range. */
export function writeIntervalDays(userId: string, days: number): boolean {
  const rounded = Math.round(days)
  if (!Number.isFinite(rounded) || rounded < 1 || rounded > 30) return false
  memory.set(intervalKey(userId), String(rounded))
  try {
    storage()?.setItem(intervalKey(userId), String(rounded))
  } catch {
    // Storage blocked: kept in memory.
  }
  listeners.forEach((listener) => listener())
  return true
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function useIntervalDays(userId: string): number {
  const read = useCallback(() => readIntervalDays(userId), [userId])
  return useSyncExternalStore(subscribe, read, read)
}

/* ── The area's state ───────────────────────────────────────────────────── */

export function useProtocol() {
  const user = useUser()
  const { activeDate } = useActiveDate()
  const { data: dashboard } = useDashboard()
  const enabled = user.protocolEnabled === true
  const from = formatDate(subDays(parseLocalDate(activeDate), 21))
  const doses = useApi<PeptideRow[]>(enabled ? "/api/peptides" : null)
  const daily = useApi<DailyRow[]>(enabled ? `/api/peptides/daily?from=${from}&to=${activeDate}` : null)
  const intervalDays = useIntervalDays(user.id)

  /** Newest first, as the server sends them. */
  const entries = useMemo<PeptideEntry[]>(
    () =>
      Array.isArray(doses.data)
        ? doses.data
            .filter((row) => typeof row.injectedAt === "string" && typeof row.doseMg === "number")
            .map((row) => ({
              id: row.id,
              injectedAt: row.injectedAt,
              doseMg: row.doseMg,
              injectionSite: row.injectionSite ?? undefined,
              compound: row.compound ?? undefined,
            }))
        : [],
    [doses.data],
  )
  const hungerLogs = useMemo<HungerLog[]>(
    () =>
      Array.isArray(daily.data)
        ? daily.data
            .map((row) => ({ date: utcCalendarDayKeyFromIso(row.date), hungerLevel: row.hungerLevel ?? 0 }))
            .filter((row) => row.hungerLevel >= 1)
        : [],
    [daily.data],
  )

  const last = entries[0] ?? null
  const next = useMemo<NextInjectionInfo | null>(
    () => computeNextInjection(last?.injectedAt, intervalDays, activeDate),
    [last?.injectedAt, intervalDays, activeDate],
  )
  const dosedWeekCount = useMemo(() => countDosedWeeks(entries), [entries])
  const setIntervalDays = useCallback((days: number) => writeIntervalDays(user.id, days), [user.id])

  return {
    enabled,
    entries,
    hungerLogs,
    lastDoseMg: last?.doseMg ?? null,
    lastInjectedAt: last?.injectedAt ?? null,
    lastSiteUsed: last?.injectionSite ?? null,
    next,
    todayMg: dashboard.peptides.todayValue,
    intervalDays,
    setIntervalDays,
    dosedWeekCount,
    loading: enabled && doses.data == null && doses.isLoading,
    failed: enabled && doses.data == null && doses.isError,
  }
}

export type ProtocolState = ReturnType<typeof useProtocol>
