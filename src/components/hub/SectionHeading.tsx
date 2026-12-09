import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"
import { IconChip } from "@/components/ui/icon-chip"
import {
  sectionDescriptionClass,
  sectionTitleClass,
  type UiTone,
} from "@/components/ui/styles"
import { cn } from "@/lib/utils"

/**
 * Section header used on every hub surface (Profile, Program, Stats, Settings):
 * tinted icon chip + sentence-case title + muted description, set the way the
 * Community tab sets its headings.
 */
export function SectionHeading({
  icon,
  title,
  description,
  className,
  trailing,
  tone = "primary",
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  className?: string
  trailing?: ReactNode
  tone?: UiTone
}) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <IconChip icon={icon} tone={tone} />
      <div className="min-w-0 flex-1 self-center">
        <h2 className={sectionTitleClass}>{title}</h2>
        {description && <p className={cn("mt-0.5", sectionDescriptionClass)}>{description}</p>}
      </div>
      {trailing}
    </div>
  )
}
