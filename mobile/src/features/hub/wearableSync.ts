/**
 * Syncing the reader's wearables now: from a pull down the hub, or the refresh
 * button by their own wearable line in the grade hero. The server pulls the
 * last few days from every connected service (POST /api/wearables/sync) while
 * the phone sends its own Apple Health, where it does; then every view reloads. One sync at a time; a second ask joins the one running.
 *
 * A server without that route yet (it answers 404) gets the provider's own
 * sync route instead, picked by the label the crew payload gives the reader's
 * wearable (member.wearable.provider).
 */
import type { QueryClient } from "@tanstack/react-query"
import { useSyncExternalStore } from "react"

import type { CommunityMonth } from "@/lib/community"

import { apiFetch } from "~/api/client"
import { syncAppleHealthIfOn } from "~/features/health/appleHealth"

/** Days a manual sync pulls: enough for last night's sleep and today's steps. */
const SYNC_DAYS = 3

/** Each provider's own sync route, for servers without /api/wearables/sync. */
const OWN_ROUTE: Record<string, { path: string; body: unknown }> = {
  Garmin: { path: "/api/garmin", body: { action: "sync" } },
  "Google Health": { path: "/api/google-health/sync", body: { days: SYNC_DAYS } },
  Strava: { path: "/api/strava/sync", body: { days: SYNC_DAYS } },
  Whoop: { path: "/api/whoop/sync", body: { days: SYNC_DAYS } },
}

let syncing = false
const listeners = new Set<() => void>()
let inFlight: Promise<void> | null = null

function setSyncing(next: boolean) {
  syncing = next
  for (const listener of listeners) listener()
}

function post(path: string, body: unknown): Promise<Response | null> {
  return apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null)
}

/** The reader's own wearable, from the crew payload already loaded (["api", userId, "/api/community?…"]). */
function ownWearable(client: QueryClient): string | null {
  for (const [key, data] of client.getQueriesData<CommunityMonth>({ queryKey: ["api"] })) {
    const [, userId, path] = key
    if (typeof path !== "string" || !path.startsWith("/api/community?") || !data?.members) continue
    const wearable = data.members.find((member) => member.id === userId)?.wearable
    if (wearable) return wearable.provider
  }
  return null
}

/** Sync every connected wearable, then reload every view. Resolves when both are done. */
export function syncWearablesNow(client: QueryClient): Promise<void> {
  if (inFlight) return inFlight
  inFlight = (async () => {
    setSyncing(true)
    try {
      const wearables = (async () => {
        const reply = await post("/api/wearables/sync", { days: SYNC_DAYS })
        if (reply?.status === 404) {
          const own = ownWearable(client)
          const route = own ? OWN_ROUTE[own] : undefined
          if (route) await post(route.path, route.body)
        }
      })()
      // Apple Health is read on the phone itself, alongside, where this iPhone sends it.
      await Promise.all([wearables, syncAppleHealthIfOn({ force: true })])
      await client.invalidateQueries({ queryKey: ["api"] })
    } finally {
      inFlight = null
      setSyncing(false)
    }
  })()
  return inFlight
}

/** Whether a wearable sync is running (for the refresh button's spinner). */
export function useWearableSyncing(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => syncing,
    () => syncing,
  )
}

/** Older than this, a last sync reads as stale (amber). */
export const STALE_SYNC_MS = 2 * 60 * 60 * 1000

/** "synced just now", "synced 4 min ago", "synced 3 h ago", "synced yesterday", "synced 5 d ago". */
export function syncedAgo(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (minutes < 1) return "synced just now"
  if (minutes < 60) return `synced ${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `synced ${hours} h ago`
  const days = Math.floor(hours / 24)
  return days === 1 ? "synced yesterday" : `synced ${days} d ago`
}
