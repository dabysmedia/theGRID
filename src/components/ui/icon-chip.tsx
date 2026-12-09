import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { UiTone } from "@/components/ui/styles"

const toneClass: Record<UiTone, string> = {
  primary: "border-primary/20 bg-primary/10 text-primary",
  teal: "border-teal-300/20 bg-teal-300/10 text-teal-200",
  amber: "border-amber-300/20 bg-amber-300/10 text-amber-200",
  violet: "border-violet-300/20 bg-violet-300/10 text-violet-200",
  neutral: "border-white/10 bg-white/[0.05] text-muted-foreground",
}

const sizeClass = {
  sm: "size-8 [&>svg]:size-3.5",
  md: "size-10 [&>svg]:size-4",
  lg: "size-12 [&>svg]:size-5",
} as const

/** Icon in a tinted circle — the marker that leads every section heading. */
export function IconChip({
  icon: Icon,
  tone = "primary",
  size = "md",
  className,
}: {
  icon: LucideIcon
  tone?: UiTone
  size?: keyof typeof sizeClass
  className?: string
}) {
  return (
    <span
      data-slot="icon-chip"
      className={cn(
        "grid shrink-0 place-items-center rounded-full border transition-colors duration-200",
        toneClass[tone],
        sizeClass[size],
        className,
      )}
    >
      <Icon aria-hidden />
    </span>
  )
}
