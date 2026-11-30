"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { subDays } from "date-fns"
import { WeeklyHero } from "./WeeklyHero"
import type { HubExpandedPanel } from "./hub/HubExpandPanels"
import { useActiveDate } from "@/context/DateContext"
import { useQuickLog } from "@/context/QuickLogContext"
import { useUser } from "@/context/UserContext"
import { formatDate, parseLocalDate } from "@/lib/utils"
import { apiFetch } from "@/lib/api-fetch"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { isVacationBlockingCalendarDay, vacationCalorieDayMask } from "@/lib/vacation-mode"
import {
  HUB_PREFS_CHANGED_EVENT,
  HUB_RESET_OVERVIEW_EVENT,
  computeNextInjection,
  readInjectionIntervalDays,
} from "@/lib/hub-tile-prefs"
import {
  HUB_EXPAND_QUERY,
  isHubSection,
  parseHubExpandPanel,
  shouldOpenLogFood,
} from "@/lib/hub-expand-deep-link"
import { CALORIES_LOG_FOOD_QUERY } from "@/lib/calories-log-deep-link"
import { countDosedWeeks } from "@/lib/peptides"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { setHubPanelOpen } from "@/lib/edge-back"

/**
 * Consumes `?expand=<panel>` (+ optional `logFood=1`) once, then strips the query.
 * Suspense-wrapped because it reads search params.
 */
function HubExpandFromQuery({
  onExpand,
}: {
  onExpand: (panel: HubExpandedPanel) => void
}) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { openQuickLog } = useQuickLog()
  const handledRef = useRef<string | null>(null)

  useEffect(() => {
    const expandRaw = searchParams.get(HUB_EXPAND_QUERY)
    const logFood = shouldOpenLogFood(searchParams)
    if (!expandRaw && !logFood) {
      handledRef.current = null
      return
    }

    const key = `${expandRaw ?? ""}|${logFood ? "1" : "0"}`
    if (handledRef.current === key) return
    handledRef.current = key

    const panel = parseHubExpandPanel(expandRaw)
    if (panel) onExpand(panel)
    if (logFood) openQuickLog("calories")

    if (expandRaw || logFood) {
      const next = new URLSearchParams(searchParams.toString())
      next.delete(HUB_EXPAND_QUERY)
      next.delete(CALORIES_LOG_FOOD_QUERY)
      const qs = next.toString()
      router.replace(qs ? `/?${qs}` : "/", { scroll: false })
    }
  }, [searchParams, router, onExpand, openQuickLog])

  return null
}

interface CategorySummary {
  todayValue: number
  goal: number | null
  unit: string
  last7: number[]
  remaining?: number
  hourly?: number[]
  hourlyUnbucketed?: number
  trackingStartHour?: number
}

