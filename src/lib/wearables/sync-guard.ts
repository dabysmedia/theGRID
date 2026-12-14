import type { WearableProvider } from "@/lib/wearable-sources"

/** Minimum gap between two manual syncs of one provider for one profile. */
export const MANUAL_SYNC_COOLDOWN_MS = 60_000

/**
 * Which provider syncs are running, and when each profile last asked for a
 * manual one. In memory, per server process: theGRID runs as one Node process
 * on Railway, and the schedulers, cron routes and /api/wearables/sync all run
 * inside it. A restart forgets the cooldowns, which only means one extra sync.
 * A second replica would have its own copy; Garmin's and Strava's rate limits
 * are then the backstop.
 */
export type SyncGuardState = {
  inFlight: Set<string>
  lastManualAt: Map<string, number>
}

export function createSyncGuardState(): SyncGuardState {
  return { inFlight: new Set(), lastManualAt: new Map() }
}

const shared = globalThis as typeof globalThis & { __thegridWearableSyncGuard?: SyncGuardState }

/**
 * The process-wide guard. Kept on globalThis because instrumentation (the
 * schedulers) and route handlers can be bundled as separate module graphs, and
 * dev HMR reloads modules: either would otherwise give each its own Set.
 */
export function wearableSyncGuard(): SyncGuardState {
  shared.__thegridWearableSyncGuard ??= createSyncGuardState()
  return shared.__thegridWearableSyncGuard
}

export function syncGuardKey(provider: WearableProvider, userId: string): string {
  return provider + ":" + userId
}

/**
 * Claims `key` for one sync run. Returns the release function, or null when a
 * sync for the same profile and provider is already running (manual or
 * scheduled), in which case the caller skips it.
 */
export function tryBeginSync(state: SyncGuardState, key: string): (() => void) | null {
  if (state.inFlight.has(key)) return null
  state.inFlight.add(key)
  let released = false
  return () => {
    if (released) return
    released = true
    state.inFlight.delete(key)
  }
}

export type ManualSyncStart =
  | { run: true; release: () => void }
  | { run: false; reason: "in-flight" | "cooldown"; retryInMs: number }

/**
 * A manual sync (pull-to-refresh, the hub's sync button) runs unless the same
 * profile and provider is already syncing, or synced within the cooldown:
 * either a manual sync started in the last `cooldownMs`, or any sync (the
 * scheduler, cron, Settings, app-open auto-sync) finished then, per the
 * connection's `lastSyncAt`. A failed manual attempt still counts, so a
 * rate-limited provider isn't hammered by repeated pulls.
 */
export function beginManualSync(
  state: SyncGuardState,
  key: string,
  opts: { now: number; lastSyncAt?: Date | string | null; cooldownMs?: number },
): ManualSyncStart {
  const cooldownMs = opts.cooldownMs ?? MANUAL_SYNC_COOLDOWN_MS
  if (state.inFlight.has(key)) return { run: false, reason: "in-flight", retryInMs: cooldownMs }
  const lastSyncMs = opts.lastSyncAt == null ? NaN : new Date(opts.lastSyncAt).getTime()
  const lastManualMs = state.lastManualAt.get(key) ?? NaN
  const latest = Math.max(
    Number.isFinite(lastSyncMs) ? lastSyncMs : -Infinity,
    Number.isFinite(lastManualMs) ? lastManualMs : -Infinity,
  )
  const elapsed = opts.now - latest
  // A timestamp in the future (clock skew) counts as just now.
  if (Number.isFinite(latest) && elapsed < cooldownMs) {
    return { run: false, reason: "cooldown", retryInMs: cooldownMs - Math.max(0, elapsed) }
  }
  const release = tryBeginSync(state, key)
  if (!release) return { run: false, reason: "in-flight", retryInMs: cooldownMs }
  state.lastManualAt.set(key, opts.now)
  return { run: true, release }
}
