"use client"

import type { ButtonHTMLAttributes, ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { IconChip } from "@/components/ui/icon-chip"
import {
  surfaceCardInteractiveClass,
  surfaceCardSelectedClass,
} from "@/components/ui/styles"
import { cn } from "@/lib/utils"

type OptionCardProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "role" | "type" | "title" | "aria-checked"
> & {
  selected: boolean
  icon: LucideIcon
  title: ReactNode
  description?: ReactNode
  /** Extra detail under the description (bullet points, etc.). */
  children?: ReactNode
}

/**
 * One choice in a radio group, drawn as a tappable card: icon chip, radio dot,
 * title and description. Wrap a set of them in an element with
 * `role="radiogroup"`.
 */
export function OptionCard({
  selected,
  icon,
  title,
  description,
  children,
  className,
  ...props
}: OptionCardProps) {
  return (
    <button
      {...props}
      type="button"
      role="radio"
      aria-checked={selected}
      data-slot="option-card"
      className={cn(
        surfaceCardInteractiveClass,
        "min-w-0 touch-manipulation p-3.5 text-left disabled:opacity-60",
        selected && surfaceCardSelectedClass,
        className,
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <IconChip icon={icon} size="sm" tone={selected ? "primary" : "neutral"} />
        <span
          aria-hidden
          className={cn(
            "mt-1 size-4 shrink-0 rounded-full border p-[3px] transition-colors duration-200",
            selected ? "border-primary" : "border-muted-foreground/35",
          )}
        >
          <span
            className={cn(
              "block size-full rounded-full bg-primary transition-transform duration-[var(--motion-base)] ease-[var(--motion-ease)] motion-reduce:transition-none",
              selected ? "scale-100" : "scale-0",
            )}
          />
        </span>
      </span>
      <span className="mt-2.5 block break-words text-sm font-semibold text-foreground">{title}</span>
      {description && (
        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      )}
      {children}
    </button>
  )
}