interface WorkoutCycleSummary {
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

interface PlannedWorkoutSummary {
  id: string
  name: string
  exercises: string
}

interface DashboardData {
  calories: CategorySummary
  steps: CategorySummary
  running: CategorySummary
  workouts: CategorySummary & {
    cycle?: WorkoutCycleSummary
    planned?: PlannedWorkoutSummary[]
  }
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

const defaultData: DashboardData = {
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
  readiness: {
    todayValue: null,
    weekAvg: null,
    hrvMs: null,
    restingHeartRate: null,
    last7: emptyLast7(),
  },
  weightTrend: null,
}

interface PeptideHubEntry {
  id?: string
  injectedAt: string
  doseMg: number
  injectionSite?: string
  compound?: string
}

export function HubDashboard() {
  const { activeDate } = useActiveDate()
  const { user } = useUser()
  const protocolEnabled = user?.protocolEnabled ?? false
  const [data, setData] = useState<DashboardData>(defaultData)
  const [peptideEntries, setPeptideEntries] = useState<PeptideHubEntry[]>([])
  const [peptideHungerLogs, setPeptideHungerLogs] = useState<
    Array<{ date: string; hungerLevel: number }>
  >([])
  const [loading, setLoading] = useState(true)
  const [injectionIntervalDays, setInjectionIntervalDays] = useState(7)
  const [hubExpanded, setHubExpanded] = useState<HubExpandedPanel | null>(null)
  const [progressOpen, setProgressOpen] = useState(false)

  useEffect(() => {
    if (!user?.id) return
    setInjectionIntervalDays(readInjectionIntervalDays(user.id))
  }, [user?.id])

  useEffect(() => {
    function onPrefsChanged() {
      if (!user?.id) return
      setInjectionIntervalDays(readInjectionIntervalDays(user.id))
    }
    window.addEventListener(HUB_PREFS_CHANGED_EVENT, onPrefsChanged)
    return () => window.removeEventListener(HUB_PREFS_CHANGED_EVENT, onPrefsChanged)
  }, [user?.id])

  const vacationBlocksCalLog = useMemo(
    () => isVacationBlockingCalendarDay(user?.vacationResumeDate, activeDate),
    [user?.vacationResumeDate, activeDate]
  )

  const calorieDayMask = useMemo(
    () => vacationCalorieDayMask(user?.vacationResumeDate, activeDate),
    [user?.vacationResumeDate, activeDate]
  )

  const dashboardForHero = useMemo(() => {
    if (!calorieDayMask.some(Boolean)) return data
    return {
      ...data,
      calories: {
        ...data.calories,
        last7: data.calories.last7.map((v, i) => (calorieDayMask[i] ? 0 : v)),
      },
    }
  }, [data, calorieDayMask])

  useEffect(() => {
    setHubExpanded(current => isHubSection(current) ? current : null)
  }, [activeDate, protocolEnabled])

  useEffect(() => {
    function onResetOverview() {
      setHubExpanded(null)
      setProgressOpen(false)
    }
    window.addEventListener(HUB_RESET_OVERVIEW_EVENT, onResetOverview)
    return () => window.removeEventListener(HUB_RESET_OVERVIEW_EVENT, onResetOverview)
  }, [])

  useEffect(() => {
    setHubPanelOpen(hubExpanded != null || progressOpen)
    return () => setHubPanelOpen(false)
  }, [hubExpanded, progressOpen])

  useEffect(() => {
    if (!user?.id) return
    let cancelled = false

    async function fetchDashboard(opts?: { silent?: boolean }) {
      if (!opts?.silent) setLoading(true)
      try {
        const from = formatDate(subDays(parseLocalDate(activeDate), 21))
        const [dashRes, peptideRes, hungerRes] = await Promise.all([
          apiFetch(`/api/dashboard?d=${activeDate}&_ts=${Date.now()}`, { cache: "no-store" }),
          protocolEnabled ? apiFetch("/api/peptides") : Promise.resolve(null),
          protocolEnabled
            ? apiFetch(`/api/peptides/daily?from=${from}&to=${activeDate}`)
            : Promise.resolve(null),
        ])
        if (dashRes.ok && !cancelled) {
          setData(await dashRes.json())
        }
        if (peptideRes?.ok && !cancelled) {
          const rows = await peptideRes.json()
          setPeptideEntries(Array.isArray(rows) ? rows : [])
        }
        if (hungerRes?.ok && !cancelled) {
          const rows = await hungerRes.json()
          setPeptideHungerLogs(
            Array.isArray(rows)
              ? rows
                  .map((r: { date?: string; hungerLevel?: number }) => ({
                    date:
                      typeof r.date === "string"
                        ? utcCalendarDayKeyFromIso(r.date)
                        : "",
                    hungerLevel:
                      typeof r.hungerLevel === "number" ? r.hungerLevel : 0,
                  }))
                  .filter((r) => r.date && r.hungerLevel >= 1)
              : [],
          )
        }
        if (!protocolEnabled && !cancelled) {
          setPeptideEntries([])
          setPeptideHungerLogs([])
        }
      } catch {
        // DB not yet connected
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void fetchDashboard()

    function onLogSaved(event: Event) {
      const silent =
        event instanceof CustomEvent &&
        Boolean((event.detail as { silent?: unknown } | undefined)?.silent)
      void fetchDashboard({ silent })
    }
    window.addEventListener("grid:log-saved", onLogSaved)
    window.addEventListener("grid:goals-updated", onLogSaved)
    return () => {
      cancelled = true
      window.removeEventListener("grid:log-saved", onLogSaved)
      window.removeEventListener("grid:goals-updated", onLogSaved)
    }
  }, [activeDate, protocolEnabled, user?.id])

  const lastPeptide = peptideEntries[0] ?? null
  const nextInjection = useMemo(
    () =>
      computeNextInjection(
        lastPeptide?.injectedAt,
        injectionIntervalDays,
        activeDate
      ),
    [lastPeptide?.injectedAt, injectionIntervalDays, activeDate]
  )
  const dosedWeekCount = useMemo(
    () => countDosedWeeks(peptideEntries),
    [peptideEntries],
  )

  return (
    <div
      // Keep header↔hub gap identical in overview and expand (lg:gap-8 only —
      // never introduce a mobile gap on expand that shoves the hub down).
      // Lock the shell to the viewport; WeeklyHero scrolls inside the card so
      // rounded edges stay visible on tall expand panels (calories, etc.).
      className="flex min-h-0 flex-1 flex-col overflow-hidden [scrollbar-gutter:stable]"
    >
      <Suspense fallback={null}>
        <HubExpandFromQuery
          onExpand={(panel) => {
            if (panel !== "peptides" || protocolEnabled) {
              setProgressOpen(false)
              setHubExpanded(panel)
            }
          }}
        />
      </Suspense>
      <div className="flex min-h-0 flex-1 flex-col">
        <WeeklyHero
          data={dashboardForHero}
          loading={loading}
          vacationBlocksCalories={vacationBlocksCalLog}
          expanded={hubExpanded}
          onExpandedChange={(panel) => {
            setHubExpanded(panel)
            if (panel != null) setProgressOpen(false)
          }}
          progressOpen={progressOpen}
          onProgressOpenChange={setProgressOpen}
          fillViewport
          protocolEnabled={protocolEnabled}
          peptideSummary={{
            lastDoseMg: lastPeptide?.doseMg ?? null,
            lastInjectedAt: lastPeptide?.injectedAt ?? null,
            nextInjection,
            todayMg: data.peptides.todayValue,
            intervalDays: injectionIntervalDays,
            recentEntries: peptideEntries,
            lastSiteUsed: lastPeptide?.injectionSite ?? null,
            dosedWeekCount,
            hungerLogs: peptideHungerLogs,
          }}
          workoutSummary={{
            periodCount: data.workouts.cycle?.count ?? data.workouts.last7.reduce((sum, value) => sum + value, 0),
            periodGoal: data.workouts.cycle?.goal ?? 3,
            periodMode: data.workouts.cycle?.mode ?? "calendar",
            periodValues: data.workouts.cycle?.values ?? data.workouts.last7,
            periodLabels: data.workouts.cycle?.labels ?? ["M", "T", "W", "T", "F", "S", "S"],
            periodDayIndex: data.workouts.cycle?.dayIndex ?? 6,
            periodDayNumber: data.workouts.cycle?.dayNumber ?? 7,
            periodPhaseLabel: data.workouts.cycle?.phaseLabel ?? "Calendar week",
            periodStartDate: data.workouts.cycle?.startDate ?? activeDate,
            periodEndDate: data.workouts.cycle?.endDate ?? activeDate,
            nextPeriodStartDate: data.workouts.cycle?.nextStartDate ?? activeDate,
            todayCount: data.workouts.todayValue,
            plannedToday: data.workouts.planned ?? [],
            recoveryScore:
              data.recovery.todayValue > 0 ? data.recovery.todayValue : null,
          }}
        />
      </div>
    </div>
  )
}
