"use client"

import { useEffect, useSyncExternalStore } from "react"
import { apiFetch } from "@/lib/api-fetch"
import { googleHealthSyncSettled, notifyAppDataRefreshed } from "@/lib/google-health-client-sync"
import { PULL_REFRESH_SYNC_DAYS } from "@/lib/pull-refresh"
import { WEARABLES_CHANGED_EVENT } from "@/lib/wearable-sources"
import type { WearableStatus, WearableSyncResult } from "@/lib/wearables/types"

/**
 * The signed-in profile's wearables on the client: their sync status (from
 * /api/wearables/status and every sync's response) and whether a sync is
 * running. One store shared by pull-to-refresh and the grade hero's sync
 * button, so both show the same spinner and never start two syncs.
 */
type WearablesSnapshot = {
  /** The profile `providers` belong to. */
  userId: string | null
  /** Null until loaded. */
  providers: WearableStatus[] | null
  loadedAt: number
  syncing: boolean
}

const STATUS_MAX_AGE_MS = 5 * 60_000

const INITIAL: WearablesSnapshot = { userId: null, providers: null, loadedAt: 0, syncing: false }
let snapshot = INITIAL
const listeners = new Set<() => void>()

function update(next: Partial<WearablesSnapshot>) {
  snapshot = { ...snapshot, ...next }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

let statusRequest: { userId: string; promise: Promise<void> } | null = null

/** Loads the profile's wearable status unless a copy younger than `maxAgeMs` is held. */
export function loadWearableStatus(userId: string, opts?: { maxAgeMs?: number }): Promise<void> {
  const maxAgeMs = opts?.maxAgeMs ?? STATUS_MAX_AGE_MS
  if (snapshot.userId === userId && snapshot.providers && Date.now() - snapshot.loadedAt < maxAgeMs)
    return Promise.resolve()
  if (statusRequest?.userId === userId) return statusRequest.promise
  const promise = apiFetch("/api/wearables/status", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return
      const data = (await res.json()) as { providers?: unknown }
      if (Array.isArray(data.providers))
        update({ userId, providers: data.providers as WearableStatus[], loadedAt: Date.now() })
    })
    .catch(() => {
      // The hero falls back to the crew payload's copy.
    })
    .finally(() => {
      if (statusRequest?.promise === promise) statusRequest = null
    })
  statusRequest = { userId, promise }
  return promise
}

export type WearablesSyncOutcome = { synced: boolean; results: WearableSyncResult[] }

let syncRequest: Promise<WearablesSyncOutcome> | null = null

async function runSync(userId: string, days: number, source: string): Promise<WearablesSyncOutcome> {
  let outcome: WearablesSyncOutcome = { synced: false, results: [] }
  try {
    // An app-open Google Health sync may be running: let it land first. It then
    // counts as a fresh sync, so the server skips Google Health this time.
    await googleHealthSyncSettled()
    const res = await apiFetch("/api/wearables/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ days }),
    })
    if (res.ok) {
      const data = (await res.json()) as { providers?: unknown; results?: unknown }
      if (Array.isArray(data.providers))
        update({ userId, providers: data.providers as WearableStatus[], loadedAt: Date.now() })
      const results = Array.isArray(data.results) ? (data.results as WearableSyncResult[]) : []
      outcome = { synced: results.some((r) => r.outcome === "synced"), results }
    }
  } catch {
    // Nothing synced; the views still reload below.
  }
  notifyAppDataRefreshed({ source, synced: outcome.synced })
  return outcome
}

/**
 * Pull-to-refresh and the hub's sync button: syncs every wearable connected to
 * the profile, then tells mounted views to reload. One at a time: a second call
 * while one runs joins it. With no profile signed in it only reloads the views.
 */
export function refreshAppData(opts: {
  userId: string | null | undefined
  days?: number
  source?: string
}): Promise<WearablesSyncOutcome> {
  const source = opts.source ?? "pull-refresh"
  if (!opts.userId) {
    notifyAppDataRefreshed({ source, synced: false })
    return Promise.resolve({ synced: false, results: [] })
  }
  if (syncRequest) return syncRequest
  update({ syncing: true })
  const request = runSync(opts.userId, opts.days ?? PULL_REFRESH_SYNC_DAYS, source).finally(() => {
    syncRequest = null
    update({ syncing: false })
  })
  syncRequest = request
  return request
}

/** The profile's wearables (null until loaded) and whether a sync is running. */
export function useWearables(userId: string | null | undefined): {
  providers: WearableStatus[] | null
  syncing: boolean
} {
  const snap = useSyncExternalStore(subscribe, () => snapshot, () => INITIAL)
  useEffect(() => {
    if (!userId) return
    void loadWearableStatus(userId)
    // Connecting or disconnecting in Settings changes what is connected.
    const reload = () => void loadWearableStatus(userId, { maxAgeMs: 0 })
    window.addEventListener(WEARABLES_CHANGED_EVENT, reload)
    return () => window.removeEventListener(WEARABLES_CHANGED_EVENT, reload)
  }, [userId])
  return {
    providers: userId && snap.userId === userId ? snap.providers : null,
    syncing: snap.syncing,
  }
}

/* ── A clock that ticks once a minute, for "synced 4 min ago" ─────────────── */

let clockNow = Date.now()
let clockTimer: number | undefined
const clockListeners = new Set<() => void>()

function tickClock() {
  clockNow = Date.now()
  for (const listener of clockListeners) listener()
}

function onClockVisibility() {
  // Timers sleep in a backgrounded app: catch up as soon as it is back.
  if (document.visibilityState === "visible") tickClock()
}

function subscribeClock(listener: () => void) {
  clockListeners.add(listener)
  if (clockTimer === undefined) {
    clockNow = Date.now()
    clockTimer = window.setInterval(tickClock, 60_000)
    document.addEventListener("visibilitychange", onClockVisibility)
  }
  return () => {
    clockListeners.delete(listener)
    if (!clockListeners.size && clockTimer !== undefined) {
      window.clearInterval(clockTimer)
      clockTimer = undefined
      document.removeEventListener("visibilitychange", onClockVisibility)
    }
  }
}

/** Date.now(), refreshed every minute (and when the app comes back to the foreground). */
export function useMinuteClock(): number {
  return useSyncExternalStore(subscribeClock, () => clockNow, () => clockNow)
}
