import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"

import { useApi } from "~/data/query"
import { useActiveDate } from "~/state/ActiveDate"

/** One tracker's slice of `/api/dashboard`. */
export interface CategorySummary {
  todayValue: number
  goal: number | null
  unit: string
  /** Rolling last 7 days ending on the viewed day, oldest first. */
  last7: number[]
  remaining?: number
  hourly?: number[]
  hourlyUnbucketed?: number
  trackingStartHour?: number
  /** Steps only: the 5am→5am tracking-day key the last7 window ends on. */
  refDay?: string
}

export interface WorkoutCycleSummary {
  mode: "rotation" | "calendar"
  startDate: string
  endDate: string
  nextStartDate: string
  dates: string[]
  labels: string[]
  length: number
  dayIndex: number
  dayNumber: number
  phase: "day" | "night" | "off" | "calendar"
  phaseLabel: string
  goal: number
  values: number[]
  count: number
}

export interface PlannedWorkoutSummary {
  id: string
  name: string
  exercises: string
}

export interface DashboardData {
  calories: CategorySummary & { mode?: string }
  steps: CategorySummary
  running: CategorySummary
  workouts: CategorySummary & { cycle?: WorkoutCycleSummary; planned?: PlannedWorkoutSummary[] }
  sleep: CategorySummary
  peptides: CategorySummary
  alcohol: CategorySummary
  bowel: CategorySummary
  recovery: CategorySummary
  vitals: CategorySummary
  readiness?: {
    todayValue: number | null
    weekAvg: number | null
    hrvMs: number | null
    restingHeartRate: number | null
    last7: number[]
  }
  weightTrend: {
    baselineTrend: "losing" | "maintaining" | "gaining"
    vsBaselineLb: number
    last7: (number | null)[]
    recordLow?: number | null
    recordLowDate?: string | null
    recordLowIsLatest?: boolean
  } | null
}

const emptyLast7 = () => Array.from({ length: 7 }, () => 0)

/** What the hub shows before the first response (same defaults as the web app). */
export const EMPTY_DASHBOARD: DashboardData = {
  calories: { todayValue: 0, goal: TRACKING_TARGET_DEFAULTS.calories, unit: "cal", last7: emptyLast7() },
  steps: {
    todayValue: 0,
    goal: TRACKING_TARGET_DEFAULTS.steps,
    unit: "steps",
    last7: emptyLast7(),
    remaining: TRACKING_TARGET_DEFAULTS.steps,
    hourly: Array.from({ length: 24 }, () => 0),
    hourlyUnbucketed: 0,
    trackingStartHour: 5,
  },
  running: { todayValue: 0, goal: null, unit: "mi", last7: emptyLast7() },
  workouts: { todayValue: 0, goal: null, unit: "sessions", last7: emptyLast7() },
  sleep: { todayValue: 0, goal: TRACKING_TARGET_DEFAULTS.sleep, unit: "hrs", last7: emptyLast7() },
  peptides: { todayValue: 0, goal: null, unit: "mg", last7: emptyLast7() },
  alcohol: { todayValue: 0, goal: null, unit: "units", last7: emptyLast7() },
  bowel: { todayValue: 0, goal: null, unit: "", last7: emptyLast7() },
  recovery: { todayValue: 0, goal: TRACKING_TARGET_DEFAULTS.recovery, unit: "/10", last7: emptyLast7() },
  vitals: { todayValue: 0, goal: null, unit: "ms", last7: emptyLast7() },
  readiness: { todayValue: null, weekAvg: null, hrvMs: null, restingHeartRate: null, last7: emptyLast7() },
  weightTrend: null,
}

/**
 * The viewed day's dashboard (`/api/dashboard?d=`), shared by every hub area.
 * Any number of areas can call this: the request is made once and cached.
 */
export function useDashboard() {
  const { activeDate } = useActiveDate()
  const query = useApi<DashboardData>(`/api/dashboard?d=${activeDate}`)
  return { data: query.data ?? EMPTY_DASHBOARD, loading: query.isLoading, ready: query.data != null, refetch: query.refetch }
}

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const

/** Single-letter weekday labels for a rolling window ending on `refDate` (matches `last7` order). */
export function lastNWeekdayLabels(refDate: Date, length: number): string[] {
  return Array.from({ length }, (_, i) => {
    const day = new Date(refDate)
    day.setDate(refDate.getDate() - (length - 1 - i))
    return WEEKDAY_LETTERS[day.getDay()]
  })
}
