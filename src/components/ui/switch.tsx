"use client"

import type { ButtonHTMLAttributes } from "react"
import { cn } from "@/lib/utils"

/**
 * The visual track + thumb only. Use it inside a larger pressable row that
 * already carries `role="switch"`; otherwise reach for `Switch`.
 * The thumb moves with `transform`, never `left`, so it stays on the compositor.
 */
export function SwitchTrack({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      data-slot="switch-track"
      data-checked={checked ? "" : undefined}
      className={cn(
        "relative block h-7 w-12 shrink-0 rounded-full border transition-colors duration-200 motion-reduce:transition-none",
        checked ? "border-primary/45 bg-primary/25" : "border-white/15 bg-white/[0.06]",
        className,
      )}
    >
      <span
        className={cn(
          "absolute left-[3px] top-[3px] size-5 rounded-full shadow-sm transition-[transform,background-color] duration-[var(--motion-base)] ease-[var(--motion-ease)] motion-reduce:transition-none",
          checked ? "translate-x-5 bg-primary" : "translate-x-0 bg-foreground/85",
        )}
      />
    </span>
  )
}

type SwitchProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onChange" | "role" | "type" | "children"
> & {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

/** On/off toggle. Pass `aria-label` or `aria-labelledby`. */
export function Switch({ checked, onCheckedChange, className, ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        // 44px tap target around the 28px track.
        "-m-2 inline-flex shrink-0 rounded-full p-2 outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-primary/40 disabled:opacity-55",
        className,
      )}
    >
      <SwitchTrack checked={checked} />
    </button>
  )
}
