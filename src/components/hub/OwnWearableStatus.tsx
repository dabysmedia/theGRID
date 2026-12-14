"use client"

import { useEffect } from "react"
import { RefreshCw } from "lucide-react"
import type { CommunityMember } from "@/lib/community"
import { cn } from "@/lib/utils"
import {
  joinProviderLabels,
  wearableSyncLine,
  type WearableLineInput,
} from "@/lib/wearables/display"
import {
  loadWearableStatus,
  refreshAppData,
  useMinuteClock,
  useWearables,
} from "@/lib/wearables/client"

export type OwnWearable = {
  /** The primary wearable's status; null with none connected. */
  line: WearableLineInput | null
  /** Every connected wearable's name, primary first: what a sync covers. */
  labels: string[]
  syncing: boolean
}

/**
 * Your own wearable status: /api/wearables/status (fresh after every sync, and
 * carrying the error text) over the crew payload's copy, which is what shows
 * until it loads. Reloads when the crew payload's copy changes.
 */
export function useOwnWearable(
  userId: string | null,
  fallback: CommunityMember["wearable"] | null | undefined,
): OwnWearable {
  const { providers, syncing } = useWearables(userId)
  const signature = fallback
    ? `${fallback.provider}|${fallback.lastSyncAt}|${fallback.needsAttention}`
    : "none"
  useEffect(() => {
    if (userId) void loadWearableStatus(userId, { maxAgeMs: 5_000 })
  }, [userId, signature])
  const primary = providers?.[0]
  if (primary) {
    return { line: primary, labels: providers.map((p) => p.label), syncing }
  }
  if (fallback) {
    return {
      line: {
        label: fallback.provider,
        lastSyncAt: fallback.lastSyncAt,
        needsAttention: fallback.needsAttention,
      },
      labels: [fallback.provider],
      syncing,
    }
  }
  return { line: null, labels: [], syncing }
}

/** "Garmin · synced 4 min ago", amber with a short reason when it needs a look. */
export function OwnWearableLine({ wearable }: { wearable: WearableLineInput | null }) {
  const now = useMinuteClock()
  if (!wearable) return <p className="text-xs text-muted-foreground">No wearable connected</p>
  const line = wearableSyncLine(wearable, now)
  return (
    <p
      className={cn(
        "text-xs transition-colors duration-300 motion-reduce:transition-none",
        line.warn ? "text-amber-300/90" : "text-muted-foreground",
      )}
      title={line.detail ?? undefined}
    >
      {line.text}
    </p>
  )
}

/**
 * Syncs every connected wearable now (the same sync as pull-to-refresh). Fixed
 * size: the icon spins in place while a sync runs, so nothing around it moves.
 */
export function OwnWearableSyncButton({
  userId,
  wearable,
}: {
  userId: string
  wearable: OwnWearable
}) {
  const { syncing, labels } = wearable
  const name = joinProviderLabels(labels)
  return (
    <button
      type="button"
      aria-label={`Sync ${name} now`}
      aria-busy={syncing}
      aria-disabled={syncing}
      title={syncing ? `Syncing ${name}…` : `Sync ${name} now`}
      onClick={() => {
        if (!syncing) void refreshAppData({ userId, source: "hub-sync-button" })
      }}
      className="ui-press inline-flex size-8 shrink-0 items-center justify-center self-center rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-disabled:cursor-default aria-disabled:text-primary"
    >
      <RefreshCw
        className={cn(
          "size-3.5",
          syncing && "animate-spin motion-reduce:animate-none [animation-duration:900ms]",
        )}
        aria-hidden
      />
    </button>
  )
}
