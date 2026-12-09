"use client"

import { useId, useState, type ReactNode } from "react"
import { ChevronDown, type LucideIcon } from "lucide-react"
import { HubCollapse } from "@/components/hub/HubMotion"
import { IconChip } from "@/components/ui/icon-chip"
import {
  sectionDescriptionClass,
  sectionPadClass,
  sectionTitleClass,
  type UiTone,
} from "@/components/ui/styles"
import { cn, glassPanelClass } from "@/lib/utils"

/** Accordion open/close. Shorter than a hub scene morph: it is a small local reveal. */
export const DISCLOSURE_MOTION_MS = 340

type DisclosureProps = {
  title: ReactNode
  description?: ReactNode
  icon?: LucideIcon
  tone?: UiTone
  children: ReactNode
  defaultOpen?: boolean
  /** Controlled mode. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * `section` — a full glass section card with an icon-chip heading.
   * `inline` — a quiet text row for secondary detail inside a card.
   */
  variant?: "section" | "inline"
  className?: string
  contentClassName?: string
}

/**
 * Collapsible section. Replaces ad-hoc `<details>` blocks, which snap open with
 * no motion and each styled their own summary row. Content stays mounted while
 * closed (as it did under `<details>`), so forms keep their state and data; it
 * is `inert` while hidden so it cannot be tabbed into.
 */
export function Disclosure({
  title,
  description,
  icon,
  tone = "primary",
  children,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  variant = "section",
  className,
  contentClassName,
}: DisclosureProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const open = controlledOpen ?? uncontrolledOpen
  const contentId = useId()
  const toggle = () => {
    const next = !open
    if (controlledOpen === undefined) setUncontrolledOpen(next)
    onOpenChange?.(next)
  }

  const chevron = (
    <ChevronDown
      aria-hidden
      className={cn(
        "size-4 shrink-0 text-muted-foreground/70 transition-transform duration-[var(--motion-base)] ease-[var(--motion-ease)] motion-reduce:transition-none",
        open && "rotate-180",
      )}
    />
  )

  if (variant === "inline") {
    return (
      <div data-slot="disclosure" data-open={open ? "" : undefined} className={className}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={toggle}
          className="-mx-1.5 inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-lg px-1.5 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
        >
          <span className="min-w-0">{title}</span>
          {chevron}
        </button>
        <HubCollapse open={open} durationMs={DISCLOSURE_MOTION_MS}>
          <div id={contentId} inert={!open} className={cn("pt-1.5", contentClassName)}>
            {children}
          </div>
        </HubCollapse>
      </div>
    )
  }

  return (
    <section
      data-slot="disclosure"
      data-open={open ? "" : undefined}
      className={cn(glassPanelClass, className)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={toggle}
        className={cn(
          "ui-press flex w-full items-center gap-3 rounded-[inherit] text-left hover:bg-white/[0.02] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
          sectionPadClass,
        )}
      >
        {icon && <IconChip icon={icon} tone={tone} />}
        <span className="min-w-0 flex-1">
          <span className={cn("block", sectionTitleClass)}>{title}</span>
          {description && (
            <span className={cn("mt-0.5 block", sectionDescriptionClass)}>{description}</span>
          )}
        </span>
        {chevron}
      </button>
      <HubCollapse open={open} durationMs={DISCLOSURE_MOTION_MS}>
        <div
          id={contentId}
          inert={!open}
          className={cn("space-y-5 px-4 pb-4 sm:px-5 sm:pb-5 lg:px-6 lg:pb-6", contentClassName)}
        >
          <div className="hud-divider" />
          {children}
        </div>
      </HubCollapse>
    </section>
  )
}
