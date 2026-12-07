"use client"

import { useCallback, useEffect, useState } from "react"
import { EyeOff } from "lucide-react"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import { cn } from "@/lib/utils"

/**
 * Weight privacy toggle. When on, other community members see this profile's 30-day weight
 * change instead of its weigh-ins (enforced server-side). Saves on tap.
 */
export function WeightPrivacySettings() {
  const { user } = useUser()
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    if (!user?.id) return
    try {
      const response = await apiFetch("/api/user/weight-privacy", { cache: "no-store" })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not load weight privacy.")
      setEnabled(Boolean(data.weightPrivate))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load weight privacy.")
    }
  }, [user?.id])

  useEffect(() => {
    setMessage("")
    setError("")
    void load()
  }, [load])

  async function update(next: boolean) {
    if (busy || enabled == null) return
    const previous = enabled
    setEnabled(next)
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const response = await apiFetch("/api/user/weight-privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weightPrivate: next }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Could not save weight privacy.")
      }
      setEnabled(Boolean(data.weightPrivate))
      setMessage(
        data.weightPrivate
          ? "Weight privacy on. The community sees your 30-day change, not your weight."
          : "Weight privacy off. The community sees your latest weigh-in.",
      )
    } catch (caught) {
      setEnabled(previous)
      setError(caught instanceof Error ? caught.message : "Could not save weight privacy.")
    } finally {
      setBusy(false)
    }
  }

  if (!user) return null

  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/30 bg-muted/15 text-muted-foreground/75">
            <EyeOff className="size-4" aria-hidden />
          </div>
          <div className="min-w-0">
            <h3 id="weight-privacy-label" className="text-sm font-semibold tracking-wide text-foreground">
              Weight privacy
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
              Show my weight trend to the community, not my number. Crew members see your change over
              the last 30 days instead of your weigh-ins. You still see your own weight everywhere.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(enabled)}
          aria-labelledby="weight-privacy-label"
          disabled={busy || enabled == null}
          onClick={() => void update(!enabled)}
          className={cn(
            "relative mt-1 h-7 w-12 shrink-0 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-55",
            enabled ? "border-primary/45 bg-primary/25" : "border-border/45 bg-muted/25",
          )}
        >
          <span
            className={cn(
              "absolute top-1 size-4.5 rounded-full bg-foreground shadow-sm transition-transform",
              enabled ? "translate-x-6" : "translate-x-1",
            )}
          />
        </button>
      </div>
      {error ? <p className="text-[11px] text-destructive" role="alert">{error}</p> : null}
      {message ? <p className="text-[11px] leading-snug text-primary/90" role="status">{message}</p> : null}
    </div>
  )
}
