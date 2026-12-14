"use client"

import {
  FoodTimeline,
  MacroRow,
  type MacroTargets,
  type SlotTotals,
} from "@/components/calories/FoodTimeline"
import { FeedDetailCard } from "@/components/hub/HubFeed"
import type { CalorieEntry } from "@/lib/calories/log-food"
import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import type { MealSlot } from "@/lib/calories/meal-slots"
import { cn } from "@/lib/utils"
import { calorieDayStatusLine, type CalorieGoalMode } from "@/lib/calorie-goal-mode"

/**
 * Everything below the calories ring.
 *
 * Intake vs. goal and daily progress are already on the ring itself, so this
 * panel says only what the ring cannot: the day's macros, then the timeline.
 * Adding food happens from a block's own + button, not a separate button here.
 */
export function CaloriesFocusPanel({
  consumed,
  target,
  mode,
  entries,
  dayTotals,
  macroTargets,
  status,
  currentSlot,
  suggestions,
  quickAddPendingId,
  onAdd,
  onEditBlock,
  onQuickAdd,
  onRetry,
  flow = false,
}: {
  /**
   * Hub feed: the timeline runs at its full height and scrolls with the page.
   * Off (the focused calories panel), only the food scrolls under a fixed header.
   */
  flow?: boolean
  consumed: number
  target: number
  /** Calorie goal mode: decides whether going over or under reads as a miss. */
  mode: CalorieGoalMode
  entries: CalorieEntry[]
  dayTotals: SlotTotals
  /** Protein / carb / fat targets from plan setup; the day's macros read against them. */
  macroTargets?: MacroTargets | null
  status: "loading" | "ready" | "error"
  currentSlot: MealSlot
  suggestions: Partial<Record<MealSlot, FrequentFoodSuggestion[]>>
  quickAddPendingId: string | null
  onAdd: (slot: MealSlot) => void
  onEditBlock: (slot: MealSlot) => void
  onQuickAdd: (slot: MealSlot, food: FrequentFoodSuggestion) => void
  onRetry: () => void
}) {

  const timeline = (
      <section aria-label="Food timeline">
        <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="type-hud-micro">Today&apos;s timeline</h3>
          {status === "ready" && entries.length > 0 ? (
            <MacroRow totals={dayTotals} targets={macroTargets} />
          ) : (
            <p className="type-hud-caption normal-case tracking-normal">
              Morning · Afternoon · Evening
            </p>
          )}
        </header>

        {status === "ready" && entries.length > 0 ? (
          <p className="pt-1.5 text-[11px] tabular-nums text-muted-foreground/75">
            {calorieDayStatusLine(consumed, target, mode)}
          </p>
        ) : null}

        {/* Only the food scrolls — the heading and the day's totals above it
            stay put, so the numbers never leave the screen. */}
        <div
          className={cn(
            "mt-3 min-h-0",
            !flow &&
              "max-h-[min(58vh,34rem)] overflow-y-auto overscroll-contain pr-0.5 [-webkit-overflow-scrolling:touch] [scrollbar-width:thin]",
          )}
        >
          <FoodTimeline
            entries={entries}
            target={target}
            status={status}
            currentSlot={currentSlot}
            suggestions={suggestions}
            quickAddPendingId={quickAddPendingId}
            onAdd={onAdd}
            onEditBlock={onEditBlock}
            onQuickAdd={onQuickAdd}
            onRetry={onRetry}
          />
        </div>
      </section>
  )

  // In the hub feed the timeline sits straight in the area (the time blocks
  // carry the colour); in the focused panel it keeps a plain dark shell.
  if (flow) return <div className="pointer-events-auto px-0.5">{timeline}</div>
  return <FeedDetailCard className="pointer-events-auto mt-3 !bg-black/25">{timeline}</FeedDetailCard>
}
