"use client"

import { useMemo, type CSSProperties } from "react"
import { Plus, Utensils } from "lucide-react"
import { CaloriesFocusPanel } from "@/components/calories/CaloriesFocusPanel"
import { FoodLogPausedNote, useFoodLog } from "@/components/calories/CaloriesExpandShell"
import { groupEntriesBySlot } from "@/components/calories/FoodTimeline"
import { FeedSection, FeedSectionHeader } from "@/components/hub/HubFeed"
import { calorieDayStatusLine, type CalorieGoalMode } from "@/lib/calorie-goal-mode"
import type { WeekCalorieAverage } from "@/lib/calories/week-average"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL } from "@/lib/calories/meal-slots"
import { cn } from "@/lib/utils"

const FOOD_COLOR = "#ef4444"

/**
 * Food in the hub feed.
 *
 * Collapsed it is one row and three small blocks — Morning, Afternoon, Evening
 * with what each holds — and the full timeline grows out underneath as the
 * section scrolls into view, then folds back into the row. Tapping a block
 * opens it (add when empty, edit otherwise); the + logs to the current block.
 *
 * The timeline is already the whole day, so Food has no "See more": its
 * detail is its full size.
 */
export function HubFoodSection({
  show,
  consumed,
  target,
  mode,
  weekAverage,
  vacationBlocked,
  className,
}: {
  show: boolean
  consumed: number
  target: number
  mode: CalorieGoalMode
  /** This week's logged-day average (Mon → yesterday). Context only, never grades. */
  weekAverage?: WeekCalorieAverage | null
  vacationBlocked?: boolean
  className?: string
}) {
  const { dialog, ...log } = useFoodLog({ vacationBlocked })
  const groups = useMemo(() => groupEntriesBySlot(log.entries), [log.entries])
  const ready = log.status === "ready"
  const foods = log.entries.length
  const barScale = Math.max(target, ...groups.map((group) => group.totals.calories), 1)

  return (
    <>
      <FeedSection
        show={show}
        label="Food"
        className={className}
        detailClassName="hub-feed-detail-deck"
        detail={
          vacationBlocked ? (
            <FoodLogPausedNote />
          ) : (
            <CaloriesFocusPanel consumed={consumed} target={target} mode={mode} flow {...log} />
          )
        }
      >
        <div>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <FeedSectionHeader
                icon={Utensils}
                title="Food"
                value={consumed > 0 ? Math.round(consumed).toLocaleString() : "0"}
                unit="cal eaten"
                caption={
                  vacationBlocked ? (
                    "Vacation mode — food tracking paused"
                  ) : (
                    <>
                      {calorieDayStatusLine(consumed, target, mode)}
                      {ready && foods > 0 && (
                        <span className="max-[359px]:hidden">
                          {" "}
                          · {foods} {foods === 1 ? "food" : "foods"}
                        </span>
                      )}
                    </>
                  )
                }
                color={FOOD_COLOR}
              />
            </div>
            {!vacationBlocked && (
              <button
                type="button"
                onClick={() => log.onAdd(log.currentSlot)}
                aria-label={`Log food to ${MEAL_SLOT_LABEL[log.currentSlot].toLowerCase()}`}
                className="ui-press grid size-10 shrink-0 place-items-center rounded-full border border-red-300/25 bg-red-400/10 text-red-200 transition-colors hover:border-red-300/40 hover:bg-red-400/[0.16] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-300"
              >
                <Plus className="size-[18px]" aria-hidden />
              </button>
            )}
          </div>

          {!vacationBlocked && (
            <div className="mt-3 grid grid-cols-3 gap-2 max-[359px]:gap-1.5" role="group" aria-label="Food by time of day">
              {groups.map(({ slot, entries, totals }) => {
                const accent = MEAL_SLOT_ACCENT[slot]
                const isCurrent = slot === log.currentSlot
                const label = MEAL_SLOT_LABEL[slot]
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => log.onEditBlock(slot)}
                    aria-label={
                      entries.length > 0
                        ? `Edit ${label.toLowerCase()}: ${totals.calories.toLocaleString()} calories, ${entries.length} ${entries.length === 1 ? "food" : "foods"}`
                        : `Add food to ${label.toLowerCase()}`
                    }
                    className={cn(
                      "ui-press min-w-0 rounded-xl border px-2.5 py-2 text-left transition-colors hover:border-white/20 hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-[359px]:px-2",
                      isCurrent ? "border-white/[0.12] bg-white/[0.035]" : "border-white/[0.07] bg-black/15",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden
                        className="size-1.5 shrink-0 rounded-full max-[359px]:hidden"
                        style={{ background: entries.length > 0 || isCurrent ? accent : "#3a4350" }}
                      />
                      <span
                        className="truncate text-[9px] font-semibold uppercase tracking-[0.05em] max-[359px]:text-[8px] max-[359px]:tracking-normal"
                        style={{ color: accent }}
                      >
                        {label}
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-sm font-semibold tabular-nums text-foreground">
                      {entries.length > 0 ? totals.calories.toLocaleString() : ready ? "—" : "·"}
                      {entries.length > 0 && (
                        <span className="ml-0.5 text-[10px] font-medium text-muted-foreground">cal</span>
                      )}
                    </span>
                    <span className="block truncate text-[10px] text-muted-foreground/70 max-[359px]:text-[9px]">
                      {entries.length > 0
                        ? `${entries.length} ${entries.length === 1 ? "food" : "foods"}`
                        : isCurrent
                          ? "Now · add"
                          : "Empty"}
                    </span>
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
                      <span
                        className="block h-full rounded-full transition-[width] duration-500 ease-out"
                        style={
                          {
                            width: `${Math.min(100, (totals.calories / barScale) * 100)}%`,
                            background: accent,
                          } as CSSProperties
                        }
                      />
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {!vacationBlocked && weekAverage && (
            <p className="mt-2 text-[10px] tabular-nums text-muted-foreground/70">
              This week · avg {weekAverage.average.toLocaleString()} cal/day vs{" "}
              {Math.round(target).toLocaleString()} target
              <span className="max-[359px]:hidden">
                {" "}
                · {weekAverage.days} {weekAverage.days === 1 ? "day" : "days"} logged
              </span>
            </p>
          )}
        </div>
      </FeedSection>
      {dialog}
    </>
  )
}
