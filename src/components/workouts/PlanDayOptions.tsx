"use client"

import { cn } from "@/lib/utils"
import { sameWorkoutName, type PlanRoutine, type PlannedWorkoutRow } from "@/lib/workouts/plan-day"
import type { TrainingSplitFocus } from "@/lib/workouts/training-split"

/**
 * Day-planning choices shared by the Workout planner modal and the Community calendar:
 * the training-split focus grid, an optional saved-routine list, and "Clear this day".
 * Selection is reported via callbacks; persistence goes through `replacePlannedDay`.
 */
export function PlanDayOptions({
  focuses,
  splitLabel,
  plans,
  savingKey,
  onFocus,
  onClear,
  routines,
  onRoutine,
  headingId = "routine-heading",
}: {
  focuses: TrainingSplitFocus[]
  splitLabel: string
  plans: readonly Pick<PlannedWorkoutRow, "name">[]
  savingKey: string | null
  onFocus: (focus: TrainingSplitFocus) => void
  onClear: () => void
  /** Saved routines to offer; omitted = focus grid only (the planner modal). */
  routines?: readonly PlanRoutine[]
  onRoutine?: (routine: PlanRoutine) => void
  headingId?: string
}) {
  const routinesHeadingId = `${headingId}-routines`
  return (
    <div className="space-y-3" data-dialog-motion-part="controls">
      <div>
        <h3 id={headingId} className="type-hud-subsection">
          What are you hitting?
        </h3>
        <p className="mt-1 text-[11px] text-muted-foreground/60">{splitLabel}</p>
      </div>
      <div
        className={cn("grid gap-2", focuses.length === 1 ? "grid-cols-1" : "grid-cols-2")}
        role="group"
        aria-labelledby={headingId}
      >
        {focuses.map((focus, index) => {
          const active = plans.some((plan) => sameWorkoutName(plan.name, focus.label))
          return (
            <button
              key={focus.id}
              type="button"
              disabled={savingKey != null}
              aria-pressed={active}
              onClick={() => onFocus(focus)}
              className={cn(
                "min-h-14 touch-manipulation rounded-2xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50",
                focuses.length > 1 &&
                  focuses.length % 2 === 1 &&
                  index === focuses.length - 1 &&
                  "col-span-2",
                active
                  ? "bg-primary/15 text-primary"
                  : "bg-white/[0.04] text-foreground hover:bg-white/[0.07]",
              )}
            >
              <span className="block text-sm font-semibold">{focus.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground/65">
                {focus.hint}
              </span>
            </button>
          )
        })}
      </div>
      {routines && onRoutine && routines.length > 0 ? (
        <div className="space-y-2">
          <h3 id={routinesHeadingId} className="type-hud-subsection">
            Your routines
          </h3>
          <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby={routinesHeadingId}>
            {routines.map((routine) => {
              const active = plans.some((plan) => sameWorkoutName(plan.name, routine.name))
              return (
                <button
                  key={routine.id}
                  type="button"
                  disabled={savingKey != null}
                  aria-pressed={active}
                  onClick={() => onRoutine(routine)}
                  className={cn(
                    "min-h-11 touch-manipulation truncate rounded-2xl px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50",
                    active
                      ? "bg-primary/15 text-primary"
                      : "bg-white/[0.04] text-foreground hover:bg-white/[0.07]",
                  )}
                >
                  {routine.name}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
      {plans.length > 0 ? (
        <button
          type="button"
          disabled={savingKey != null}
          onClick={onClear}
          className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/55 transition-colors hover:text-foreground disabled:opacity-50"
        >
          Clear this day
        </button>
      ) : null}
    </div>
  )
}
