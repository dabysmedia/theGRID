import type { WearableProvider } from "@/lib/wearable-sources"

/** One connected wearable, as GET /api/wearables/status and POST /api/wearables/sync return it. */
export type WearableStatus = {
  provider: WearableProvider
  label: string
  lastSyncAt: string | null
  lastError: string | null
  needsAttention: boolean
}

/** What a manual sync did for one provider. */
export type WearableSyncResult = {
  provider: WearableProvider
  outcome: "synced" | "skipped" | "error"
  /** Set when skipped: already syncing, or synced under a minute ago. */
  reason?: "in-flight" | "cooldown"
  error?: string
}
