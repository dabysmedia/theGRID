/**
 * The signed-in profile's trophy case (`GET /api/trophies`, which also records newly earned
 * ones), and the two changes a member makes to it: which trophies are pinned to the front, and
 * which new trophies they have opened. Both change the cached case at once and then tell the
 * server; a failed save puts the case back.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useMemo } from "react"

import { trophyById, type TrophyCase, type TrophyDefinition, type TrophyState } from "@/lib/trophies"

import { apiSend, useApi } from "~/data/query"
import { useSession } from "~/session/SessionContext"
import { haptic } from "~/ui/haptics"

export const TROPHIES_PATH = "/api/trophies"

export type TrophyEntry = { trophy: TrophyDefinition; state: TrophyState }

export function useTrophyCase() {
  const query = useApi<TrophyCase>(TROPHIES_PATH, { staleTime: 60_000 })
  const data = query.data ?? null
  const entries: TrophyEntry[] = []
  for (const state of data?.trophies ?? []) {
    const trophy = trophyById(state.id)
    if (trophy) entries.push({ trophy, state })
  }
  return {
    data,
    entries,
    earned: entries.filter((entry) => entry.state.earned).length,
    loading: query.isLoading,
    error: query.error != null && data == null,
    retry: () => void query.refetch(),
  }
}

function useCaseUpdater() {
  const client = useQueryClient()
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  return useMemo(() => {
    const key = ["api", userId, TROPHIES_PATH]
    return {
      read: () => client.getQueryData<TrophyCase>(key),
      write: (next: TrophyCase) => client.setQueryData<TrophyCase>(key, next),
    }
  }, [client, userId])
}

/** Pins `ids` to the front of the case (earned, at most three, in order). Resolves false when it didn't save. */
export function useSetShowcase() {
  const cache = useCaseUpdater()
  return useCallback(
    async (ids: string[]) => {
      const before = cache.read()
      if (before) cache.write({ ...before, showcase: ids, showcasePinned: ids.length > 0 })
      try {
        const saved = await apiSend<{ showcase: string[] }>("PUT", TROPHIES_PATH + "/showcase", { ids })
        const now = cache.read()
        if (now) cache.write({ ...now, showcase: saved.showcase, showcasePinned: saved.showcase.length > 0 })
        return true
      } catch {
        haptic("error")
        if (before) cache.write(before)
        return false
      }
    },
    [cache],
  )
}

/** Marks a new trophy as opened. */
export function useMarkSeen() {
  const cache = useCaseUpdater()
  return useCallback(
    (id: string) => {
      const now = cache.read()
      if (!now?.trophies.some((trophy) => trophy.id === id && trophy.isNew)) return
      cache.write({ ...now, trophies: now.trophies.map((trophy) => (trophy.id === id ? { ...trophy, isNew: false } : trophy)) })
      apiSend("POST", TROPHIES_PATH + "/seen", { ids: [id] }).catch(() => {})
    },
    [cache],
  )
}

/** 0–1 toward the target. */
export function progressOf(state: TrophyState): number {
  return state.earned ? 1 : Math.max(0, Math.min(1, state.current / Math.max(state.target, 1e-9)))
}

/**
 * The order the shelf shows them in: new ones first, then earned (rarest, newest), then locked
 * (closest to done first).
 */
export function shelfOrder(entries: TrophyEntry[]): TrophyEntry[] {
  const tier = { bronze: 1, silver: 2, gold: 3, platinum: 4 }
  return [...entries].sort((a, b) => {
    if (a.state.isNew !== b.state.isNew) return a.state.isNew ? -1 : 1
    if (a.state.earned !== b.state.earned) return a.state.earned ? -1 : 1
    if (a.state.earned) {
      return tier[b.trophy.tier] - tier[a.trophy.tier] || (b.state.earnedAt ?? "").localeCompare(a.state.earnedAt ?? "")
    }
    return progressOf(b.state) - progressOf(a.state)
  })
}
