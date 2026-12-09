import type { CSSProperties } from "react"
import { cn } from "@/lib/utils"

/** Clamp a percentage to 0–100 (NaN → 0). Exported for tests. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

/**
 * Thin solid-colour progress bar. The fill is always full width and is slid
 * into place with `transform`, so a changing value never triggers layout —
 * unlike animating `width`, which was the previous recipe on these bars.
 */
export function ProgressBar({
  value,
  color,
  glow,
  className,
  fillClassName,
  durationMs = 600,
  label,
}: {
  /** Percentage, 0–100. Out-of-range values are clamped. */
  value: number
  /** Fill colour. Omit to style the fill with `fillClassName`. */
  color?: string
  /** Optional `box-shadow` for the fill. */
  glow?: string
  className?: string
  fillClassName?: string
  durationMs?: number
  /** When set, the bar is exposed as a `progressbar` with this name. */
  label?: string
}) {
  const pct = clampPercent(value)
  const style: CSSProperties = {
    transform: `translateX(${pct - 100}%)`,
    transitionDuration: `${durationMs}ms`,
    backgroundColor: color,
    boxShadow: glow,
  }
  return (
    <div
      data-slot="progress-bar"
      role={label ? "progressbar" : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(pct) : undefined}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/10", className)}
    >
      <div
        className={cn(
          "h-full w-full rounded-full transition-transform ease-[var(--motion-ease)] motion-reduce:transition-none",
          fillClassName,
        )}
        style={style}
      />
    </div>
  )
}
