"use client"

import { useState } from "react"
import { Activity, Plus, X } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  DEFAULT_PLANNED_CARDIO_MINUTES,
  MAX_PLANNED_CARDIO_MINUTES,
  PLANNED_CARDIO_PRESETS,
  type PlannedCardioRow,
} from "@/lib/cardio-plan"

/**
 * Cardio half of a day plan, shared by the Workout planner modal and the Community
 * calendar: quick minute presets, a custom-minutes input, and a remove control.
 * Independent of the workout choices in `PlanDayOptions`. Picking the planned duration
 * again unplans it. Persistence goes through `setPlannedCardio`.
 */
export function PlanCardioOptions({
  planned,
  savingKey,
  onPick,
  headingId = "plan-cardio-heading",
}: {
  planned: PlannedCardioRow | null
  savingKey: string | null
  /** Minutes to plan, or `null` to remove the planned cardio. */
  onPick: (minutes: number | null) => void
  headingId?: string
}) {
  const [custom, setCustom] = useState("")
  const amount = Number(custom)
  // Empty input plans the default duration (only when nothing is planned yet, so the
  // add button never silently toggles a plan off); otherwise whole minutes in range.
  const emptyCustom = custom.trim() === ""
  const validCustom = emptyCustom
    ? planned == null
    : Number.isFinite(amount) && amount >= 1 && amount <= MAX_PLANNED_CARDIO_MINUTES
  const busy = savingKey != null
  const customPlanned =
    planned != null && !(PLANNED_CARDIO_PRESETS as readonly number[]).includes(planned.minutes)

  return (
    <div className="space-y-2" data-dialog-motion-part="controls">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={headingId} className="type-hud-subsection">
          Cardio
        </h3>
        <p className="text-[11px] text-muted-foreground/60">
          {planned ? `${planned.minutes} min planned` : "Separate from your lift"}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-labelledby={headingId}>
        {PLANNED_CARDIO_PRESETS.map((minutes) => {
          const active = planned?.minutes === minutes
          return (
            <button
              key={minutes}
              type="button"
              disabled={busy}
              aria-pressed={active}
              aria-label={active ? `Unplan ${minutes} minutes of cardio` : `Plan ${minutes} minutes of cardio`}
              onClick={() => onPick(minutes)}
              className={cn(
                "flex min-h-11 touch-manipulation items-center justify-center gap-1.5 rounded-2xl px-2 py-2 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-300/40 disabled:opacity-50",
                active
                  ? "bg-teal-300/15 text-teal-200"
                  : "bg-white/[0.04] text-foreground hover:bg-white/[0.07]",
              )}
            >
              <Activity className="size-3.5 opacity-70" aria-hidden />
              {minutes} min
            </button>
          )
        })}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!validCustom || busy) return
          onPick(emptyCustom ? DEFAULT_PLANNED_CARDIO_MINUTES : Math.round(amount))
          setCustom("")
        }}
      >
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Custom planned cardio minutes</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max={MAX_PLANNED_CARDIO_MINUTES}
            step="1"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            placeholder={
              customPlanned
                ? `${planned!.minutes} min planned`
                : `Custom (default ${DEFAULT_PLANNED_CARDIO_MINUTES})`
            }
            className={cn(
              "h-10 w-full rounded-xl border bg-black/15 px-3 pr-11 text-sm tabular-nums outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-teal-300/35",
              customPlanned ? "border-teal-300/30" : "border-white/[0.09]",
            )}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
            MIN
          </span>
        </label>
        <button
          type="submit"
          disabled={!validCustom || busy}
          aria-label={
            emptyCustom
              ? `Plan cardio (${DEFAULT_PLANNED_CARDIO_MINUTES} minutes)`
              : "Plan custom cardio duration"
          }
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-300/15 text-teal-200 transition-colors hover:bg-teal-300/25 disabled:opacity-40"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </form>
      {planned ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => onPick(null)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/55 transition-colors hover:text-foreground disabled:opacity-50"
        >
          <X className="size-3" aria-hidden />
          Remove cardio
        </button>
      ) : null}
    </div>
  )
}
