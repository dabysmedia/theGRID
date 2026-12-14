import "server-only"

import { prisma } from "@/lib/prisma"
import { syncGarmin } from "@/lib/garmin/sync"
import { isGoogleHealthConfigured } from "@/lib/google-health/config"
import { syncGoogleHealthForUser } from "@/lib/google-health/sync"
import { isStravaConfigured } from "@/lib/strava/config"
import { recordStravaSyncError, syncStravaForUser } from "@/lib/strava/sync"
import { isWhoopConfigured } from "@/lib/whoop/config"
import { recordWhoopSyncError, syncWhoopForUser } from "@/lib/whoop/sync"
import type { WearableProvider } from "@/lib/wearable-sources"
import { beginManualSync, syncGuardKey, wearableSyncGuard } from "@/lib/wearables/sync-guard"
import type { WearableStatus, WearableSyncResult } from "@/lib/wearables/types"

export type { WearableStatus, WearableSyncResult }

/** Trailing days a manual sync pulls (Garmin always pulls its fixed seven-day window). */
export const WEARABLE_SYNC_DEFAULT_DAYS = 3
export const WEARABLE_SYNC_MAX_DAYS = 7

const LABEL: Record<WearableProvider, string> = {
  garmin: "Garmin",
  whoop: "Whoop",
  "google-health": "Google Health",
  strava: "Strava",
}

/**
 * The profile's connected wearables, primary first: the same order the crew
 * card picks its one wearable by (community-month.ts). Whoop comes before
 * Google Health because a Whoop profile's Google Health link is steps only.
 */
export async function wearableStatuses(userId: string): Promise<WearableStatus[]> {
  const sync = { select: { lastSyncAt: true, lastSyncError: true } } as const
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      garminConnection: { select: { lastSyncAt: true, lastError: true } },
      whoopConnection: sync,
      googleHealthConnection: sync,
      stravaConnection: sync,
    },
  })
  if (!user) return []
  const rows: Array<[WearableProvider, { lastSyncAt: Date | null; error: string | null } | null]> = [
    [
      "garmin",
      user.garminConnection && {
        lastSyncAt: user.garminConnection.lastSyncAt,
        error: user.garminConnection.lastError,
      },
    ],
    [
      "whoop",
      user.whoopConnection && {
        lastSyncAt: user.whoopConnection.lastSyncAt,
        error: user.whoopConnection.lastSyncError,
      },
    ],
    [
      "google-health",
      user.googleHealthConnection && {
        lastSyncAt: user.googleHealthConnection.lastSyncAt,
        error: user.googleHealthConnection.lastSyncError,
      },
    ],
    [
      "strava",
      user.stravaConnection && {
        lastSyncAt: user.stravaConnection.lastSyncAt,
        error: user.stravaConnection.lastSyncError,
      },
    ],
  ]
  return rows.flatMap(([provider, row]) =>
    row
      ? [
          {
            provider,
            label: LABEL[provider],
            lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
            lastError: row.error ?? null,
            needsAttention: Boolean(row.error),
          },
        ]
      : [],
  )
}

/** A server set-up problem, not the member's: never stored as their sync error. */
class NotConfiguredError extends Error {}

async function syncProvider(provider: WearableProvider, userId: string, days: number) {
  switch (provider) {
    case "garmin":
      // Stores its own lastError (friendly text) and throws a GarminError with it.
      await syncGarmin(userId)
      return
    case "google-health":
      if (!isGoogleHealthConfigured())
        throw new NotConfiguredError("Google Health is not configured on the server.")
      try {
        await syncGoogleHealthForUser(userId, { days })
      } catch (err) {
        const message = err instanceof Error ? err.message : "Sync failed"
        await prisma.googleHealthConnection
          .updateMany({ where: { userId }, data: { lastSyncError: message } })
          .catch(() => {})
        throw err
      }
      return
    case "strava":
      if (!isStravaConfigured()) throw new NotConfiguredError("Strava is not configured on the server.")
      try {
        await syncStravaForUser(userId, { days })
      } catch (err) {
        throw new Error(await recordStravaSyncError(userId, err))
      }
      return
    case "whoop":
      if (!isWhoopConfigured()) throw new NotConfiguredError("Whoop is not configured on the server.")
      try {
        await syncWhoopForUser(userId, { days })
      } catch (err) {
        throw new Error(await recordWhoopSyncError(userId, err))
      }
      return
  }
}

/**
 * Syncs every wearable connected to the profile, one after another (they all
 * write to the one SQLite file). A provider that is already syncing (a
 * scheduled run, or another tap) or synced under a minute ago is skipped, not
 * an error. Returns the statuses as they stand afterwards.
 */
export async function syncWearables(
  userId: string,
  opts?: { days?: number },
): Promise<{ providers: WearableStatus[]; results: WearableSyncResult[] }> {
  const days = Math.min(
    Math.max(Math.round(opts?.days ?? WEARABLE_SYNC_DEFAULT_DAYS) || WEARABLE_SYNC_DEFAULT_DAYS, 1),
    WEARABLE_SYNC_MAX_DAYS,
  )
  const guard = wearableSyncGuard()
  const results: WearableSyncResult[] = []
  for (const status of await wearableStatuses(userId)) {
    const { provider } = status
    const start = beginManualSync(guard, syncGuardKey(provider, userId), {
      now: Date.now(),
      lastSyncAt: status.lastSyncAt,
    })
    if (!start.run) {
      results.push({ provider, outcome: "skipped", reason: start.reason })
      continue
    }
    try {
      await syncProvider(provider, userId, days)
      results.push({ provider, outcome: "synced" })
    } catch (err) {
      if (!(err instanceof NotConfiguredError))
        console.error(`[wearables sync] user=${userId} provider=${provider} failed:`, err)
      results.push({
        provider,
        outcome: "error",
        error: err instanceof Error && err.message ? err.message : "Sync failed.",
      })
    } finally {
      start.release()
    }
  }
  return { providers: await wearableStatuses(userId), results }
}
