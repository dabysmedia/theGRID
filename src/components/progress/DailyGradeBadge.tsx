import { cn } from "@/lib/utils"
import type { DailyGrade } from "@/lib/grid-progress"

const colors: Record<DailyGrade, string> = {
  // S: full-combo day. Animated rainbow border + letter (see `.grade-badge-s` in globals.css).
  S: "grade-badge-s border-transparent text-white",
  A: "border-emerald-300/40 bg-emerald-400/15 text-emerald-200",
  B: "border-sky-300/40 bg-sky-400/15 text-sky-200",
  C: "border-violet-300/40 bg-violet-400/15 text-violet-200",
  F: "border-rose-300/40 bg-rose-400/15 text-rose-200",
}

export function DailyGradeBadge({ grade, className }: { grade: DailyGrade; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-12 items-center justify-center gap-1 rounded-lg border px-2 py-1",
        colors[grade],
        className,
      )}
    >
      <span className="text-[9px] font-semibold uppercase tracking-wide">Grade</span>
      <span
        className={cn(
          "font-kelly-slab text-base leading-none",
          grade === "S" && "grade-badge-s__letter",
        )}
      >
        {grade}
      </span>
    </span>
  )
}

/** Compact letter-only grade chip (e.g. the hub Crew Board tile's "today" teaser). */
export function GradeLetterBadge({
  grade,
  label,
  className,
  letterClassName,
}: {
  grade: DailyGrade
  /** Accessible / hover description, e.g. "Carlos: grade A". */
  label?: string
  className?: string
  /** Overrides for the letter itself (e.g. a smaller size in calendar-cell corners). */
  letterClassName?: string
}) {
  return (
    <span
      title={label}
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-md border",
        colors[grade],
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "font-kelly-slab text-[11px] leading-none",
          grade === "S" && "grade-badge-s__letter",
          letterClassName,
        )}
      >
        {grade}
      </span>
      <span className="sr-only">{label ?? `Grade ${grade}`}</span>
    </span>
  )
}

/** Grade-styled chip showing how many days a member earned `grade` (e.g. leaderboard A/S counts). */
export function GradeCountBadge({
  grade,
  count,
  period = "all-time",
  className,
}: {
  grade: DailyGrade
  count: number
  /** Span the count covers, for the tooltip and screen readers (default "all-time"). */
  period?: string
  className?: string
}) {
  const days = count === 1 ? "day" : "days"
  return (
    <span
      title={`${count} ${grade} ${days} ${period}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5",
        colors[grade],
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "font-kelly-slab text-sm leading-none",
          grade === "S" && "grade-badge-s__letter",
        )}
      >
        {grade}
      </span>
      <span aria-hidden className="text-xs font-semibold tabular-nums leading-none">
        {count.toLocaleString()}
      </span>
      <span className="sr-only">
        {count} {grade} {days} {period}
      </span>
    </span>
  )
}
