"use client"

import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { cn, glassPanelAccentClass, glassPanelAccentStyle, glassPanelClass } from "@/lib/utils"
import { statTileClass } from "@/components/ui/styles"

export interface HeroMetricItem {
  label: string
  value: string
  sub?: string
}

export interface PageHeroStripProps {
  color: string
  icon?: LucideIcon
  /** Custom icon node (e.g. bowel toilet graphic). Takes precedence over `icon`. */
  iconSlot?: ReactNode
  eyebrow: string
  value: string
  unit?: string
  hint?: string
  valueAdornment?: ReactNode
  footnotes?: ReactNode[]
  metrics: HeroMetricItem[]
  className?: string
}

function metricsGridClass(count: number): string {
  if (count >= 5) return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
  if (count === 4) return "grid-cols-2 lg:grid-cols-4"
  if (count === 2) return "grid-cols-2 lg:min-w-[12rem]"
  return "grid-cols-3 lg:min-w-[18rem]"
}

export function HeroMetric({ label, value, sub }: HeroMetricItem) {
  return (
    <div className={statTileClass}>
      <p className="type-hud-micro mb-1 truncate">{label}</p>
      <p className="type-hud-stat text-lg lg:text-xl">{value}</p>
      {sub && <p className="type-hud-caption mt-0.5">{sub}</p>}
    </div>
  )
}

export function PageHeroStrip({
  color,
  icon: Icon,
  iconSlot,
  eyebrow,
  value,
  unit,
  hint,
  valueAdornment,
  footnotes,
  metrics,
  className,
}: PageHeroStripProps) {
  return (
    <div
      className={cn(glassPanelClass, glassPanelAccentClass, "animate-fade-up p-4 lg:p-5", className)}
      style={glassPanelAccentStyle(color)}
    >
      <div
        className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full opacity-[0.07]"
        style={{ backgroundColor: color }}
      />
      <div className="relative grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="flex min-w-0 items-center gap-4">
          <div
            className={cn(
              "flex shrink-0 items-center justify-center rounded-2xl border",
              iconSlot ? "h-16 w-16 overflow-visible" : "h-14 w-14"
            )}
            style={{
              borderColor: `${color}33`,
              backgroundColor: `${color}14`,
            }}
          >
            {iconSlot ?? (Icon ? <Icon className="h-6 w-6" style={{ color }} /> : null)}
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-muted-foreground">{eyebrow}</p>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="type-hud-value-xl tabular-nums">{value}</span>
              {unit && <span className="type-hud-unit">{unit}</span>}
              {valueAdornment}
              {hint && (
                <span className="type-hud-caption normal-case">{hint}</span>
              )}
            </div>
            {footnotes?.map((note, i) => (
              <div key={i} className="type-hud-caption mt-1.5 normal-case line-clamp-2">
                {note}
              </div>
            ))}
          </div>
        </div>
        {metrics.length > 0 && (
          <div className={cn("grid gap-2 min-w-0", metricsGridClass(metrics.length))}>
            {metrics.map((m) => (
              <HeroMetric key={m.label} {...m} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
