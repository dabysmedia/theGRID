import { apiFetch } from "@/lib/api-fetch"

export const GOOGLE_HEALTH_SYNCED_EVENT = "grid:google-health-synced"
export const LOG_SAVED_EVENT = "grid:log-saved"

type GoogleHealthStatus = {
  configured?: boolean
  connected?: boolean
}

export type GoogleHealthSyncResult =
  | { synced: true }
  | { synced: false; reason: "disconnected" | "unconfigured" | "aborted" | "error" }

let inFlight: Promise<GoogleHealthSyncResult> | null = null

export function shouldRequestGoogleHealthSync(status: GoogleHealthStatus): boolean {
  return Boolean(status.configured && status.connected)
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError"
}

async function doGoogleHealthSync(opts: {
  days: number
  signal?: AbortSignal
}): Promise<GoogleHealthSyncResult> {
  if (opts.signal?.aborted) return { synced: false, reason: "aborted" }

  const syncResponse = await apiFetch("/api/google-health/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ days: opts.days }),
    signal: opts.signal,
  })
  if (syncResponse.status === 503) return { synced: false, reason: "unconfigured" }
  if (syncResponse.status === 400) return { synced: false, reason: "disconnected" }
  if (!syncResponse.ok) return { synced: false, reason: "error" }
  return { synced: true }
}

/**
 * One in-flight Google Health POST at a time. Callers still apply their own
 * stale-window / force-refresh policy before invoking this.
 */
export async function requestGoogleHealthSync(opts: {
  days: number
  signal?: AbortSignal
}): Promise<GoogleHealthSyncResult> {
  if (opts.signal?.aborted) return { synced: false, reason: "aborted" }

  if (!inFlight) {
    inFlight = doGoogleHealthSync(opts).finally(() => {
      inFlight = null
    })
  }

  try {
    const result = await inFlight
    if (opts.signal?.aborted) return { synced: false, reason: "aborted" }
    return result
  } catch (error) {
    if (opts.signal?.aborted || isAbortError(error)) {
      return { synced: false, reason: "aborted" }
    }
    return { synced: false, reason: "error" }
  }
}

/**
 * The app-open Google Health sync still running, if any, settled either way.
 * Pull-to-refresh waits for it before asking the server to sync every wearable
 * (`refreshAppData` in `@/lib/wearables/client`), so the two never overlap.
 */
export function googleHealthSyncSettled(): Promise<unknown> {
  return inFlight ? inFlight.catch(() => undefined) : Promise.resolve()
}

export function notifyAppDataRefreshed(detail?: Record<string, unknown>): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent(GOOGLE_HEALTH_SYNCED_EVENT, { detail }),
  )
  window.dispatchEvent(
    new CustomEvent(LOG_SAVED_EVENT, {
      detail: { silent: true, ...detail },
    }),
  )
}
