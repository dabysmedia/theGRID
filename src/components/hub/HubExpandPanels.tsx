"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { format } from "date-fns"
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  Dumbbell,
  Moon,
  Pencil,
  Play,
  Plus,
  Syringe,
  TrendingDown,
} from "lucide-react"
import { HubCollapse } from "@/components/hub/HubMotion"
import { PeptideVialGraphic } from "@/components/PeptideVialGraphic"
import { PeptideHalfLifeMeter } from "@/components/PeptideHalfLifeMeter"
import { PeptideHungerMeter } from "@/components/PeptideHungerMeter"
import { WeekWorkoutGoalRing } from "@/components/WeekWorkoutGoalRing"
import {
  StageMinuteBars,
  StageTimeline,
  parseStages,
} from "@/components/sleep/SleepStageViews"
import { WeightTrendPanel } from "@/components/stats/WeightTrendPanel"
import { WeightTrajectoryPanel } from "@/components/weight/WeightTrajectoryPanel"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { GlassChip } from "@/components/GlassChip"
import { LogPeptideDailyDialog } from "@/components/quick-log/LogPeptideDailyDialog"
import { LogPeptideInjectionDialog } from "@/components/quick-log/LogPeptideInjectionDialog"
import { LogWeightDialog } from "@/components/quick-log/LogWeightDialog"
import { ProgressionSummaryHero } from "@/components/workouts/ProgressionSummaryHero"
import { WorkoutMuscleMap } from "@/components/workouts/WorkoutMuscleMap"
import { useActiveDate } from "@/context/DateContext"
import { useQuickLog } from "@/context/QuickLogContext"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import { getTrackingPeriod } from "@/lib/work-cycle"
import {
  writeInjectionIntervalDays,
  type NextInjectionInfo,
} from "@/lib/hub-tile-prefs"
import {
  INJECTION_INTERVAL_PRESETS,
  PEPTIDE_COLOR,
  dosedWeekNumberMap,
  groupInjectionsByDosedWeek,
  injectionSiteLabel,
} from "@/lib/peptides"
import {
  READINESS_BAND_LABEL,
  readinessBand,
} from "@/lib/readiness-score"
import { displaySleepScore, qualityToScore } from "@/lib/sleep-score"
import { dailySleepDurationHours, resolveSleepNightEntry } from "@/lib/sleepDuration"
import {
  aggregateMuscleStats,
  formatVolumeLb,
  muscleStatsToSegmentScores,
  type WorkoutSessionLike,
} from "@/lib/workouts/muscle-volume"
import {
  normalizeTrainingStyle,
  TRAINING_STYLE_DEFINITIONS,
} from "@/lib/workouts/training-style"
import {
  findTemplateForPlannedWorkout,
  plannedWorkoutMatchesTemplate,
} from "@/lib/workouts/planned-workout-match"
import { HeartRateDayChart } from "@/components/vitals/HeartRateDayChart"
import { HrvTrendScrubChart } from "@/components/vitals/HrvTrendScrubChart"
import { zoneStyle, type HeartRateZoneThreshold } from "@/lib/heart-rate-zones"
import { cn, parseLocalDate } from "@/lib/utils"
import { CATEGORY_THEME } from "@/lib/category-theme"
import type { WeightTrendInsight, WeightTrendPoint } from "@/lib/weight-trend"
import type { WeightAnalytics } from "@/lib/weight-projection"

export type HubExpandedPanel =
  | "community"
  | "calories"
  | "steps"
  | "sleep"
  | "weight"
  | "vitals"
  | "peptides"
  | "workouts"

/**
 * Hub header back control — same h-7 slot / type-hud-title language as
 * Daily/Weekly Overview so expand chrome feels permanent, not bolted on.
 */
export function HubBackToOverview({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      aria-label="Back to overview"
      className="group flex h-7 w-full touch-manipulation items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/25"
    >
      <ChevronLeft
        className="h-3.5 w-3.5 shrink-0 text-muted-foreground/55 transition-colors duration-200 group-hover:text-foreground/80"
        aria-hidden
      />
      <span className="status-dot shrink-0 opacity-70 transition-opacity duration-200 group-hover:opacity-100" />
      <span className="type-hud-title min-w-0 truncate text-foreground/85 transition-colors duration-200 group-hover:text-foreground">
        Overview
      </span>
    </button>
  )
}

/* ─── Calories ───────────────────────────────────────────── */

export { CaloriesExpandShell as HubCaloriesExpand } from "@/components/calories/CaloriesExpandShell"

/* ─── Sleep ──────────────────────────────────────────────── */

type SleepEntryRow = {
  id: string
  date: string
  bedtime: string
  wakeTime: string
  quality: number
  score: number | null
  remMinutes: number | null
  lightMinutes: number | null
  deepMinutes: number | null
  awakeMinutes: number | null
  stagesJson: string | null
}

