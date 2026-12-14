"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Trash2, X } from "lucide-react"
import { cn } from "@/lib/utils"

/** How long the confirm waits before it quietly backs out. */
const CONFIRM_MS = 4000
const FAILED_MS = 2500

type Stage = "idle" | "confirm" | "busy" | "failed"

/**
 * Takes back something logged by accident. Two taps: the bin, then "Remove",
 * so a stray tap never deletes anything. The confirm backs out on its own
 * after a few seconds, or with the ✕.
 */
export function RemoveEntryButton({
  what,
  onRemove,
  className,
}: {
  /** What goes, read out as "Remove …", e.g. "Cycling, 30 minutes, today". */
  what: string
  /** Deletes the entry; resolves true once it is gone. */
  onRemove: () => Promise<boolean>
  className?: string
}) {
  const [stage, setStage] = useState<Stage>("idle")
  const confirmRef = useRef<HTMLButtonElement>(null)
  const binRef = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)

  useEffect(() => {
    if (stage === "confirm") confirmRef.current?.focus({ preventScroll: true })
    if (stage === "idle" && returnFocus.current) {
      returnFocus.current = false
      binRef.current?.focus({ preventScroll: true })
    }
    if (stage !== "confirm" && stage !== "failed") return
    const timer = window.setTimeout(() => setStage("idle"), stage === "failed" ? FAILED_MS : CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [stage])

  async function remove() {
    setStage("busy")
    let removed = false
    try {
      removed = await onRemove()
    } catch {
      removed = false
    }
    // Once removed, the row folds away under the button; nothing left to reset.
    if (!removed) setStage("failed")
  }

  function backOut() {
    returnFocus.current = true
    setStage("idle")
  }

  if (stage === "idle") {
    return (
      <button
        ref={binRef}
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          setStage("confirm")
        }}
        aria-label={`Remove ${what}`}
        className={cn(
          "ui-press grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground/50 transition-colors hover:bg-red-500/10 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-300/70",
          className,
        )}
      >
        <Trash2 className="size-3.5" aria-hidden />
      </button>
    )
  }

  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1 animate-in fade-in zoom-in-95 duration-200", className)}
      onClick={(event) => event.stopPropagation()}
    >
      {stage === "failed" ? (
        <span role="status" className="px-1 text-[11px] font-medium text-red-300">
          Couldn’t remove
        </span>
      ) : (
        <>
          <button
            ref={confirmRef}
            type="button"
            disabled={stage === "busy"}
            onClick={() => void remove()}
            aria-label={`Confirm: remove ${what}`}
            className="ui-press inline-flex h-8 items-center gap-1.5 rounded-full border border-red-400/35 bg-red-500/15 px-3 text-[11px] font-semibold text-red-100 transition-colors hover:bg-red-500/25 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-red-300 disabled:opacity-70"
          >
            {stage === "busy" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="size-3.5" aria-hidden />
            )}
            Remove
          </button>
          <button
            type="button"
            disabled={stage === "busy"}
            onClick={backOut}
            aria-label="Keep it"
            className="ui-press grid size-8 place-items-center rounded-full text-muted-foreground/70 transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/40 disabled:opacity-40"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </>
      )}
    </span>
  )
}

/**
 * Deletes one logged entry and tells the rest of the hub, once the removed
 * row has had time to fold away. Resolves true when the server deleted it.
 */
export async function removeLoggedEntry(
  request: () => Promise<Response>,
  {
    category,
    settleMs = 0,
    after,
  }: {
    category?: string
    /** Wait this long before refreshing, so the removed row can fold away first. */
    settleMs?: number
    /** Reload the area's own data; runs just before the hub is told. */
    after?: () => void
  } = {},
): Promise<boolean> {
  const response = await request()
  // Already gone (removed on another device) counts as removed.
  if (!response.ok && response.status !== 404) return false
  window.setTimeout(() => {
    after?.()
    window.dispatchEvent(new CustomEvent("grid:log-saved", { detail: category ? { category } : undefined }))
  }, settleMs)
  return true
}
