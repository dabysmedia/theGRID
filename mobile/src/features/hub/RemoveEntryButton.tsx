/**
 * Taking back something logged by accident, where the hub lists it. Port of
 * src/components/hub/RemoveEntryButton.tsx.
 *
 * Two taps: the bin, then "Remove", so a stray tap never deletes anything.
 * The confirm backs out on its own after a few seconds, or with the ✕. Once
 * removed, the row it sits in folds away (the caller wraps the row in
 * ~/ui/Collapse and shuts it), and the area reloads after the fold.
 *
 *   const removeEntry = useRemoveEntry()
 *   const { removed, markRemoved } = useRemovedIds()
 *   <Collapse open={!removed.has(row.id)}>
 *     … <RemoveEntryButton what="Cycling, 30 minutes, today" onRemove={async () => {
 *         const ok = await removeEntry(`/api/cardio?id=${row.id}`, { settleMs: REMOVE_SETTLE_MS })
 *         if (ok) markRemoved(row.id)
 *         return ok
 *       }} />
 *   </Collapse>
 */
import { Trash2, X } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from "react-native"
import Animated from "react-native-reanimated"

import { ApiError } from "~/api/client"
import { apiSend, useLogSaved } from "~/data/query"
import { alpha, motion, mutedFg, px, sp } from "~/theme"
import { haptic } from "~/ui/haptics"
import { enter } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** How long the confirm waits before it quietly backs out. */
const CONFIRM_MS = 4000
const FAILED_MS = 2500

/**
 * How long a removed row takes to fold away (~/ui/Collapse's default), so the
 * area's reload, which drops the row for good, lands once it has.
 */
export const REMOVE_SETTLE_MS = motion.section

/** Tailwind's reds, as the web's confirm uses them. */
const RED_100 = "#fee2e2"
const RED_300 = "#fca5a5"
const RED_400 = "#f87171"
const RED_500 = "#ef4444"

/** The web's `size-8` / `h-8`. */
const BUTTON = sp(8)
/** Brings the controls up to a 44pt touch target on every phone size. */
const SLOP = Math.max(0, Math.round((44 - BUTTON) / 2))

type Stage = "idle" | "confirm" | "busy" | "failed"

export function RemoveEntryButton({
  what,
  onRemove,
  onConfirmingChange,
  style,
}: {
  /** What goes, read out as "Remove …", e.g. "Cycling, 30 minutes, today". */
  what: string
  /** Deletes the entry; resolves true once it is gone. */
  onRemove: () => Promise<boolean>
  /**
   * True while the confirm (or its outcome) is showing instead of the bin, so a
   * neighbour that shares the line can make room. Pass a stable function.
   */
  onConfirmingChange?: (confirming: boolean) => void
  style?: StyleProp<ViewStyle>
}) {
  const [stage, setStage] = useState<Stage>("idle")
  const confirming = stage !== "idle"

  // The confirm backs out after a few seconds; a failure note clears itself.
  useEffect(() => {
    if (stage !== "confirm" && stage !== "failed") return
    const timer = setTimeout(() => setStage("idle"), stage === "failed" ? FAILED_MS : CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [stage])

  useEffect(() => {
    onConfirmingChange?.(confirming)
  }, [confirming, onConfirmingChange])
  // Gone (its entry removed), it no longer takes room from anyone.
  useEffect(() => () => onConfirmingChange?.(false), [onConfirmingChange])

  const remove = async () => {
    setStage("busy")
    let removed = false
    try {
      removed = await onRemove()
    } catch {
      removed = false
    }
    if (removed) {
      // The row folds away under the button; nothing left to reset.
      haptic("success")
      return
    }
    haptic("error")
    setStage("failed")
  }

  if (stage === "idle") {
    return (
      <Press
        onPress={() => setStage("confirm")}
        accessibilityLabel={`Remove ${what}`}
        hitSlop={SLOP}
        pressedOpacity={0.6}
        style={[styles.bin, style]}
      >
        <Trash2 size={sp(3.5)} color={mutedFg(0.5)} strokeWidth={2} />
      </Press>
    )
  }

  return (
    <Animated.View entering={enter.pop} style={[styles.confirm, style]}>
      {stage === "failed" ? (
        <T size={px(11)} w="medium" c={RED_300} accessibilityRole="alert" style={styles.failed}>
          Couldn’t remove
        </T>
      ) : (
        <>
          <Press
            onPress={() => void remove()}
            disabled={stage === "busy"}
            feedback="medium"
            accessibilityLabel={`Confirm: remove ${what}`}
            hitSlop={{ top: SLOP, bottom: SLOP, left: SLOP }}
            style={styles.removeButton}
          >
            {stage === "busy" ? (
              <ActivityIndicator size="small" color={RED_100} style={styles.spinner} />
            ) : (
              <Trash2 size={sp(3.5)} color={RED_100} strokeWidth={2} />
            )}
            <T size={px(11)} w="semibold" c={RED_100}>
              Remove
            </T>
          </Press>
          <Press
            onPress={() => setStage("idle")}
            disabled={stage === "busy"}
            accessibilityLabel="Keep it"
            hitSlop={{ top: SLOP, bottom: SLOP, right: SLOP }}
            pressedOpacity={0.6}
            style={styles.keep}
          >
            <X size={sp(3.5)} color={mutedFg(0.7)} strokeWidth={2} />
          </Press>
        </>
      )}
    </Animated.View>
  )
}

/**
 * Deletes one logged entry and tells every screen (the web's
 * `removeLoggedEntry`): resolves true when the server removed it, or already
 * had (removed on another device). With `settleMs` the refresh waits that
 * long, so the removed row can fold away before the reload drops it.
 */
export function useRemoveEntry() {
  const logSaved = useLogSaved()
  return useCallback(
    async (path: string, { settleMs = 0 }: { settleMs?: number } = {}): Promise<boolean> => {
      try {
        await apiSend("DELETE", path)
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.status === 404)) return false
      }
      if (settleMs > 0) setTimeout(() => void logSaved(), settleMs)
      else await logSaved()
      return true
    },
    [logSaved],
  )
}

const styles = StyleSheet.create({
  bin: { width: BUTTON, height: BUTTON, alignItems: "center", justifyContent: "center", borderRadius: 9999 },
  confirm: { flexDirection: "row", alignItems: "center", gap: sp(1), flexShrink: 0 },
  removeButton: {
    height: BUTTON,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: alpha(RED_400, 0.35),
    backgroundColor: alpha(RED_500, 0.15),
    paddingHorizontal: sp(3),
  },
  spinner: { width: sp(3.5), height: sp(3.5), transform: [{ scale: 0.7 }] },
  keep: { width: BUTTON, height: BUTTON, alignItems: "center", justifyContent: "center", borderRadius: 9999 },
  failed: { paddingHorizontal: sp(1) },
})

/**
 * The rows removed from a list, shut at once while the area reloads (see the
 * file comment). The reload that follows drops them for good.
 */
export function useRemovedIds() {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set())
  const markRemoved = useCallback((id: string) => setRemoved((current) => new Set(current).add(id)), [])
  return { removed, markRemoved }
}