export function HubSleepExpand({
  hours,
  goal,
  last7,
  dayLabels,
}: {
  hours: number
  goal: number
  last7: number[]
  dayLabels: string[]
}) {
  const { activeDate } = useActiveDate()
  const { openQuickLog } = useQuickLog()
  const [entry, setEntry] = useState<SleepEntryRow | null>(null)
  const [status, setStatus] = useState<"loading" | "ready">("loading")

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await apiFetch(`/api/sleep?date=${activeDate}`)
        if (!res.ok || cancelled) return
        const rows = (await res.json()) as SleepEntryRow[]
        if (cancelled) return
        const list = Array.isArray(rows) ? rows : []
        setEntry(resolveSleepNightEntry(list))
      } catch {
        if (!cancelled) setEntry(null)
      } finally {
        if (!cancelled) setStatus("ready")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeDate])

  const stages = entry ? parseStages(entry.stagesJson) : []
  const hasStageMinutes =
    entry != null &&
    ((entry.remMinutes ?? 0) +
      (entry.lightMinutes ?? 0) +
      (entry.deepMinutes ?? 0) +
      (entry.awakeMinutes ?? 0) >
      0)
  const score =
    entry != null
      ? entry.score ?? (entry.quality != null ? qualityToScore(entry.quality) : null)
      : null
  const durationLabel =
    entry != null
      ? `${dailySleepDurationHours([entry])}h`
      : hours > 0
        ? `${hours}h`
        : null

  return (
    <div className="space-y-4 px-0.5">
      <div className="min-w-0">
          <p className="type-hud-subsection">Sleep stages</p>
          <p className="mt-1 type-hud-caption normal-case tracking-normal text-muted-foreground/70">
            {durationLabel != null
              ? `${durationLabel} · goal ${goal}h`
              : `Goal ${goal}h`}
            {score != null ? ` · score ${displaySleepScore(score)}` : ""}
          </p>
      </div>

      {status === "loading" ? (
        <p className="type-hud-caption text-muted-foreground/55">Loading night…</p>
      ) : stages.length > 0 || hasStageMinutes ? (
        <div className="space-y-3">
          {entry != null ? (
            <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/65">
              {format(new Date(entry.bedtime), "h:mm a")} →{" "}
              {format(new Date(entry.wakeTime), "h:mm a")}
            </p>
          ) : null}
          {stages.length > 0 ? <StageTimeline stages={stages} /> : null}
          {entry != null && hasStageMinutes ? <StageMinuteBars entry={entry} /> : null}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-4">
          <div className="flex items-center gap-2 text-muted-foreground/80">
            <Moon className="h-4 w-4 text-[#6366f1]" aria-hidden />
            <p className="type-hud-caption normal-case tracking-normal">
              No stage breakdown for this night yet.
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-muted-foreground/60">
            Sync Fitbit / Google Health for deep, light, REM, and awake timelines — or log sleep
            manually below.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={() => openQuickLog("sleep")}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] type-hud-micro text-muted-foreground/90 transition-colors hover:border-indigo-400/30 hover:bg-indigo-400/[0.06] hover:text-indigo-100/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/30 sm:w-auto sm:px-4"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
        Log sleep
      </button>

      <div className="space-y-2">
        <p className="type-hud-caption">Last 7 nights</p>
        <div className="flex items-end justify-between gap-1" style={{ height: 44 }}>
          {last7.map((v, i) => {
            const max = Math.max(...last7, goal, 1)
            const h = Math.max(4, Math.round((v / max) * 40))
            const isToday = i === last7.length - 1
            return (
              <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <div
                  className="w-[70%] max-w-[18px] rounded-sm"
                  style={{
                    height: h,
                    background: isToday
                      ? "linear-gradient(180deg, #818cf8, #4338ca)"
                      : "linear-gradient(180deg, #6366f188, #312e8188)",
                  }}
                />
                <span
                  className={cn(
                    "text-[9px] tracking-wider",
                    isToday ? "font-semibold text-indigo-300" : "text-muted-foreground/45",
                  )}
                >
                  {dayLabels[i] ?? ""}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ─── Weight ─────────────────────────────────────────────── */

export function HubWeightExpand() {
  const { activeDate } = useActiveDate()
  const [points, setPoints] = useState<WeightTrendPoint[] | null>(null)
  const [insight, setInsight] = useState<WeightTrendInsight | null>(null)
  const [analytics, setAnalytics] = useState<WeightAnalytics | null>(null)
  const [goalId, setGoalId] = useState<string | null>(null)
  const [unit, setUnit] = useState("lbs")
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [logOpen, setLogOpen] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [rangeDays, setRangeDays] = useState<number | null>(7)
  const [showProjection, setShowProjection] = useState(true)
  const [goalDraft, setGoalDraft] = useState<string | null>(null)
  const [savingGoal, setSavingGoal] = useState(false)
  const [startValue, setStartValue] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    setStatus("loading")
    void (async () => {
      try {
        const res = await apiFetch("/api/weight")
        if (!res.ok || cancelled) {
          if (!cancelled) setStatus("error")
          return
        }
        const data = await res.json()
        if (cancelled) return
        const nextPoints = Array.isArray(data?.trend?.points)
          ? (data.trend.points as WeightTrendPoint[])
          : []
        setPoints(nextPoints)
        setInsight((data?.trend?.insight as WeightTrendInsight | undefined) ?? null)
        setAnalytics((data?.analytics as WeightAnalytics | undefined) ?? null)
        setGoalId(typeof data?.goalId === "string" ? data.goalId : null)
        setUnit(typeof data?.unit === "string" ? data.unit : "lbs")
        setStartValue(typeof data?.startValue === "number" ? data.startValue : null)
        setStatus("ready")
      } catch {
        if (!cancelled) {
          setPoints(null)
          setInsight(null)
          setAnalytics(null)
          setStartValue(null)
          setStatus("error")
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  useEffect(() => {
    const refresh = () => {
      setStatus("loading")
      setReloadKey((key) => key + 1)
    }
    window.addEventListener("grid:log-saved", refresh)
    return () => window.removeEventListener("grid:log-saved", refresh)
  }, [])

  const hasSeries = (points?.length ?? 0) > 0
  const todayPoint = points?.find((d) => d.date === activeDate)
  const latestRaw = [...(points ?? [])].reverse().find((d) => d.raw != null)
  const todayWeight =
    todayPoint?.raw != null
      ? String(todayPoint.raw)
      : latestRaw?.raw != null
        ? String(latestRaw.raw)
        : ""

  const rangeOptions: { label: string; days: number | null }[] = [
    { label: "7D", days: 7 },
    { label: "30D", days: 30 },
    { label: "90D", days: 90 },
    { label: "6M", days: 180 },
    { label: "1Y", days: 365 },
    { label: "All", days: null },
  ]

  const goalTarget = analytics?.goalTarget ?? null
  const projectionPoints =
    showProjection && analytics?.projection ? analytics.projection.points : null
  const primaryRate = analytics?.primaryRate ?? null
  const trendWeight = analytics?.trendWeight ?? insight?.currentAverage ?? null
  const rateTone =
    primaryRate == null || Math.abs(primaryRate.lbPerWeek) < 0.15
      ? "text-muted-foreground"
      : primaryRate.lbPerWeek < 0
        ? "text-positive"
        : "text-negative"

  async function saveGoal() {
    if (!goalId || goalDraft == null) return
    const parsed = Number.parseFloat(goalDraft)
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setGoalDraft(null)
      return
    }
    setSavingGoal(true)
    try {
      const res = await apiFetch("/api/long-goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: goalId, target: parsed }),
      })
      if (res.ok) {
        setGoalDraft(null)
        setReloadKey((key) => key + 1)
      }
    } catch {
      /* leave the draft open so the value is not lost */
    } finally {
      setSavingGoal(false)
    }
  }

  let lowDateLabel: string | null = null
  if (insight?.recordLowDate) {
    try {
      lowDateLabel = format(parseLocalDate(insight.recordLowDate), "MMM d, yyyy")
    } catch {
      lowDateLabel = null
    }
  }
  const rateLabel = primaryRate
    ? `${primaryRate.lbPerWeek > 0 ? "+" : primaryRate.lbPerWeek < 0 ? "−" : ""}${Math.abs(primaryRate.lbPerWeek)} ${unit}/week`
    : null

  const projectionOn = showProjection && analytics?.projection != null

  return (
    <div className="hub-detail-sequence space-y-4">
      <div>
        <div className="flex items-center gap-1" role="tablist" aria-label="Weight chart range">
          {rangeOptions.map((option) => {
            const active = option.days === rangeDays
            return (
              <button
                key={option.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRangeDays(option.days)}
                className={cn(
                  "relative px-1.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors",
                  active ? "text-foreground" : "text-muted-foreground/45 hover:text-foreground/80",
                )}
              >
                {option.label}
                {active && (
                  <span
                    className="absolute inset-x-1.5 -bottom-0.5 h-px bg-teal-300/80"
                    aria-hidden
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {status === "loading" ? (
        <p className="type-hud-caption text-muted-foreground/55">Loading trend…</p>
      ) : status === "error" ? (
        <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/70">
          Couldn’t load the weight trend. Log a weigh-in, then reopen this panel.
        </p>
      ) : !hasSeries || insight == null ? (
        <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/70">
          Log a few weigh-ins to unlock the trend, rate of change, and projection.
        </p>
      ) : (
        <>
          <WeightTrendPanel
            points={points!}
            insight={insight}
            unit={unit}
            rangeDays={rangeDays}
            endDate={activeDate}
            projection={projectionPoints}
            goalTarget={goalTarget}
            showSummary={false}
            embedded
            showTitle={false}
            animate
            size="hero"
            className="min-w-0"
          />

          <div className="grid grid-cols-3 gap-x-4">
            <div className="min-w-0">
              <p className="type-hud-micro text-muted-foreground/55">Trend</p>
              <p
                className="mt-1 font-heading text-2xl leading-none tabular-nums"
                style={{ color: CATEGORY_THEME.weight.color }}
              >
                {trendWeight ?? "—"}
              </p>
              <p className={cn("mt-1.5 text-[11px] tabular-nums", rateTone)}>
                {rateLabel ?? "No rate yet"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="type-hud-micro text-muted-foreground/55">Latest</p>
              <p className="mt-1 font-heading text-2xl leading-none tabular-nums text-foreground">
                {latestRaw?.raw ?? "—"}
              </p>
              <p className="mt-1.5 text-[11px] text-muted-foreground/60">
                {latestRaw ? format(parseLocalDate(latestRaw.date), "MMM d") : "No weigh-in"}
              </p>
            </div>
            <div className="min-w-0">
              <p className="type-hud-micro text-muted-foreground/55">
                {insight.recordLowIsLatest ? "New low" : "Low"}
              </p>
              <p
                className="mt-1 font-heading text-2xl leading-none tabular-nums"
                style={{ color: CATEGORY_THEME.weight.color }}
              >
                {insight.recordLow ?? "—"}
              </p>
              <p className="mt-1.5 truncate text-[11px] text-muted-foreground/60">
                {lowDateLabel ?? "All-time"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={() => setShowProjection((on) => !on)}
              disabled={analytics?.projection == null}
              aria-pressed={projectionOn}
              className={cn(
                "inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition-colors disabled:opacity-40",
                projectionOn ? "text-teal-100" : "text-muted-foreground/55 hover:text-foreground",
              )}
            >
              <TrendingDown className="size-3.5" aria-hidden />
              Projection
              <span className="font-medium normal-case tracking-normal text-muted-foreground/50">
                {projectionOn ? "on" : "off"}
              </span>
            </button>

            {goalDraft != null ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  autoFocus
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveGoal()
                    if (e.key === "Escape") setGoalDraft(null)
                  }}
                  className="h-8 w-24 border-b border-white/20 bg-transparent px-0.5 text-[13px] tabular-nums text-foreground focus-visible:border-teal-300/60 focus-visible:outline-none"
                  aria-label={`Goal weight in ${unit}`}
                />
                <button
                  type="button"
                  onClick={() => void saveGoal()}
                  disabled={savingGoal}
                  className="text-[11px] font-semibold uppercase tracking-[0.1em] text-teal-100 disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setGoalDraft(null)}
                  className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground/55 hover:text-foreground"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setGoalDraft(goalTarget != null ? String(goalTarget) : "")}
                disabled={goalId == null}
                className="inline-flex items-center gap-1.5 text-[12px] tabular-nums text-foreground/80 transition-colors hover:text-foreground disabled:opacity-40"
              >
                <Pencil className="size-3 text-muted-foreground/55" aria-hidden />
                {goalTarget != null ? `Goal ${goalTarget} ${unit}` : "Set goal weight"}
              </button>
            )}
          </div>

          {analytics && (
            <WeightTrajectoryPanel
              analytics={analytics}
              unit={unit}
              startValue={startValue}
            />
          )}
        </>
      )}

      <button
        type="button"
        onClick={() => setLogOpen(true)}
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] type-hud-micro text-muted-foreground/90 transition-colors hover:border-teal-300/30 hover:bg-teal-400/[0.06] hover:text-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400/30"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
        Log weight
      </button>

      <LogWeightDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        initialValue={todayWeight}
        editing={todayPoint?.raw != null}
        onSaved={() => {
          setLogOpen(false)
          window.dispatchEvent(new CustomEvent("grid:log-saved"))
        }}
      />
    </div>
  )
}

/* ─── Vitals ─────────────────────────────────────────────── */

type ZoneMinutes = { zone: string; minutes: number }
type HrSample = { time: string; bpm: number }
type TrendDay = {
  date: string
  restingHeartRate: number | null
  hrvMs: number | null
}

type VitalsPayload = {
  restingHeartRate: number | null
  hrvMs: number | null
  hrAvg: number | null
  hrMin: number | null
  hrMax: number | null
  zones: ZoneMinutes[]
  thresholds?: HeartRateZoneThreshold[]
  samples: HrSample[]
  trend14: TrendDay[]
  lastSyncAt: string | null
  hasConnection: boolean
}

function dash(value: number | null | undefined, unit = ""): string {
  return value != null && Number.isFinite(value) ? `${value}${unit}` : "—"
}

export function HubVitalsExpand({
  readiness,
  fallbackHrvMs,
  fallbackRhr,
}: {
  readiness?: number | null
  fallbackHrvMs?: number | null
  fallbackRhr?: number | null
}) {
  const { activeDate } = useActiveDate()
  const { user } = useUser()
  const [data, setData] = useState<VitalsPayload | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "error">("loading")
  const [loadReloadKey, setLoadReloadKey] = useState(0)
  const [completedSessions, setCompletedSessions] = useState<WorkoutSessionLike[]>([])

  const trainingPeriod = useMemo(
    () => getTrackingPeriod(activeDate, {
      enabled: user?.workCycleEnabled,
      anchorDate: user?.workCycleAnchorDate,
      length: user?.workCycleLength,
      patternJson: user?.workCyclePatternJson,
      goal: user?.workoutGoalPerCycle,
    }),
    [
      activeDate,
      user?.workCycleEnabled,
      user?.workCycleAnchorDate,
      user?.workCycleLength,
      user?.workCyclePatternJson,
      user?.workoutGoalPerCycle,
    ],
  )

  useEffect(() => {
    const refreshLoad = () => setLoadReloadKey((key) => key + 1)
    const refreshVisibleLoad = () => {
      if (document.visibilityState === "visible") refreshLoad()
    }
    window.addEventListener("grid:log-saved", refreshLoad)
    window.addEventListener("focus", refreshLoad)
    document.addEventListener("visibilitychange", refreshVisibleLoad)
    return () => {
      window.removeEventListener("grid:log-saved", refreshLoad)
      window.removeEventListener("focus", refreshLoad)
      document.removeEventListener("visibilitychange", refreshVisibleLoad)
    }
  }, [])

  const muscleStats = useMemo(
    () => aggregateMuscleStats(completedSessions, trainingPeriod.startDate, trainingPeriod.endDate),
    [completedSessions, trainingPeriod.endDate, trainingPeriod.startDate],
  )

  const segmentScores = useMemo(() => {
    const scores = muscleStatsToSegmentScores(muscleStats)
    return Object.keys(scores).length > 0 ? scores : null
  }, [muscleStats])

  const topMuscles = useMemo(
    () => muscleStats.filter((m) => m.sets > 0).slice(0, 6),
    [muscleStats],
  )

  useEffect(() => {
    let cancelled = false
    setStatus("loading")
    void (async () => {
      try {
        const res = await apiFetch(`/api/vitals?date=${activeDate}`, { cache: "no-store" })
        if (!res.ok || cancelled) {
          if (!cancelled) setStatus("error")
          return
        }
        const json = (await res.json()) as VitalsPayload
        if (cancelled) return
        setData(json)
        setStatus("ready")
      } catch {
        if (!cancelled) {
          setData(null)
          setStatus("error")
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeDate])

  useEffect(() => {
    let cancelled = false
    setLoadStatus("loading")
    void apiFetch(`/api/workout-sessions?status=completed&_=${Date.now()}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((rows: unknown) => {
        if (cancelled) return
        setCompletedSessions(Array.isArray(rows) ? (rows as WorkoutSessionLike[]) : [])
        setLoadStatus("ready")
      })
      .catch(() => {
        if (cancelled) return
        setCompletedSessions([])
        setLoadStatus("error")
      })
    return () => {
      cancelled = true
    }
  }, [activeDate, loadReloadKey])

  const hrvMs = data?.hrvMs ?? fallbackHrvMs ?? null
  const rhr = data?.restingHeartRate ?? fallbackRhr ?? null
  const band = readinessBand(readiness ?? null)
  const zones = (data?.zones ?? []).filter((z) => zoneStyle(z.zone).number >= 1)
  const totalZoneMinutes = zones.reduce((s, z) => s + z.minutes, 0)
  const readinessScore =
    readiness != null && Number.isFinite(readiness)
      ? Math.max(0, Math.min(100, Math.round(readiness)))
      : null
  const loadSessionCount = useMemo(
    () =>
      completedSessions.filter((session) => {
        const dateKey = session.date.split("T")[0]
        return dateKey >= trainingPeriod.startDate && dateKey <= trainingPeriod.endDate
      }).length,
    [completedSessions, trainingPeriod.endDate, trainingPeriod.startDate],
  )
  const trainedSegmentCount = Object.keys(segmentScores ?? {}).length

  const trendPanel = (
    <HrvTrendScrubChart days={data?.trend14 ?? []} status={status} />
  )

  const heartRatePanel = (
    <HeartRateDayChart
      samples={data?.samples ?? []}
      restingHeartRate={rhr}
      hrAvg={data?.hrAvg ?? null}
      hrMin={data?.hrMin ?? null}
      hrMax={data?.hrMax ?? null}
      thresholds={data?.thresholds}
      status={status}
    />
  )

  return (
    <div className="hub-detail-sequence space-y-5 px-0.5 sm:space-y-6">
      <div className="min-w-0">
        <p className="type-hud-subsection">Vitals</p>
        <p className="mt-1 type-hud-caption normal-case tracking-normal text-muted-foreground/70">
          {band ? `${READINESS_BAND_LABEL[band]} · ` : ""}
          HRV {dash(hrvMs != null ? Math.round(hrvMs) : null, " ms")}
          {" · "}
          RHR {dash(rhr, " bpm")}
          {data?.hrAvg != null ? ` · avg ${Math.round(data.hrAvg)} bpm` : ""}
          {readinessScore != null ? ` · readiness ${readinessScore}` : ""}
        </p>
      </div>

      {trendPanel}

      {heartRatePanel}

      <div
        className="pointer-events-none h-px bg-gradient-to-r from-transparent via-white/8 to-transparent"
        aria-hidden
      />

      <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-white/[0.018] p-3.5 sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl border border-[#c4d632]/15 bg-[#c4d632]/[0.07]">
              <Dumbbell className="size-4 text-[#dce95c]/75" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground/90">Training load</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground/55">Completed sets mapped by muscle</p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <span className="text-[10px] font-semibold tabular-nums text-muted-foreground/60">
              {trainingPeriod.startDate.slice(5).replace("-", "/")} – {trainingPeriod.endDate.slice(5).replace("-", "/")}
            </span>
            {loadStatus === "ready" ? (
              <p className="mt-0.5 text-[9px] uppercase tracking-[0.1em] text-muted-foreground/40">
                {loadSessionCount} workout{loadSessionCount === 1 ? "" : "s"}
              </p>
            ) : null}
          </div>
        </div>
        {loadStatus === "loading" ? (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            Loading load map…
          </p>
        ) : null}
        {loadStatus === "error" ? (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            Couldn&apos;t load muscle map.
          </p>
        ) : null}
        {loadStatus === "ready" && segmentScores && topMuscles.length > 0 ? (
          <>
            <WorkoutMuscleMap
              segmentScores={segmentScores}
              className="[&_.anatomy-figure-chassis]:border-white/[0.06] [&_.anatomy-figure-chassis]:bg-black/10"
            />
            <div className="grid grid-cols-2 gap-2">
              {topMuscles.slice(0, 4).map((row) => (
                <div key={row.muscle} className="min-w-0 rounded-xl border border-white/[0.06] bg-black/10 px-3 py-2.5">
                  <p className="truncate text-[11px] font-semibold text-foreground/85">{row.muscle}</p>
                  <p className="mt-1 text-[10px] tabular-nums text-muted-foreground/55">
                    {Number.isInteger(row.sets) ? row.sets : row.sets.toFixed(1)} sets · {formatVolumeLb(row.volumeLb)}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-center text-[9px] uppercase tracking-[0.12em] text-muted-foreground/40">
              {trainedSegmentCount} body regions carrying load
            </p>
          </>
        ) : loadStatus === "ready" ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-white/[0.08] bg-black/10 px-4 py-5">
            <div className="grid size-11 shrink-0 place-items-center rounded-full bg-white/[0.035]">
              <Activity className="size-5 text-muted-foreground/40" aria-hidden />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground/80">
                No completed sets this {trainingPeriod.mode === "rotation" ? "rotation" : "week"}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground/55">
                Finish a workout and the muscles you trained will light up here automatically.
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div
        className="pointer-events-none h-px bg-gradient-to-r from-transparent via-white/8 to-transparent"
        aria-hidden
      />

      {status === "loading" ? (
        <p className="type-hud-caption text-muted-foreground/55">Loading vitals…</p>
      ) : status === "error" ? (
        <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-3 text-[12px] text-muted-foreground/70">
          Couldn’t load vitals. Try again in a moment.
        </p>
      ) : (
        <>
          <div className="space-y-3">
            <div>
              <p className="type-hud-subsection">Heart-rate zones</p>
              <p className="mt-1 type-hud-caption normal-case tracking-normal text-muted-foreground/70">
                Training zones from age and resting HR · rest not counted
              </p>
            </div>
            {zones.length === 0 ? (
              <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/65">
                No zone data for this day yet.
              </p>
            ) : (
              <div className="space-y-2">
                {zones.map((z) => {
                  const style = zoneStyle(z.zone)
                  const pct = totalZoneMinutes > 0 ? (z.minutes / totalZoneMinutes) * 100 : 0
                  return (
                    <div key={z.zone} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="type-hud-caption normal-case tracking-normal text-foreground/85">
                          {style.label}
                        </span>
                        <span className="type-hud-micro tabular-nums text-muted-foreground/55">
                          {z.minutes} min
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(pct, 2)}%`,
                            backgroundColor: style.color,
                          }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {data?.lastSyncAt ? (
            <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/45">
              Last sync {format(new Date(data.lastSyncAt), "MMM d, h:mm a")}
            </p>
          ) : data && !data.hasConnection ? (
            <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/45">
              Connect Google Health in Settings to import vitals
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

/* ─── Peptides ───────────────────────────────────────────── */

export type HubPeptideHistoryEntry = {
  id?: string
  injectedAt: string
  doseMg: number
  injectionSite?: string
  compound?: string
}

export type HubPeptideHungerLog = {
  date: string
  hungerLevel: number
}

export function HubPeptidesExpand({
  lastDoseMg,
  lastInjectedAt,
  nextInjection,
  todayMg,
  intervalDays,
  recentEntries = [],
  lastSiteUsed = null,
  dosedWeekCount = 0,
  hungerLogs = [],
  hideHero = false,
}: {
  lastDoseMg: number | null
  lastInjectedAt: string | null
  nextInjection: NextInjectionInfo | null
  todayMg: number
  intervalDays: number
  recentEntries?: HubPeptideHistoryEntry[]
  lastSiteUsed?: string | null
  /** Distinct Monday-start weeks with ≥1 dose (protocol week number). */
  dosedWeekCount?: number
  /** Recent daily appetite logs for the hunger meter. */
  hungerLogs?: HubPeptideHungerLog[]
  /** When true, omit vial/title hero — overview rail owns that morph. */
  hideHero?: boolean
}) {
  const { user } = useUser()
  const [injectionOpen, setInjectionOpen] = useState(false)
  const [dailyOpen, setDailyOpen] = useState(false)
  const [customInterval, setCustomInterval] = useState("")
  /** Past weeks accordion starts collapsed. */
  const [pastWeeksOpen, setPastWeeksOpen] = useState(false)
  /** Nested older dose rows inside Past weeks; tap to expand one at a time. */
  const [expandedOlderKey, setExpandedOlderKey] = useState<string | null>(null)
  const isPreset = (INJECTION_INTERVAL_PRESETS as readonly number[]).includes(intervalDays)

  let untilLabel = "Log first shot"
  if (nextInjection) {
    if (nextInjection.overdue) untilLabel = `${Math.abs(nextInjection.daysUntil)}d overdue`
    else if (nextInjection.dueToday) untilLabel = "Due today"
    else if (nextInjection.daysUntil === 1) untilLabel = "Next · tomorrow"
    else untilLabel = `${nextInjection.daysUntil}d until next · ${nextInjection.nextLabel}`
  }

  const lastLabel =
    lastInjectedAt != null
      ? format(new Date(lastInjectedAt), "MMM d · h:mm a")
      : null

  const daysSince =
    lastInjectedAt != null
      ? Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(lastInjectedAt).getTime()) / (1000 * 60 * 60 * 24),
          ),
        )
      : null

  const cycleProgress = (() => {
    if (daysSince == null || intervalDays <= 0) return 0
    if (nextInjection?.overdue) return 1
    return Math.min(1, daysSince / intervalDays)
  })()

  const history = recentEntries.slice(0, 12)
  const latestEntry = history[0] ?? null
  const olderEntries = history.slice(1)
  const pastWeekGroups = useMemo(() => {
    const older = recentEntries.slice(1, 12)
    if (older.length === 0) return []
    // Number weeks from full history so "Week N" matches protocol (PR #80).
    const weekNums = dosedWeekNumberMap(recentEntries)
    return groupInjectionsByDosedWeek(older).map((g) => ({
      ...g,
      weekNumber: weekNums.get(g.weekKey) ?? g.weekNumber,
    }))
  }, [recentEntries])
  const weekLabel = dosedWeekCount > 0 ? `Week ${dosedWeekCount}` : null
  const pastDoseCount = olderEntries.length

  function bumpHub() {
    window.dispatchEvent(new CustomEvent("grid:log-saved"))
  }

  function setIntervalDays(days: number) {
    if (!user?.id) return
    writeInjectionIntervalDays(user.id, days)
    setCustomInterval("")
  }

  function commitCustomInterval() {
    const n = Math.round(Number(customInterval))
    if (!Number.isFinite(n) || n < 1 || n > 30 || !user?.id) return
    writeInjectionIntervalDays(user.id, n)
  }

  function entryKey(entry: HubPeptideHistoryEntry, i: number) {
    return entry.id ?? `${entry.injectedAt}-${i}`
  }

  const statsGrid = (
    <div className="-mx-3 grid grid-cols-3 divide-x divide-violet-300/[0.07] border-y border-violet-300/[0.07] bg-violet-400/[0.015] sm:-mx-4 lg:-mx-5">
      <div className="flex min-h-[5.25rem] min-w-0 flex-col justify-between px-3 py-3.5 sm:px-4">
        <p className="type-hud-micro text-violet-200/55">Today</p>
        <p className="text-lg font-semibold tabular-nums text-foreground/95">
          {todayMg > 0 ? `${todayMg} mg` : "—"}
        </p>
      </div>
      <div className="flex min-h-[5.25rem] min-w-0 flex-col justify-between px-3 py-3.5 sm:px-4">
        <p className="type-hud-micro text-violet-200/55">Protocol</p>
        <p className="text-lg font-semibold tabular-nums text-violet-100/95">
          {weekLabel ?? "—"}
        </p>
      </div>
      <div className="flex min-h-[5.25rem] min-w-0 flex-col justify-between px-3 py-3.5 sm:px-4">
        <p className="type-hud-micro text-violet-200/55">Last shot</p>
        <p className="text-[13px] font-semibold leading-snug tabular-nums text-foreground/85">
          {lastLabel ?? "—"}
        </p>
      </div>
    </div>
  )

  return (
    <div className="hub-detail-sequence relative isolate space-y-0 overflow-visible">
      <div
        className="pointer-events-none absolute -inset-x-20 top-[-0.75rem] -z-10 h-[24rem]"
        style={{
          background:
            "radial-gradient(ellipse 105% 72% at 50% 34%, rgba(167,139,250,0.08) 0%, rgba(124,58,237,0.022) 42%, rgba(124,58,237,0.006) 68%, transparent 90%)",
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 22%, black 68%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, black 22%, black 68%, transparent 100%)",
        }}
        aria-hidden
      />
      {!hideHero ? (
        <>
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <p className="type-hud-subsection">Peptides</p>
              {weekLabel ? (
                <p className="type-hud-micro tabular-nums text-slate-300/75">{weekLabel}</p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <PeptideVialGraphic color={PEPTIDE_COLOR} doseMg={lastDoseMg} size="md" />
            <div className="min-w-0 flex-1 space-y-2">
              {statsGrid}
              <p
                className={cn(
                  "text-[12px] font-semibold tracking-wide",
                  nextInjection?.overdue && "text-negative",
                  nextInjection?.dueToday && "text-primary",
                  !nextInjection?.overdue && !nextInjection?.dueToday && "text-slate-300/85",
                )}
              >
                {untilLabel}
              </p>
            </div>
          </div>
        </>
      ) : (
        statsGrid
      )}

      <div className="grid grid-cols-2 gap-2.5 py-4">
        <button
          type="button"
          onClick={() => setInjectionOpen(true)}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-violet-300/20 bg-gradient-to-b from-violet-400/12 to-violet-500/[0.05] px-3 type-hud-micro !text-violet-100 shadow-[0_10px_30px_rgba(124,58,237,0.06)] transition-colors hover:border-violet-200/30 hover:from-violet-400/16 hover:to-violet-500/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/30"
        >
          <Syringe className="h-3.5 w-3.5" aria-hidden />
          Log injection
        </button>
        <button
          type="button"
          onClick={() => setDailyOpen(true)}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] px-3 type-hud-micro text-muted-foreground/90 transition-colors hover:border-violet-300/25 hover:bg-violet-400/[0.06] hover:text-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/30"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Log appetite
        </button>
      </div>

      <div className="space-y-3 border-t border-violet-300/10 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="type-hud-caption text-violet-100/65">Injection frequency</p>
          <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/45">
            Every {intervalDays} days
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {INJECTION_INTERVAL_PRESETS.map((days) => (
            <GlassChip
              key={days}
              selected={intervalDays === days && customInterval === ""}
              onClick={() => setIntervalDays(days)}
            >
              Every {days}d
            </GlassChip>
          ))}
          <GlassChip
            selected={!isPreset || customInterval !== ""}
            onClick={() => {
              setCustomInterval(String(intervalDays))
            }}
          >
            Custom
          </GlassChip>
        </div>
        {(!isPreset || customInterval !== "") && (
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={30}
              inputMode="numeric"
              value={customInterval || String(intervalDays)}
              onChange={(e) => setCustomInterval(e.target.value)}
              onBlur={commitCustomInterval}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  commitCustomInterval()
                }
              }}
              className="h-9 w-20 rounded-lg border border-violet-300/15 bg-violet-400/[0.045] px-2 text-sm tabular-nums outline-none focus:border-violet-300/40 focus:ring-1 focus:ring-violet-300/20"
              aria-label="Custom interval days"
            />
            <span className="type-hud-caption normal-case tracking-normal text-muted-foreground/60">
              days between shots
            </span>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-violet-300/10 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="type-hud-caption text-violet-100/65">Schedule</p>
          <p
            className={cn(
              "text-[11px] font-semibold tabular-nums",
              nextInjection?.overdue ? "text-negative" : "text-violet-200/75",
            )}
          >
            {untilLabel}
          </p>
        </div>
        {lastInjectedAt && nextInjection ? (
          <div className="space-y-2">
            <div className="relative h-3 overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/[0.035]">
              <div
                className={cn(
                  "absolute inset-y-0 left-0 rounded-full transition-[width] duration-500",
                  nextInjection.overdue
                    ? "bg-negative/80"
                    : nextInjection.dueToday
                      ? "bg-primary/80"
                    : "bg-violet-400/80 shadow-[0_0_14px_rgba(167,139,250,0.24)]",
                )}
                style={{ width: `${Math.round(cycleProgress * 100)}%` }}
              />
              {intervalDays <= 10
                ? Array.from({ length: Math.max(0, intervalDays - 1) }, (_, i) => {
                    const pct = ((i + 1) / intervalDays) * 100
                    return (
                      <span
                        key={i}
                        className="absolute top-0 bottom-0 w-px bg-white/15"
                        style={{ left: `${pct}%` }}
                        aria-hidden
                      />
                    )
                  })
                : null}
            </div>
            <div className="flex items-start justify-between gap-3 text-[12px] tabular-nums">
              <div className="min-w-0">
                <p className="text-muted-foreground/50">Last</p>
                <p className="font-medium text-foreground/85">
                  {format(new Date(lastInjectedAt), "MMM d")}
                  {lastDoseMg != null ? ` · ${lastDoseMg} mg` : ""}
                </p>
              </div>
              <div className="text-center">
                <p className="text-muted-foreground/50">Cycle</p>
                <p className="font-medium text-foreground/85">
                  {daysSince != null
                    ? `Day ${Math.min(daysSince, intervalDays)}${nextInjection.overdue ? "+" : ""} / ${intervalDays}`
                    : `Every ${intervalDays}d`}
                </p>
              </div>
              <div className="min-w-0 text-right">
                <p className="text-muted-foreground/50">Next due</p>
                <p
                  className={cn(
                    "font-medium",
                    nextInjection.overdue && "text-negative",
                    nextInjection.dueToday && "text-primary",
                    !nextInjection.overdue && !nextInjection.dueToday && "text-foreground/85",
                  )}
                >
                  {nextInjection.nextLabel}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            Log an injection to start the schedule countdown.
          </p>
        )}
      </div>

      <PeptideHalfLifeMeter
        entries={recentEntries}
        lastDoseMg={lastDoseMg}
        lastInjectedAt={lastInjectedAt}
        className="border-t border-violet-300/10 py-4"
        compact
      />

      <PeptideHungerMeter
        hungerLogs={hungerLogs}
        doseEntries={recentEntries}
        lastDoseMg={lastDoseMg}
        className="border-t border-violet-300/10 py-4"
        compact
      />

      <div className="space-y-3 border-t border-violet-300/10 py-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className="type-hud-caption">Recent injections</p>
        </div>
        {history.length === 0 ? (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            No shots logged yet.
          </p>
        ) : (
          <ul className="space-y-0 divide-y divide-white/[0.05]">
            {latestEntry ? (
              <li className="py-3 first:pt-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold tabular-nums text-foreground/95">
                      {latestEntry.doseMg} mg
                      {latestEntry.injectionSite
                        ? ` · ${injectionSiteLabel(latestEntry.injectionSite)}`
                        : ""}
                    </p>
                    <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/55">
                      {format(new Date(latestEntry.injectedAt), "EEE · MMM d · h:mm a")}
                    </p>
                  </div>
                  <span className="shrink-0 type-hud-micro text-violet-200/75">Latest</span>
                </div>
              </li>
            ) : null}
            {pastDoseCount > 0 ? (
              <li className="py-0">
                <button
                  type="button"
                  aria-expanded={pastWeeksOpen}
                  onClick={() => setPastWeeksOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-white/[0.02]"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-foreground/80">
                      Past weeks
                    </p>
                    <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/50">
                      {pastWeekGroups.length} week
                      {pastWeekGroups.length === 1 ? "" : "s"} · {pastDoseCount} dose
                      {pastDoseCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 shrink-0 text-muted-foreground/40 transition-transform duration-200",
                      pastWeeksOpen && "rotate-180 text-violet-200/70",
                    )}
                    aria-hidden
                  />
                </button>
                <HubCollapse open={pastWeeksOpen}>
                  <div className="space-y-2 border-t border-white/[0.04] pb-2 pt-1">
                    {pastWeekGroups.map((group) => (
                      <div key={group.weekKey} className="space-y-0">
                        <div className="flex items-baseline justify-between gap-2 px-0.5 pt-1.5">
                          <p className="type-hud-micro tabular-nums text-violet-200/70">
                            Week {group.weekNumber}
                          </p>
                          <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/45">
                            week of {group.weekOfLabel}
                          </p>
                        </div>
                        <ul className="divide-y divide-white/[0.04]">
                          {group.entries.map((entry, i) => {
                            const key = entryKey(entry, i)
                            const open = expandedOlderKey === key
                            return (
                              <li key={key} className="py-0">
                                <button
                                  type="button"
                                  aria-expanded={open}
                                  onClick={() =>
                                    setExpandedOlderKey((prev) =>
                                      prev === key ? null : key,
                                    )
                                  }
                                  className="flex w-full items-center justify-between gap-3 py-2 pl-1 text-left transition-colors hover:bg-white/[0.02]"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-[12px] font-medium tabular-nums text-foreground/75">
                                      {format(new Date(entry.injectedAt), "MMM d")}
                                      {" · "}
                                      {entry.doseMg} mg
                                    </p>
                                    <HubCollapse open={open}>
                                      <p className="type-hud-micro normal-case tracking-normal text-muted-foreground/50">
                                        {format(new Date(entry.injectedAt), "EEE · h:mm a")}
                                        {entry.injectionSite
                                          ? ` · ${injectionSiteLabel(entry.injectionSite)}`
                                          : ""}
                                      </p>
                                    </HubCollapse>
                                  </div>
                                  <ChevronDown
                                    className={cn(
                                      "h-3.5 w-3.5 shrink-0 text-muted-foreground/40 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
                                      open && "rotate-180 text-violet-200/70",
                                    )}
                                    aria-hidden
                                  />
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                </HubCollapse>
              </li>
            ) : null}
          </ul>
        )}
      </div>

      <LogPeptideInjectionDialog
        open={injectionOpen}
        onOpenChange={setInjectionOpen}
        lastSiteUsed={lastSiteUsed}
        onSaved={() => {
          setInjectionOpen(false)
          bumpHub()
        }}
      />
      <LogPeptideDailyDialog
        open={dailyOpen}
        onOpenChange={setDailyOpen}
        onSaved={() => {
          setDailyOpen(false)
          bumpHub()
        }}
      />
    </div>
  )
}

/* ─── Workouts ───────────────────────────────────────────── */

interface HubRoutineTemplate {
  id: string
  name: string
  exercises: string | HubRoutineExercise[]
  tags?: string | null
  coverImageUrl?: string | null
  sortOrder?: number
}

interface HubRoutineExercise {
  id?: string
  name: string
  notes?: string
  setRows?: Array<{ id?: string; weight?: string; reps?: string }>
  targetSets?: number
  targetReps?: string
  primaryMuscles?: Array<{ name: string; color?: string; code?: string }>
}

function parseHubRoutineExercises(raw: string | HubRoutineExercise[]): HubRoutineExercise[] {
  if (Array.isArray(raw)) return raw
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as HubRoutineExercise[]) : []
  } catch {
    return []
  }
}

function parseHubRoutineTags(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12)
  }
  if (raw == null || raw === "") return []
  try {
    const a = JSON.parse(raw) as unknown
    if (Array.isArray(a)) return parseHubRoutineTags(a as string[])
  } catch {
    /* fall through */
  }
  if (raw.includes(",")) {
    return [
      ...new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].slice(0, 12)
  }
  return []
}

function hubRoutinePreview(exs: HubRoutineExercise[]): string {
  if (exs.length === 0) return "No exercises"
  if (exs.length <= 2) return exs.map((e) => e.name).join(" · ")
  return `${exs[0].name} · ${exs[1].name} +${exs.length - 2}`
}

function hubRoutineSetCount(ex: HubRoutineExercise): number {
  if (Array.isArray(ex.setRows) && ex.setRows.length > 0) return ex.setRows.length
  if (typeof ex.targetSets === "number" && Number.isFinite(ex.targetSets)) {
    return Math.max(1, ex.targetSets)
  }
  return 3
}

export function HubWorkoutsExpand({
  periodCount,
  periodGoal,
  periodMode,
  todayCount,
  periodValues,
  periodLabels,
  periodDayIndex,
  plannedToday,
  hideHero = false,
}: {
  periodCount: number
  periodGoal: number
  periodMode: "rotation" | "calendar"
  todayCount: number
  periodValues: number[]
  periodLabels: string[]
  periodDayIndex: number
  plannedToday: Array<{ id: string; name: string; exercises: string }>
  /** When true, omit ring/title hero — overview rail owns that morph. */
  hideHero?: boolean
}) {
  const router = useRouter()
  const { isToday } = useActiveDate()
  const { user } = useUser()
  const [templates, setTemplates] = useState<HubRoutineTemplate[]>([])
  const [templatesStatus, setTemplatesStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  )
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [startingId, setStartingId] = useState<string | null>(null)
  const [plannedStartError, setPlannedStartError] = useState<string | null>(null)
  const primaryPlan = plannedToday[0] ?? null
  const trainingStyle = normalizeTrainingStyle(user?.trainingStyle)
  const trainingStyleDefinition = TRAINING_STYLE_DEFINITIONS[trainingStyle]

  useEffect(() => {
    let cancelled = false
    setTemplatesStatus("loading")
    void apiFetch(`/api/workout-templates?_=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
      .then((rows: unknown) => {
        if (cancelled) return
        const list = Array.isArray(rows) ? (rows as HubRoutineTemplate[]) : []
        setTemplates(list)
        setTemplatesStatus("ready")
      })
      .catch(() => {
        if (cancelled) return
        setTemplates([])
        setTemplatesStatus("error")
      })
    return () => {
      cancelled = true
    }
  }, [])

  const met = periodCount >= periodGoal
  const valuesThroughToday = periodValues.slice(0, Math.min(periodValues.length, periodDayIndex + 1))
  const lastSessionIdx = [...valuesThroughToday].reverse().findIndex((v) => v > 0)
  const daysSinceLast =
    lastSessionIdx < 0 ? null : lastSessionIdx === 0 ? 0 : lastSessionIdx

  const periodNoun = periodMode === "rotation" ? "rotation" : "week"
  let lastCue = `No sessions this ${periodNoun}`
  if (daysSinceLast === 0) lastCue = "Trained today"
  else if (daysSinceLast === 1) lastCue = "Last session yesterday"
  else if (daysSinceLast != null) lastCue = `Last session ${daysSinceLast}d ago`

  const previewTmpl = previewId
    ? templates.find((t) => t.id === previewId) ?? null
    : null
  const previewExs = previewTmpl
    ? parseHubRoutineExercises(previewTmpl.exercises)
    : []
  const previewTags = previewTmpl ? parseHubRoutineTags(previewTmpl.tags) : []

  function goStartRoutine(id: string) {
    setStartingId(id)
    try {
      sessionStorage.setItem("theGRID_hubStartWorkout", id)
    } catch {
      /* private mode */
    }
    router.push(`/workouts?start=${encodeURIComponent(id)}`)
  }

  function goStartFreeForm() {
    setStartingId("free")
    try {
      sessionStorage.setItem("theGRID_hubStartWorkout", "free")
    } catch {
      /* private mode */
    }
    router.push("/workouts?start=free")
  }

  async function goStartPlannedSession(id: string) {
    const busyKey = `planned:${id}`
    setStartingId(busyKey)
    setPlannedStartError(null)
    try {
      const response = await apiFetch(`/api/workout-sessions/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "active",
          startedAt: new Date().toISOString(),
          supersedeActive: true,
        }),
      })
      if (!response.ok) {
        const result = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(result.error || "Could not start the scheduled workout.")
      }
      router.push("/workouts")
    } catch (error) {
      setPlannedStartError(
        error instanceof Error ? error.message : "Could not start the scheduled workout.",
      )
      setStartingId(null)
    }
  }

  const primaryPlanExercises = primaryPlan
    ? parseHubRoutineExercises(primaryPlan.exercises)
    : []
  const primaryPlanPreview = hubRoutinePreview(primaryPlanExercises)
  const primaryPlanSetCount =
    trainingStyleDefinition.workingSetTarget != null
      ? primaryPlanExercises.length * trainingStyleDefinition.workingSetTarget
      : primaryPlanExercises.reduce(
          (sum, exercise) => sum + hubRoutineSetCount(exercise),
          0,
        )
  const primaryPlanTemplate = primaryPlan
    ? findTemplateForPlannedWorkout(primaryPlan, templates)
    : null
  const visibleTemplates = primaryPlanTemplate
    ? templates.filter((template) => template.id !== primaryPlanTemplate.id)
    : templates

  const workoutStats = (
    <div className="flex min-w-0 flex-col gap-2.5">
      {!primaryPlan ? (
        <div className="order-2 -mx-3 grid min-h-[5.75rem] min-w-0 gap-3 border-t border-[#c4d632]/10 bg-gradient-to-r from-[#c4d632]/[0.045] via-[#c4d632]/[0.012] to-transparent px-3 py-4 sm:-mx-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-4 lg:-mx-5 lg:px-5">
          <div className="min-w-0">
            <p className="font-heading text-lg font-semibold tracking-tight text-foreground/95">Start training</p>
            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground/60">
              {trainingStyle === "classic"
                ? "Start a focused session with clear working-set guidance."
                : "Get a recommendation or build the session as you go."}
            </p>
          </div>
          <button
            type="button"
            disabled={startingId != null}
            onClick={goStartFreeForm}
            className="inline-flex h-10 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#dce95c]/25 bg-[#c4d632]/10 px-5 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#eff78c] shadow-[0_8px_26px_rgba(196,214,50,0.045)] transition-colors hover:border-[#dce95c]/40 hover:bg-[#c4d632]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/25 disabled:opacity-50 sm:w-auto"
          >
            <Play className="size-3.5" aria-hidden />
            {startingId === "free" ? "Starting…" : "Start"}
          </button>
        </div>
      ) : null}
      {primaryPlan ? (
        <section
          aria-labelledby="scheduled-workout-heading"
          className="order-1 relative min-h-[11.5rem] overflow-hidden rounded-2xl border border-[#dce95c]/18 bg-gradient-to-br from-[#c4d632]/[0.085] via-[#c4d632]/[0.022] to-white/[0.012] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.035),0_18px_48px_rgba(0,0,0,0.13)] sm:p-5"
        >
          {primaryPlanTemplate?.coverImageUrl?.trim() ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={primaryPlanTemplate.coverImageUrl.trim()}
                alt=""
                className="pointer-events-none absolute inset-y-0 right-0 h-full w-[48%] object-cover opacity-35 sm:w-[42%]"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#121509] via-[#121509]/90 to-[#121509]/35"
                aria-hidden
              />
            </>
          ) : (
            <div
              className="pointer-events-none absolute right-0 -top-12 grid size-44 place-items-center rounded-full border border-[#dce95c]/10 bg-[#c4d632]/[0.035] text-[#dce95c]/10"
              aria-hidden
            >
              <Dumbbell className="size-20" strokeWidth={1.25} />
            </div>
          )}

          <div className="relative z-10 flex min-h-[9.5rem] max-w-xl flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.15em] text-[#e8f07a]/80">
                <span
                  className="size-1.5 rounded-full bg-[#dce95c] shadow-[0_0_9px_#c4d632]"
                  aria-hidden
                />
                Today&apos;s training
              </p>
              <span className="rounded-full border border-[#dce95c]/25 bg-[#c4d632]/[0.1] px-2 py-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-[#e8f07a]/75">
                Scheduled
              </span>
            </div>

            <div className="mt-3 min-w-0">
              <h3
                id="scheduled-workout-heading"
                className="line-clamp-2 font-heading text-2xl leading-[1.05] tracking-tight text-foreground sm:text-[1.7rem]"
              >
                {primaryPlan.name}
              </h3>
              <p
                className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground/65"
                title={primaryPlanExercises.map((exercise) => exercise.name).join(", ")}
              >
                {primaryPlanPreview}
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Scheduled workout summary">
              <span className="rounded-lg border border-white/[0.08] bg-black/15 px-2 py-1 text-[9px] tabular-nums text-muted-foreground/70">
                {primaryPlanExercises.length} movement{primaryPlanExercises.length === 1 ? "" : "s"}
              </span>
              <span className="rounded-lg border border-white/[0.08] bg-black/15 px-2 py-1 text-[9px] tabular-nums text-muted-foreground/70">
                {primaryPlanSetCount} working set{primaryPlanSetCount === 1 ? "" : "s"}
              </span>
              {plannedToday.length > 1 ? (
                <span className="rounded-lg border border-white/[0.08] bg-black/15 px-2 py-1 text-[9px] tabular-nums text-muted-foreground/70">
                  +{plannedToday.length - 1} more scheduled
                </span>
              ) : null}
            </div>

            <div className="mt-auto pt-4">
              <button
                type="button"
                disabled={startingId != null}
                onClick={() => void goStartPlannedSession(primaryPlan.id)}
                className="inline-flex h-11 w-full touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#e8f07a]/25 bg-[#c4d632]/12 px-5 text-[11px] font-semibold uppercase tracking-[0.13em] text-[#f1f7a3] shadow-[0_0_24px_rgba(196,214,50,0.045)] transition-colors hover:border-[#e8f07a]/40 hover:bg-[#c4d632]/17 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dce95c]/30 disabled:opacity-50 sm:w-auto sm:min-w-48"
              >
                <Play className="size-3.5" aria-hidden />
                {startingId === `planned:${primaryPlan.id}` ? "Starting…" : "Start scheduled workout"}
              </button>
              {plannedStartError ? (
                <p className="mt-2 text-[11px] text-destructive" role="alert">
                  {plannedStartError}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : (
        <div className="order-1 flex items-center gap-3 border-y border-white/[0.06] px-1 py-3.5">
          <div className="flex size-9 shrink-0 items-center justify-center text-[#c4d632]/65">
            <Dumbbell className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-foreground/90">{lastCue}</p>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground/55">
              {todayCount > 0
                ? `${todayCount} session${todayCount === 1 ? "" : "s"} logged today`
                : "No workout scheduled for today"}
            </p>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="relative isolate flex flex-col gap-0 overflow-visible">
      <div
        className="pointer-events-none absolute -inset-x-20 top-[-0.75rem] -z-10 h-[25rem]"
        style={{
          background:
            "radial-gradient(ellipse 108% 74% at 50% 35%, rgba(196,214,50,0.065) 0%, rgba(196,214,50,0.016) 44%, rgba(196,214,50,0.005) 70%, transparent 92%)",
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 22%, black 70%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, black 22%, black 70%, transparent 100%)",
        }}
        aria-hidden
      />
      {!hideHero ? (
        <div className="workout-focus-section order-1 space-y-3">
          <div className="min-w-0">
            <p className="type-hud-subsection">Workouts</p>
            <p className="mt-1 type-hud-caption normal-case tracking-normal text-muted-foreground/70">
              {met
                ? `Goal met · ${periodCount} this ${periodNoun}`
                : `${periodCount}/${periodGoal} this ${periodNoun}`}
              {todayCount > 0 ? ` · ${todayCount} today` : ""}
            </p>
          </div>

          <div className="grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
            <WeekWorkoutGoalRing count={periodCount} goal={periodGoal} size="lg" color="#c4d632" />
            <div className="min-w-0 flex-1">{workoutStats}</div>
          </div>
        </div>
      ) : (
        <div className="workout-focus-section order-1 pb-4">{workoutStats}</div>
      )}

      <div
        className="workout-focus-section order-2 space-y-3 border-y border-[#c4d632]/10 py-4"
        style={{ animationDelay: "150ms" }}
      >
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="type-hud-caption">Training rhythm</p>
            <p className="mt-1 text-[11px] text-muted-foreground/50">
              Sessions across the current {periodMode === "rotation" ? "8-day rotation" : "calendar week"}
            </p>
          </div>
          <p className="text-sm font-semibold tabular-nums text-foreground/80">
            {periodValues.reduce((sum, value) => sum + value, 0)}
            <span className="ml-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/45">
              total
            </span>
          </p>
        </div>
        <div className="flex h-[6.25rem] items-end justify-between gap-2">
          {periodValues.map((v, i) => {
            const max = Math.max(...periodValues, 1)
            const h = Math.max(8, Math.round((v / max) * 58))
            const isToday = i === periodDayIndex
            return (
              <div key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                <span className="text-[10px] font-semibold tabular-nums text-muted-foreground/55">
                  {v > 0 ? v : "·"}
                </span>
                <div
                  className="workout-week-bar w-[62%] max-w-[28px] rounded-md"
                  style={{
                    height: h,
                    animationDelay: `${220 + i * 65}ms`,
                    background: isToday
                      ? "linear-gradient(180deg, #e8f07a, #a3b01a)"
                      : "linear-gradient(180deg, #c4d632aa, #65701688)",
                    boxShadow: isToday ? "0 0 18px #c4d6322e" : undefined,
                  }}
                />
                <span
                  className={cn(
                    "type-hud-micro",
                    isToday ? "text-[#c4d632]" : "text-muted-foreground/45",
                  )}
                >
                  {periodLabels[i] ?? ""}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <ProgressionSummaryHero
        variant="hud"
        className="workout-focus-section order-3 border-b border-[#c4d632]/10 py-4"
      />

      <div
        className="workout-focus-section order-4 space-y-2.5 pt-4"
        style={{ animationDelay: "280ms" }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <p className="type-hud-caption">Routines</p>
            <p className="truncate text-[9px] font-medium text-muted-foreground/45">
              {trainingStyleDefinition.label} mode
            </p>
          </div>
          <div className="flex items-center gap-2">
            {templatesStatus === "ready" && visibleTemplates.length > 0 ? (
              <span className="type-hud-micro tabular-nums text-muted-foreground/50">
                {visibleTemplates.length}
              </span>
            ) : null}
            <Link
              href="/workouts?newRoutine=1"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 type-hud-micro text-muted-foreground/80 transition-colors hover:border-[#c4d632]/35 hover:text-[#e8f07a]"
            >
              <Plus className="size-3" aria-hidden />
              New
            </Link>
          </div>
        </div>

        {templatesStatus === "loading" ? (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            Loading routines…
          </p>
        ) : null}
        {templatesStatus === "error" ? (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            Couldn&apos;t load routines.{" "}
            <button
              type="button"
              onClick={() => {
                setTemplatesStatus("loading")
                void apiFetch(`/api/workout-templates?_=${Date.now()}`, { cache: "no-store" })
                  .then((r) => (r.ok ? r.json() : Promise.reject(new Error("failed"))))
                  .then((rows: unknown) => {
                    const list = Array.isArray(rows) ? (rows as HubRoutineTemplate[]) : []
                    setTemplates(list)
                    setTemplatesStatus("ready")
                  })
                  .catch(() => {
                    setTemplates([])
                    setTemplatesStatus("error")
                  })
              }}
              className="text-foreground/75 underline-offset-2 hover:underline hover:text-[#e8f07a]"
            >
              Retry
            </button>
          </p>
        ) : null}
        {templatesStatus === "ready" && visibleTemplates.length === 0 && templates.length === 0 ? (
          <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/55">
            No routines yet — create one above, or use Start training.
          </p>
        ) : null}

        {visibleTemplates.length > 0 ? (
          <div className="grid grid-cols-1 items-stretch border-y border-white/[0.065] sm:grid-cols-2 sm:divide-x sm:divide-white/[0.065]">
            {visibleTemplates.map((tmpl) => {
              const exs = parseHubRoutineExercises(tmpl.exercises)
              const tags = parseHubRoutineTags(tmpl.tags)
              const cover = tmpl.coverImageUrl?.trim()
              const preview = hubRoutinePreview(exs)
              const setCount = trainingStyleDefinition.workingSetTarget != null
                ? exs.length * trainingStyleDefinition.workingSetTarget
                : exs.reduce((sum, exercise) => sum + hubRoutineSetCount(exercise), 0)
              const busy = startingId === tmpl.id
              const isPlanned = plannedToday.some((plan) =>
                plannedWorkoutMatchesTemplate(plan, tmpl, templates),
              )
              return (
                <div
                  key={tmpl.id}
                  data-routine-tile={tmpl.id}
                  className={cn(
                    "group flex min-h-[8.25rem] overflow-hidden border-b border-white/[0.065] bg-transparent transition-colors last:border-b-0 hover:bg-[#c4d632]/[0.025] sm:border-b-0",
                    isPlanned && "bg-[#c4d632]/[0.035] shadow-[inset_3px_0_0_rgba(220,233,92,0.55)]",
                  )}
                >
                  <div className="relative m-3 mr-0 w-[5.75rem] shrink-0 overflow-hidden rounded-xl bg-white/[0.035] sm:w-[6.25rem]">
                    <button
                      type="button"
                      onClick={() => setPreviewId(tmpl.id)}
                      className="absolute inset-0 text-left touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c4d632]/30"
                      aria-label={`Preview ${tmpl.name}`}
                    >
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cover}
                          alt=""
                          className="absolute inset-0 size-full object-cover pointer-events-none transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center bg-gradient-to-br from-white/[0.06] via-transparent to-[#c4d632]/[0.06] pointer-events-none">
                          <Dumbbell
                            className="size-9 text-muted-foreground/20"
                            aria-hidden
                          />
                        </div>
                      )}
                    </button>
                    <div className="absolute left-1.5 top-1.5 z-20">
                      <Link
                        href={`/workouts?editRoutine=${encodeURIComponent(tmpl.id)}`}
                        className="inline-flex rounded-lg border border-white/15 bg-background/55 p-1.5 text-muted-foreground/80 shadow-sm backdrop-blur-md transition-colors hover:border-[#c4d632]/35 hover:bg-background/75 hover:text-[#e8f07a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/30 touch-manipulation"
                        aria-label={`Edit ${tmpl.name}`}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </Link>
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col p-3.5">
                    <button
                      type="button"
                      onClick={() => setPreviewId(tmpl.id)}
                      className="line-clamp-1 min-w-0 text-left text-[15px] font-semibold leading-snug text-foreground/95 touch-manipulation hover:text-[#e8f07a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/30"
                    >
                      {tmpl.name}
                    </button>
                    {isPlanned || tags.length > 0 ? (
                      <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1">
                        {isPlanned ? (
                          <span className="inline-flex max-w-[7rem] truncate rounded-md border border-[#dce95c]/30 bg-[#c4d632]/[0.13] px-1.5 py-0.5 text-[9px] font-semibold text-[#e8f07a]">
                            Planned {isToday ? "today" : "this day"}
                          </span>
                        ) : null}
                        {tags.slice(0, 2).map((tag, index) => (
                          <span
                            key={`${tag}-${index}`}
                            className="inline-flex max-w-[6.5rem] truncate rounded-md border border-[#c4d632]/20 bg-[#c4d632]/[0.08] px-1.5 py-0.5 text-[9px] font-semibold text-[#dce95c]/85"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-2 min-w-0 flex-1">
                      <p
                        className="line-clamp-1 text-[11px] leading-relaxed text-muted-foreground/60"
                        title={exs.map((e) => e.name).join(", ")}
                      >
                        {preview}
                      </p>
                      <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground/40">
                        {exs.length} movement{exs.length === 1 ? "" : "s"} · {setCount} working sets
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={startingId != null}
                      onClick={() => goStartRoutine(tmpl.id)}
                      className={cn(
                        "mt-2 inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2 text-[10px] font-semibold uppercase tracking-[0.12em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/30 disabled:opacity-50 touch-manipulation",
                        isPlanned
                          ? "border-[#dce95c]/30 bg-[#c4d632]/[0.12] text-[#e8f07a] hover:bg-[#c4d632]/[0.18]"
                          : "border-white/10 bg-white/[0.035] text-muted-foreground/85 hover:border-[#c4d632]/35 hover:bg-[#c4d632]/[0.06] hover:text-[#e8f07a]",
                      )}
                    >
                      <Play className="size-3 shrink-0" aria-hidden />
                      {busy ? "…" : isPlanned ? "Start planned" : "Start"}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}
      </div>

      <Dialog open={previewTmpl != null} onOpenChange={(open) => !open && setPreviewId(null)}>
        <DialogContent
          showCloseButton
          className={cn(
            "glass-frost max-w-md gap-0 p-0",
            "[&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3",
          )}
        >
          {previewTmpl ? (
            <div className="max-h-[82dvh] overflow-y-auto overscroll-contain">
              {previewTmpl.coverImageUrl?.trim() ? (
                <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-white/[0.06] bg-muted/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewTmpl.coverImageUrl.trim()}
                    alt=""
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background/80 to-transparent"
                    aria-hidden
                  />
                </div>
              ) : null}
              <div className="space-y-1 px-4 pb-2 pt-4 pr-12">
                <DialogHeader className="space-y-1 text-left">
                  <DialogTitle className="type-hud-title normal-case tracking-[0.08em]">
                    {previewTmpl.name}
                  </DialogTitle>
                  <DialogDescription className="type-hud-caption normal-case tracking-normal text-muted-foreground/65">
                    {previewExs.length} exercise{previewExs.length === 1 ? "" : "s"}
                    {previewTags.length > 0 ? ` · ${previewTags.join(" · ")}` : ""}
                  </DialogDescription>
                </DialogHeader>
              </div>
              <div className="px-4 pb-4">
                {previewExs.length === 0 ? (
                  <p className="type-hud-caption normal-case tracking-normal text-muted-foreground/60">
                    No exercises in this routine.
                  </p>
                ) : (
                  <div className="divide-y divide-white/[0.05] border-y border-white/[0.05]">
                    {previewExs.map((ex, i) => {
                      const sets = hubRoutineSetCount(ex)
                      const reps =
                        Array.isArray(ex.setRows) && ex.setRows[0]?.reps
                          ? String(ex.setRows[0].reps)
                          : ex.targetReps
                            ? String(ex.targetReps)
                            : null
                      const muscles = (ex.primaryMuscles ?? [])
                        .map((m) => m.name)
                        .filter(Boolean)
                        .slice(0, 3)
                      return (
                        <div key={ex.id ?? `${ex.name}-${i}`} className="py-2.5">
                          <p className="text-[13px] font-semibold text-foreground/90">{ex.name}</p>
                          <p className="mt-0.5 type-hud-caption normal-case tracking-normal tabular-nums text-muted-foreground/60">
                            {sets} set{sets === 1 ? "" : "s"}
                            {reps ? ` · ${reps} reps` : ""}
                            {muscles.length > 0 ? ` · ${muscles.join(", ")}` : ""}
                          </p>
                          {ex.notes?.trim() ? (
                            <p className="mt-1 type-hud-micro normal-case tracking-normal text-muted-foreground/50">
                              {ex.notes}
                            </p>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                )}
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    disabled={startingId != null}
                    onClick={() => {
                      setPreviewId(null)
                      goStartRoutine(previewTmpl.id)
                    }}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] type-hud-micro text-muted-foreground/90 transition-colors hover:border-[#c4d632]/35 hover:bg-[#c4d632]/[0.06] hover:text-[#e8f07a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/30 disabled:opacity-50 touch-manipulation"
                  >
                    <Play className="size-3.5" aria-hidden />
                    Start this routine
                  </button>
                  <Link
                    href={`/workouts?editRoutine=${encodeURIComponent(previewTmpl.id)}`}
                    onClick={() => setPreviewId(null)}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] type-hud-micro text-muted-foreground/90 transition-colors hover:border-[#c4d632]/30 hover:text-[#e8f07a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c4d632]/30"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                    Edit routine
                  </Link>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
