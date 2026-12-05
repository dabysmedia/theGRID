import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Hub section header: primary icon tile + caps title + muted description (Settings, Profile). */
export function SectionHeading({
  icon: Icon,
  title,
  description,
  className,
  trailing,
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  className?: string
  trailing?: ReactNode
}) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.07]">
        <Icon className="h-4 w-4 text-primary/80" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-foreground">{title}</h2>
        {description && (
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/75">{description}</p>
        )}
      </div>
      {trailing}
    </div>
  )
}
