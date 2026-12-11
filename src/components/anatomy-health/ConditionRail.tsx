"use client"

import type { AnatomyHealthState, BodyRegionId } from "@/lib/anatomy-health/model"
import { cn } from "@/lib/utils"
import { sectionTitleClass, surfaceCardClass, surfaceCardInteractiveClass, surfaceCardSelectedClass } from "@/components/ui/styles"

export interface ConditionRailProps {
  state: AnatomyHealthState
  onPickRegion?: (id: BodyRegionId) => void
  selectedRegionId: BodyRegionId | null
  /** `plain` = strip outer card (embed in shared panel). */
  variant?: "card" | "plain"
  className?: string
}

export function ConditionRail({
  state,
  onPickRegion,
  selectedRegionId,
  variant = "card",
  className,
}: ConditionRailProps) {
  const localized = Object.values(state.regions).filter((r) => r.injuries.length > 0)
  const plain = variant === "plain"

  const inner = (
    <div
      className={cn(
        "space-y-3",
        plain ? "" : "overflow-y-auto flex-1 min-h-0 p-2"
      )}
    >
        <section aria-label="Global conditions">
          <h4 className="mb-1.5 px-0.5 text-xs font-medium text-muted-foreground">
            Global
          </h4>
          {state.globalConditions.length === 0 ? (
            <p className="text-[11px] text-muted-foreground py-1">—</p>
          ) : (
            <ul className="space-y-1">
              {state.globalConditions.map((g) => (
                <li
                  key={g.id}
                  className={cn(surfaceCardClass, "rounded-lg px-2 py-1.5")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-foreground leading-tight">{g.title}</span>
                    <span className="text-[10px] capitalize shrink-0 text-muted-foreground">{g.severity}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug line-clamp-2">{g.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Body-local conditions">
          <h4 className="mb-1.5 px-0.5 text-xs font-medium text-muted-foreground">
            Sectors
          </h4>
          {localized.length === 0 ? (
            <p className="text-[11px] text-muted-foreground py-1">—</p>
          ) : (
            <ul className="space-y-1">
              {localized.map((r) => {
                const active = selectedRegionId === r.id
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => onPickRegion?.(r.id)}
                      className={cn(
                        surfaceCardInteractiveClass,
                        "w-full text-left rounded-lg px-2 py-1.5",
                        active && surfaceCardSelectedClass
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-foreground">{r.label}</span>
                        <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                          {r.injuries.length}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                        {r.injuries.map((i) => i.title).join(" · ")}
                      </p>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
    </div>
  )

  if (plain) {
    return (
      <div className={className}>
        <p className="mb-2 text-xs font-medium text-muted-foreground">Signals</p>
        {inner}
      </div>
    )
  }

  return (
    <div
      className={cn(
        surfaceCardClass,
        "rounded-2xl overflow-hidden flex flex-col max-h-[min(72vh,520px)]",
        className
      )}
    >
      <div className="shrink-0 border-b border-white/10 px-3 py-2.5">
        <h3 className={cn(sectionTitleClass, "text-sm")}>
          Signals
        </h3>
      </div>
      {inner}
    </div>
  )
}
