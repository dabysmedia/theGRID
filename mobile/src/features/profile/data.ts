/**
 * What the Profile screen reads: the viewed day's progress snapshot (the web's
 * `useGridProgress`), the all-time overview (`/api/profile/overview`), and the
 * way to re-read the signed-in profile after one of its settings is saved
 * (the web's `refreshUsers`).
 */
import type { ProgressSnapshot } from "@/lib/grid-progress"

import { ApiError } from "~/api/client"
import { useApi } from "~/data/query"
import { useSession } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"

export type Overview = {
  joinedAt: string
  stats: {
    steps: number
    workouts: number
    cardioMinutes: number
    runMiles: number
    sleepAverage: number | null
    nights: number
    nutritionDays: number
    waterOz: number
    habits: number
    journal: number
    weighIns: number
  }
  ranks: { day: number | null; week: number | null; month: number | null; season: number | null }
}

/** The viewed day's snapshot: null until that day's own response is in. */
export function useProgressSnapshot(): { snapshot: ProgressSnapshot | null; loading: boolean } {
  const { activeDate } = useActiveDate()
  const query = useApi<ProgressSnapshot>(`/api/progress?d=${activeDate}`)
  const snapshot = query.data && !query.isPlaceholderData ? query.data : null
  return { snapshot, loading: query.isLoading || query.isPlaceholderData }
}

/** All-time totals and community ranks. `retry` reloads after a failure. */
export function useOverview(): { overview: Overview | null; error: boolean; retry: () => void } {
  const query = useApi<Overview>("/api/profile/overview")
  return {
    overview: query.data ?? null,
    error: query.error != null && query.data == null,
    retry: () => void query.refetch(),
  }
}

/**
 * Re-reads the signed-in profile from the session, so a saved training style,
 * split or photo shows everywhere (the hub header's avatar included).
 */
export function useRefreshUser(): () => Promise<void> {
  return useSession().refresh
}

/**
 * The server's own message for a failed request; the fallback when it sent none, and `network` (or the
 * fallback) when the server could not be reached at all.
 */
export function messageOf(error: unknown, fallback: string, network?: string): string {
  if (!(error instanceof ApiError)) return fallback
  if (error.status === 0) return network ?? fallback
  return error.message && !error.message.startsWith("Request failed (") ? error.message : fallback
}

export const formatNumber = (value: number, digits = 0) =>
  value.toLocaleString(undefined, { maximumFractionDigits: digits })
