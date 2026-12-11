"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { surfaceCardInteractiveClass } from "@/components/ui/styles"
import { CoachAvatar } from "@/components/coach/CoachAvatar"

interface CoachLaunchTileProps {
  className?: string
}

/**
 * Compact entry point for the AI Coach. Designed to live in the home dashboard
 * between primary widgets — an interactive kit surface card, primary-tinted, laid out
 * inline so it doesn't occupy a full square in the SYSTEMS grid.
 */
export function CoachLaunchTile({ className }: CoachLaunchTileProps) {
  return (
    <Link
      href="/coach"
      className={cn(
        surfaceCardInteractiveClass,
        "group/coach relative flex items-center gap-3 overflow-hidden rounded-2xl border-primary/25 bg-gradient-to-r from-primary/10 via-transparent to-transparent px-4 py-3 hover:border-primary/45 hover:bg-primary/10",
        className
      )}
      aria-label="Open AI Coach"
    >
      <span className="flex size-10 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
        <CoachAvatar className="size-10" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-heading text-sm font-medium text-foreground">
            AI Coach
          </span>
          <span className="rounded-full bg-primary/10 px-1.5 py-px text-[11px] font-medium text-primary">
            New
          </span>
        </div>
        <p className="truncate text-xs text-muted-foreground">
          Ask anything · snap a meal photo for a calorie estimate
        </p>
      </div>
      <ArrowRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/coach:translate-x-0.5 group-hover/coach:text-primary"
        aria-hidden
      />
    </Link>
  )
}
