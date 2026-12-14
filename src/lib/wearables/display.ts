/**
 * Wording for a profile's own wearable sync status (the grade hero's line under
 * your name, the pull-to-refresh spinner). Pure, so it runs on either side.
 */

/** After this long without a sync, your own status line turns amber. */
export const WEARABLE_STALE_MS = 2 * 60 * 60 * 1000

/** "just now", "4 min ago", "2 h ago", "3 d ago"; null when there is no valid time. */
export function syncedAgo(at: string | Date | null | undefined, now: number): string | null {
  if (at == null) return null
  const ms = now - new Date(at).getTime()
  if (Number.isNaN(ms)) return null
  // Under a minute, or a little in the future (clock skew), reads as just now.
  if (ms < 60_000) return "just now"
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

/** A short reason for a sync that needs attention, from the stored error text. */
export function attentionReason(lastError: string | null | undefined): string {
  if (lastError && /reconnect|denied access|rejected|could not be read|not connected/i.test(lastError))
    return "reconnect in Settings"
  return "needs attention"
}

export type WearableLineInput = {
  label: string
  lastSyncAt: string | null
  needsAttention: boolean
  lastError?: string | null
}

export type WearableLine = {
  text: string
  /** Amber: the last sync failed (in part), or nothing synced for a while. */
  warn: boolean
  /** The stored error, for a tooltip. */
  detail: string | null
}

/**
 * "Garmin · synced 4 min ago"; "Garmin · synced 3 h ago · overdue";
 * "Garmin · synced 5 min ago · needs attention"; "Garmin · reconnect in Settings"
 * (never synced, and the last try failed); "Garmin · waiting for first sync".
 */
export function wearableSyncLine(input: WearableLineInput, now: number): WearableLine {
  const ago = syncedAgo(input.lastSyncAt, now)
  const synced = ago ? input.label + " · synced " + ago : input.label
  if (input.needsAttention) {
    return {
      text: synced + " · " + attentionReason(input.lastError),
      warn: true,
      detail: input.lastError?.trim() || null,
    }
  }
  if (!ago) return { text: input.label + " · waiting for first sync", warn: false, detail: null }
  if (now - new Date(input.lastSyncAt!).getTime() > WEARABLE_STALE_MS)
    return { text: synced + " · overdue", warn: true, detail: null }
  return { text: synced, warn: false, detail: null }
}

/** "Garmin", "Whoop and Google Health", "A, B and C". */
export function joinProviderLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? ""
  return labels.slice(0, -1).join(", ") + " and " + labels[labels.length - 1]
}

/** The pull-to-refresh spinner's label: what is syncing, or just "Refreshing". */
export function syncingLabel(labels: readonly string[]): string {
  return labels.length ? "Syncing " + joinProviderLabels(labels) : "Refreshing"
}
