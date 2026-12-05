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
