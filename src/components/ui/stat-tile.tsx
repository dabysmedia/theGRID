import type { ReactNode } from "react"
import { statTileClass } from "@/components/ui/styles"
import { cn } from "@/lib/utils"

/**
 * Read-only label/value tile. Renders `<dt>`/`<dd>`, so place it inside a `<dl>`.
 * Values wrap instead of truncating so long numbers survive 320px screens.
 */
export function StatTile({
  label,
  value,
  className,
}: {
  label: ReactNode
  value: ReactNode
  className?: string
}) {
  return (
    <div data-slot="stat-tile" className={cn(statTileClass, className)}>
      <dt className="type-hud-micro">{label}</dt>
      {/* Keyed by its text so a changed number re-plays the short settle. */}
      <dd
        key={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
        className="ui-value-change mt-1.5 break-words text-xl font-bold leading-none tracking-tight tabular-nums text-foreground"
      >
        {value}
      </dd>
    </div>
  )
}
