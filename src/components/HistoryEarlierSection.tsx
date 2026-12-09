"use client"

import { useId, useState } from "react"
import { ChevronDown } from "lucide-react"
import { HubCollapse } from "@/components/hub/HubMotion"
import { DISCLOSURE_MOTION_MS } from "@/components/ui/disclosure"
import { surfaceCardClass } from "@/components/ui/styles"
import { cn } from "@/lib/utils"

type HistoryEarlierSectionProps = {
  /** Number of distinct earlier days inside the disclosure */
  dayCount: number
  children: React.ReactNode
  className?: string
}

/**
 * Collapsible wrapper for non-today history days. Shares the Disclosure motion
 * (HubCollapse) and the Community inset-card surface instead of a bare
 * `<details>`, which snapped open with no transition.
 */
export function HistoryEarlierSection({
  dayCount,
  children,
  className,
}: HistoryEarlierSectionProps) {
  const [open, setOpen] = useState(false)
  const contentId = useId()
  if (dayCount === 0) return null
  return (
    <div className={cn(surfaceCardClass, "overflow-hidden", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <span className="text-sm font-semibold text-foreground">
          Earlier days
          <span className="ml-1.5 font-medium tabular-nums text-muted-foreground">
            ({dayCount})
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground/70 transition-transform duration-[var(--motion-base)] ease-[var(--motion-ease)] motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      <HubCollapse open={open} durationMs={DISCLOSURE_MOTION_MS}>
        <div id={contentId} inert={!open} className="space-y-3 border-t border-white/10 px-1 pb-2 pt-2">
          {children}
        </div>
      </HubCollapse>
    </div>
  )
}

export function HistoryArchivedNote({
  archivedDayCount,
  className,
}: {
  archivedDayCount: number
  className?: string
}) {
  if (archivedDayCount <= 0) return null
  return (
    <p
      className={cn(
        "text-[10px] leading-relaxed text-muted-foreground/70 px-1",
        className
      )}
    >
      {archivedDayCount} older day{archivedDayCount === 1 ? "" : "s"} are not listed here. They still
      count toward Stats and trends.
    </p>
  )
}
