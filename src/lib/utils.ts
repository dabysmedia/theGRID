import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { format, startOfDay, subDays } from "date-fns"
import type { CSSProperties } from "react"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Default page section card — see `.glass-panel` in globals.css */
export const glassPanelClass = "glass-panel"

/** Optional category tint for hero strips — set `--panel-accent` CSS variable */
export function glassPanelAccentStyle(color: string): CSSProperties {
  return { ["--panel-accent" as string]: color }
}

/** Class to pair with `glassPanelClass` when a category color tint is needed */
export const glassPanelAccentClass = "glass-panel-accent"

/**
 * Primary CTA — a soft pill tinted with the ladder yellow-green accent, the same
 * recipe as the Community tab's selected pills. Deliberately flat: no backdrop
 * blur (it re-rasterised under every button during scroll and entrance motion)
 * and no `transition-all`.
 */
export const glassCtaButtonClass =
  "relative overflow-hidden rounded-xl border border-primary/25 bg-primary/10 text-primary transition-[transform,background-color,border-color,color,opacity] hover:border-primary/40 hover:bg-primary/[0.16] hover:text-primary"

export function todayDate(): Date {
  return startOfDay(new Date())
}

export function formatDate(date: Date): string {
  return format(date, "yyyy-MM-dd")
}

export function formatDisplayDate(date: Date): string {
  return format(date, "EEEE, MMMM d")
}

export function last7Days(): Date[] {
  const today = startOfDay(new Date())
  return Array.from({ length: 7 }, (_, i) => subDays(today, 6 - i))
}

/**
 * Mean of daily values where the day has logged data (value greater than zero).
 * Aligns with weekly overview / dashboard: missing days are excluded from the denominator.
 */
export function averageOnLoggedDays(dailyTotals: number[]): number {
  const logged = dailyTotals.filter((v) => v > 0)
  if (!logged.length) return 0
  return logged.reduce((s, v) => s + v, 0) / logged.length
}

/** Parse "YYYY-MM-DD" as midnight local time (avoids UTC gotcha with new Date()) */
export function parseLocalDate(dateStr: string): Date {
  return new Date(dateStr + "T00:00:00")
}
