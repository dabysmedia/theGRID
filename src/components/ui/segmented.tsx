"use client"

import type { CSSProperties, ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  toneActiveClass,
  toneFillClass,
  toneFocusClass,
  toneTextClass,
  type UiTone,
} from "@/components/ui/styles"

export type SegmentedOption<T extends string> = {
  value: T
  label: ReactNode
  icon?: LucideIcon
  /** Overrides the control's tone for this option (Community: teal / amber). */
  tone?: UiTone
}

type SegmentedProps<T extends string> = {
  value: T
  onChange: (value: T) => void
  options: readonly SegmentedOption<T>[]
  /** Accessible name of the group. */
  label: string
  tone?: UiTone
  /**
   * `boxed` — options sit in a hairline tray (Leaderboard range, profile tabs).
   * `plain` — bare pills in a row (Community Calendar / Leaderboard).
   */
  variant?: "boxed" | "plain"
  size?: "sm" | "md" | "lg"
  /**
   * Equal-width options filling the row. Enables the sliding thumb, which is a
   * single element moved with `transform` — no layout work per frame.
   */
  stretch?: boolean
  /** Hide option icons below 360px so labels never truncate on small phones. */
  hideIconsWhenNarrow?: boolean
  className?: string
  disabled?: boolean
}

const sizeClass = {
  sm: "min-h-7 px-2.5 text-[11px]",
  md: "min-h-8 px-2 text-[11px]",
  lg: "min-h-10 px-2 text-xs sm:text-[13px]",
} as const

/**
 * The app's one tab bar / view switcher, styled after the Community tab:
 * soft tinted pill for the selected option, muted text for the rest.
 * Rendered as a group of toggle buttons (`aria-pressed`), matching how the
 * Community view switch has always been announced.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  tone = "primary",
  variant = "boxed",
  size = "md",
  stretch = false,
  hideIconsWhenNarrow = false,
  className,
  disabled,
}: SegmentedProps<T>) {
  const activeIndex = options.findIndex((option) => option.value === value)
  const activeTone = options[activeIndex]?.tone ?? tone
  const showThumb = stretch && activeIndex >= 0
  const pad = variant === "boxed" ? 2 : 0

  return (
    <div
      role="group"
      aria-label={label}
      data-slot="segmented"
      className={cn(
        "relative isolate",
        stretch ? "grid w-full" : "inline-flex shrink-0 items-center",
        variant === "boxed"
          ? "gap-[2px] rounded-lg border border-white/15 bg-white/[0.03] p-[2px]"
          : "gap-[2px]",
        className,
      )}
      style={
        stretch
          ? ({
              gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
              "--segmented-count": options.length,
            } as CSSProperties)
          : undefined
      }
    >
      {showThumb && (
        <span
          aria-hidden
          data-slot="segmented-thumb"
          className={cn(
            "pointer-events-none absolute -z-10 rounded-md transition-[transform,background-color] duration-[var(--motion-base)] ease-[var(--motion-ease)] motion-reduce:transition-none",
            toneFillClass[activeTone],
          )}
          style={{
            // Column gap is 2px; the boxed tray adds 2px of padding per side.
            left: pad,
            top: pad,
            bottom: pad,
            width: `calc((100% - ${pad * 2}px - ${(options.length - 1) * 2}px) / ${options.length})`,
            transform: `translateX(calc(${activeIndex} * (100% + 2px)))`,
          }}
        />
      )}
      {options.map((option) => {
        const selected = option.value === value
        const optionTone = option.tone ?? tone
        const Icon = option.icon
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex min-w-0 items-center justify-center gap-1 rounded-md font-medium whitespace-nowrap transition-[color,background-color,transform] duration-200 focus-visible:outline-2 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100",
              variant === "plain" && "rounded-lg",
              sizeClass[size],
              toneFocusClass[optionTone],
              selected
                ? showThumb
                  ? toneTextClass[optionTone]
                  : toneActiveClass[optionTone]
                : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
            )}
          >
            {Icon && (
              <Icon
                className={cn(
                  "size-3.5 shrink-0",
                  hideIconsWhenNarrow && "hidden min-[360px]:block",
                )}
                aria-hidden
              />
            )}
            <span className="min-w-0 truncate">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
