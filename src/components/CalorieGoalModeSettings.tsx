"use client"

import { useCallback, useEffect, useState } from "react"
import { Equal, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import {
  CALORIE_GOAL_MODE_LABELS,
  CALORIE_GOAL_MODES,
  parseCalorieGoalMode,
  type CalorieGoalMode,
} from "@/lib/calorie-goal-mode"
import { cn } from "@/lib/utils"

const MODE_ICONS: Record<CalorieGoalMode, LucideIcon> = {
  cut: TrendingDown,
  bulk: TrendingUp,
  maintain: Equal,
}

/**
 * Cutting / Bulking / Maintenance — decides which side of the calorie target counts as
 * a hit for grades, consistency and the daily calorie readout. Saves on tap.
 */
export function CalorieGoalModeSettings() {
  const { user } = useUser()
  const [mode, setMode] = useState<CalorieGoalMode | null>(null)
  const [stored, setStored] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    if (!user?.id) return
    try {
      const response = await apiFetch("/api/user/calorie-goal-mode", { cache: "no-store" })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not load goal mode.")
      setMode(parseCalorieGoalMode(data.calorieGoalMode))
      setStored(Boolean(data.stored))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load goal mode.")
    }
  }, [user?.id])

  useEffect(() => {
    setMessage("")
    setError("")
    void load()
  }, [load])

  async function choose(next: CalorieGoalMode) {
    if (busy || (next === mode && stored)) return
    const previous = mode
    setMode(next)
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const response = await apiFetch("/api/user/calorie-goal-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ calorieGoalMode: next }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(typeof data.error === "string" ? data.error : "Could not save goal mode.")
      }
      setStored(true)
      setMessage(`${CALORIE_GOAL_MODE_LABELS[next].label} saved. ${CALORIE_GOAL_MODE_LABELS[next].description}`)
      window.dispatchEvent(new CustomEvent("grid:goals-updated", { detail: { category: "calories" } }))
    } catch (caught) {
      setMode(previous)
      setError(caught instanceof Error ? caught.message : "Could not save goal mode.")
    } finally {
      setBusy(false)
    }
  }

  if (!user) return null

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold tracking-wide text-foreground">Goal mode</h3>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/80">
          Sets which side of your calorie target counts as a hit for grades, consistency and the daily readout.
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Calorie goal mode">
        {CALORIE_GOAL_MODES.map((option) => {
          const Icon = MODE_ICONS[option]
          const active = mode === option
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy || mode == null}
              onClick={() => void choose(option)}
              className={cn(
                "rounded-2xl border p-3.5 text-left transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35",
                active
                  ? "border-primary/45 bg-primary/[0.085] ring-1 ring-primary/20"
                  : "border-border/30 bg-muted/[0.08] hover:border-border/50 hover:bg-muted/[0.13]",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-xl border",
                    active
                      ? "border-primary/30 bg-primary/15 text-primary"
                      : "border-border/30 bg-muted/15 text-muted-foreground/75",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                </div>
                <span
                  className={cn(
                    "mt-1 size-4 rounded-full border p-[3px]",
                    active ? "border-primary" : "border-muted-foreground/35",
                  )}
                  aria-hidden
                >
                  <span className={cn("block size-full rounded-full", active && "bg-primary")} />
                </span>
              </div>
              <p className="mt-2.5 text-sm font-semibold text-foreground">{CALORIE_GOAL_MODE_LABELS[option].label}</p>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground/65">
                {CALORIE_GOAL_MODE_LABELS[option].description}
              </p>
            </button>
          )
        })}
      </div>

      {!stored && mode ? (
        <p className="text-[10px] leading-relaxed text-muted-foreground/60">
          Defaulted from your current goals. Tap a mode to save it to this profile.
        </p>
      ) : null}
      {error ? <p className="text-[11px] text-destructive" role="alert">{error}</p> : null}
      {message ? <p className="text-[11px] leading-snug text-primary/90">{message}</p> : null}
    </div>
  )
}
