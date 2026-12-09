"use client"

import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react"
import { useActiveDate } from "@/context/DateContext"
import { useWorkoutPlanner } from "@/context/WorkoutPlannerContext"
import { cn, parseLocalDate } from "@/lib/utils"
import { format } from "date-fns"

export function DatePicker({ compact = false }: { compact?: boolean }) {
  const { activeDate, isToday, goToday, goPrev, goNext, canGoNext } = useActiveDate()
  const { openPlanner } = useWorkoutPlanner()

  const dateObj = parseLocalDate(activeDate)
  const display = format(dateObj, "EEEE, MMMM d").toUpperCase()
  // Compact (hub header) only: phones cannot fit the long form next to the
  // wordmark and avatar, where it used to be cut down to "TUESDAY, DE…" or "T".
  const displayShort = format(dateObj, "EEE, MMM d").toUpperCase()
  const displayTiny = format(dateObj, "MMM d").toUpperCase()

  return (
    <div className={cn("flex items-center gap-1", compact ? "min-w-0 flex-nowrap" : "flex-wrap")}>
      {/* Prev day */}
      <button
        onClick={goPrev}
        type="button"
        className={cn(
          "flex touch-manipulation items-center justify-center rounded-xl text-muted-foreground/50 transition-colors hover:bg-grid-accent-dim hover:text-primary press-scale",
          compact ? "h-8 w-7 shrink-0 sm:w-8" : "h-11 w-11 sm:h-8 sm:w-8",
        )}
        aria-label="Previous day"
      >
        <ChevronLeft className="h-5 w-5 sm:h-4 sm:w-4" />
      </button>

      {/* Date display — clickable */}
      <button
        type="button"
        onClick={(event) => openPlanner(activeDate, event.currentTarget)}
        aria-label={`Open workout planner for ${format(dateObj, "EEEE, MMMM d")}`}
        className={cn(
          "group relative inline-flex touch-manipulation items-center rounded-xl uppercase transition-[transform,background-color,border-color,color,box-shadow,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
          compact
            ? "min-h-8 min-w-0 truncate whitespace-nowrap px-1.5 py-1 text-[9px] tracking-[0.07em] sm:px-2 sm:text-[10px]"
            : "min-h-11 px-3 py-2.5 text-xs tracking-[0.1em] sm:min-h-0 sm:py-1.5",
          isToday
            ? "text-muted-foreground hover:bg-glass-highlight/30 hover:text-foreground"
            : "border border-primary/20 bg-grid-accent-dim font-semibold text-primary",
        )}
      >
        <span
          className={cn(
            "text-muted-foreground/40 mr-1.5 group-hover:text-muted-foreground/60 transition-colors",
            compact && "max-[389px]:hidden",
          )}
        >
          {"//"}
        </span>
        {compact ? (
          <>
            <span className="truncate min-[360px]:hidden">{displayTiny}</span>
            <span className="hidden truncate min-[360px]:inline min-[560px]:hidden">{displayShort}</span>
            <span className="hidden truncate min-[560px]:inline">{display}</span>
          </>
        ) : (
          <span className="truncate">{display}</span>
        )}
        <CalendarDays
          className={cn(
            "ml-1.5 size-3 shrink-0 opacity-45 transition-opacity group-hover:opacity-80",
            compact && "max-[359px]:hidden",
          )}
          aria-hidden
        />
        {!isToday && (
          <span className="absolute -top-px -right-px w-1.5 h-1.5 bg-primary rounded-full animate-pulse" />
        )}
      </button>

      {/* Next day */}
      <button
        type="button"
        onClick={goNext}
        disabled={!canGoNext}
        className={cn(
          "flex touch-manipulation items-center justify-center rounded-xl text-muted-foreground/50 transition-colors hover:bg-grid-accent-dim hover:text-primary press-scale",
          "disabled:pointer-events-none disabled:opacity-25",
          compact ? "h-8 w-7 shrink-0 sm:w-8" : "h-11 w-11 sm:h-8 sm:w-8",
        )}
        aria-label="Next day"
      >
        <ChevronRight className="h-5 w-5 sm:h-4 sm:w-4" />
      </button>

      {/* Return to today */}
      {!isToday && (
        <button
          type="button"
          onClick={goToday}
          className={cn(
            "flex touch-manipulation items-center gap-1.5 rounded-xl border border-primary/20 bg-grid-accent-dim font-semibold uppercase text-primary transition-[transform,background-color,border-color,color,box-shadow,opacity] hover:border-primary/35 hover:bg-primary/20",
            compact
              ? "ml-0 min-h-8 px-2 py-1 text-[9px] tracking-[0.08em]"
              : "ml-1.5 min-h-11 px-3 py-2 text-[10px] tracking-[0.12em] sm:min-h-0 sm:px-2.5 sm:py-1.5",
          )}
        >
          <RotateCcw className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
          Today
        </button>
      )}
    </div>
  )
}
