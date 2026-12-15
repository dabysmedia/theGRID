/**
 * The Weight area's data: the viewed day's weigh-in (`/api/weigh-in`, what the
 * web's DailyWeighIn reads) and the trend, rate and projection (`/api/weight`,
 * the web's `useWeightFeed` and HubWeightExpand). Both the detail card and the
 * full view read the same `/api/weight` payload, so the two never disagree.
 */
import type { WeightAnalytics } from "@/lib/weight-projection"
import type { WeightTrendInsight, WeightTrendPoint } from "@/lib/weight-trend"
import { DEFAULT_WEIGHT_UNIT } from "@/lib/units"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { useApi } from "~/data/query"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"

/** The area's colour in the hub (header, detail card). */
export const WEIGHT_COLOR = "#2dd4bf"

type WeighInEntry = { id?: string; value: number; notes?: string | null }

type WeighInPayload = {
  todayEntry?: WeighInEntry | null
  latestEntry?: WeighInEntry | null
  previousEntry?: WeighInEntry | null
  recentValues?: number[]
  unit?: string
}

export type WeighIn = {
  /** The weigh-in logged on the viewed day. */
  dayWeight: number | null
  /**
   * Its id, so one logged by accident can be removed. Null while another day's
   * payload is still on screen, so a removal never reaches the wrong day.
   */
  dayEntryId: string | null
  /** Its note, when it has one. */
  dayNotes: string | null
  /** The most recent weigh-in on any day. */
  latestWeight: number | null
  /** The weigh-in before the viewed day's (only when the viewed day's is the latest). */
  previousWeight: number | null
  /** Up to seven weigh-ins on or before the viewed day, oldest first. */
  recentValues: number[]
  unit: string
}

const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null)

/** The viewed day's weigh-in. On a vacation day the weight is hidden, so nothing is requested. */
export function useWeighIn() {
  const { activeDate } = useActiveDate()
  const user = useUser()
  const hold = isVacationBlockingCalendarDay(user.vacationResumeDate, activeDate)
  const query = useApi<WeighInPayload>(hold ? null : `/api/weigh-in?d=${activeDate}`)
  const body = hold ? undefined : query.data
  const data: WeighIn | null = body
    ? {
        dayWeight: finite(body.todayEntry?.value),
        dayEntryId: !query.isPlaceholderData && typeof body.todayEntry?.id === "string" ? body.todayEntry.id : null,
        dayNotes: typeof body.todayEntry?.notes === "string" ? body.todayEntry.notes : null,
        latestWeight: finite(body.latestEntry?.value),
        previousWeight: finite(body.previousEntry?.value),
        recentValues: Array.isArray(body.recentValues) ? body.recentValues.filter((n) => finite(n) != null) : [],
        unit: typeof body.unit === "string" ? body.unit : DEFAULT_WEIGHT_UNIT,
      }
    : null
  return { data, vacation: hold, ready: hold || query.data != null || query.isError }
}

type WeightPayload = {
  goalId?: string
  unit?: string
  target?: number
  startValue?: number | null
  trend?: { points?: WeightTrendPoint[]; insight?: WeightTrendInsight | null }
  analytics?: WeightAnalytics | null
}

export type WeightFeed = {
  /** The bodyweight goal's id, for changing its target. */
  goalId: string | null
  unit: string
  /** Goal weight; null when none is set. */
  target: number | null
  /** Weight the goal was started from; null when unknown. */
  startValue: number | null
  /** Daily series: weigh-ins plus the smoothed trend. */
  points: WeightTrendPoint[]
  insight: WeightTrendInsight | null
  analytics: WeightAnalytics | null
}

/** The weight trend, rate and projection. Any number of components can call this: the request is made once. */
export function useWeightFeed() {
  const query = useApi<WeightPayload>("/api/weight")
  const body = query.data
  const data: WeightFeed | null = body
    ? {
        goalId: typeof body.goalId === "string" ? body.goalId : null,
        unit: typeof body.unit === "string" ? body.unit : DEFAULT_WEIGHT_UNIT,
        target: typeof body.target === "number" && body.target > 0 ? body.target : null,
        startValue: finite(body.startValue),
        points: Array.isArray(body.trend?.points) ? body.trend.points : [],
        insight: body.trend?.insight ?? null,
        analytics: body.analytics ?? null,
      }
    : null
  return { data, ready: query.data != null || query.isError, error: query.isError && query.data == null }
}
