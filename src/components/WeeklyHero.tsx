"use client"

import { useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { format } from "date-fns"
import { CommunityPanel } from "@/components/hub/CommunityPanel"
import { ProfilePanel } from "@/components/hub/ProfilePanel"
import { SettingsPanel } from "@/components/hub/SettingsPanel"
import { HabitsPanel } from "@/components/hub/HabitsPanel"
import { HubFoodSection } from "@/components/hub/HubFoodSection"
import { FeedSection, FeedSectionHeader, HubFeedEngine } from "@/components/hub/HubFeed"
import { HeartDetail, SleepDetail, StepsDetail, TrainingDetail } from "@/components/hub/HubFeedDetails"
import { HubCrewPeek, HubGradeHero, HubTodayActivity } from "@/components/hub/HubGradeHero"
import { useCommunityMonth, useVitalsDay, useWeightFeed } from "@/components/hub/useHubFeedData"
import { ProtocolDetail, WeightDetail } from "@/components/hub/HubBodyDetails"
import {
  Flame,
  Footprints,
  Moon,
  RotateCcw,
  ListChecks,
  ChevronRight,
} from "lucide-react"
import { useGridProgress } from "@/components/progress/useGridProgress"
import { DailyWeighIn } from "@/components/DailyWeighIn"
import { StepsActivityBars } from "@/components/hub/StepsActivityBars"
import {
  HubPeptidesExpand,
  HubVitalsExpand,
  HubWeightExpand,
  HubWorkoutsExpand,
  HubBackToOverview,
  type HubExpandedPanel,
} from "@/components/hub/HubExpandPanels"
import { HubSleepFocus } from "@/components/sleep/HubSleepFocus"
import {
  HubPresence,
  HUB_MOTION_MS,
  HUB_SECTION_MOTION_MS,
  readHubMotionRect,
  type HubMotionRect,
  useHubOriginMorph,
} from "@/components/hub/HubMotion"
import { HubRingBay } from "@/components/hub/HubRingBay"
import { PeptideVialGraphic } from "@/components/PeptideVialGraphic"
import { WeekWorkoutGoalRing } from "@/components/WeekWorkoutGoalRing"
import { WaterTracker } from "@/components/WaterTracker"
import { CardioTracker } from "@/components/CardioTracker"
import { useActiveDate, useNoFutureDateScope } from "@/context/DateContext"
import { ProfileHeaderTrigger } from "@/context/ProfileDialogContext"
import { useUser } from "@/context/UserContext"
import { communityDayView } from "@/lib/workouts/plan-day"
import type { NextInjectionInfo } from "@/lib/hub-tile-prefs"
import { PEPTIDE_COLOR } from "@/lib/peptides"
import { cn, glassPanelClass, parseLocalDate } from "@/lib/utils"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { FALLBACK_CALORIE_GOAL_MODE, type CalorieGoalMode } from "@/lib/calorie-goal-mode"
import { isHubSection, type HubSection } from "@/lib/hub-expand-deep-link"

/** Single-letter weekday labels indexed by `Date#getDay()` (Sun–Sat). */
const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const

/** Labels for a rolling last-N window ending on `refDate` (matches `/api/dashboard` last7 order). */
function lastNWeekdayLabels(refDate: Date, length: number): string[] {
  return Array.from({ length }, (_, i) => {
    const day = new Date(refDate)
    day.setDate(refDate.getDate() - (length - 1 - i))
    return WEEKDAY_LETTERS[day.getDay()]
  })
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
  /** Present for steps: 5am→5am tracking-day key for the last7 window end */
  refDay?: string
}

interface DashboardData {
  calories: CategorySummary & { mode?: CalorieGoalMode }
  steps: CategorySummary
  running: CategorySummary
  workouts: CategorySummary
  sleep: CategorySummary
  alcohol: CategorySummary
  bowel: CategorySummary
  peptides?: CategorySummary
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

interface ProgressRingProps {
  value: number
  max: number
  label: string
  unit: string
  color: string
  icon: React.ReactNode
  /** Muted ring; center shows `centerLabel` instead of value (e.g. vacation). */
  disabled?: boolean
  centerLabel?: string
  valueLabel?: string
  onClick?: () => void
  ariaLabel?: string
  /** Stagger index (0–2) for ring pop-in when the overview view changes. */
  animationIndex?: number
  /** Selected / expanded ring — slight scale + brighter wash. */
  selected?: boolean
}

function formatRingValue(value: number): string {
  const rounded = Math.round(value * 10) / 10
  if (rounded >= 1000) {
    return `${(rounded / 1000).toFixed(1)}k`
  }
  return rounded.toFixed(1)
}

function ProgressRing({
  value,
  max,
  label,
  unit,
  color,
  icon,
  disabled,
  centerLabel,
  valueLabel,
  onClick,
  ariaLabel,
  animationIndex = 0,
  selected = false,
}: ProgressRingProps) {
  const radius = 34
  const trackR = 38
  const stroke = 5
  const trackStroke = 2.5
  const circumference = 2 * Math.PI * radius
  const pct = disabled ? 0 : max > 0 ? Math.min(value / max, 1) : 0
  const offset = circumference - pct * circumference
  const strokeColor = disabled ? "oklch(0.32 0.01 250 / 35%)" : color
  const clickable = Boolean(onClick) && !disabled
  const displayValue =
    disabled && centerLabel != null ? centerLabel : valueLabel ?? formatRingValue(value)
  const staggerClass =
    animationIndex === 1 ? "stagger-2" : animationIndex === 2 ? "stagger-3" : "stagger-1"
  const goalLabel =
    max >= 1000
      ? `${(max / 1000).toFixed(max % 1000 === 0 ? 0 : 1)}k`
      : String(max)

  const ringBody = (
    <>
      <div
        className={cn(
          "relative size-[var(--hub-ring-size)] motion-safe:animate-ring-pop motion-reduce:animate-none",
          staggerClass,
          "transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          selected && "scale-[1.06]",
        )}
      >
        {/* Soft steel instrument wash behind the ring */}
        <div
          className="pointer-events-none absolute inset-[12%] rounded-full opacity-80"
          style={{
            background:
              "radial-gradient(circle, oklch(0.36 0.015 250 / 18%) 0%, oklch(0.22 0.01 250 / 10%) 42%, transparent 72%)",
            boxShadow: disabled
              ? undefined
              : selected
                ? `inset 0 0 22px ${color}33, 0 0 28px ${color}22`
                : "inset 0 0 18px oklch(0.28 0.015 250 / 16%)",
          }}
          aria-hidden
        />
        <svg className="relative z-10 h-full w-full -rotate-90" viewBox="0 0 88 88">
          <defs>
            <linearGradient id={`ring-grad-${label}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={color} stopOpacity="1" />
              <stop offset="55%" stopColor={color} stopOpacity="0.85" />
              <stop offset="100%" stopColor={color} stopOpacity="0.55" />
            </linearGradient>
          </defs>
          {/* Outer steel bezel */}
          <circle
            cx="44"
            cy="44"
            r={trackR + 2}
            fill="none"
            stroke="oklch(0.38 0.015 250)"
            strokeWidth="0.6"
            opacity={disabled ? 0.12 : selected ? 0.5 : 0.32}
          />
          <circle
            cx="44"
            cy="44"
            r={trackR}
            fill="none"
            stroke="oklch(0.32 0.01 250)"
            strokeWidth={trackStroke}
            opacity={disabled ? 0.12 : 0.26}
          />
          <circle
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-muted/25"
          />
          <circle
            key={`${label}-${offset.toFixed(2)}`}
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke={disabled ? strokeColor : `url(#ring-grad-${label})`}
            strokeWidth={stroke}
            strokeLinecap="butt"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="hub-progress-ring-arc motion-reduce:animate-none"
            style={
              disabled
                ? undefined
                : {
                    filter: `drop-shadow(0 0 10px ${color}55)`,
                    // @ts-expect-error CSS custom properties
                    "--ring-circumference": circumference,
                    "--ring-offset": offset,
                  }
            }
          />
          {!disabled &&
            Array.from({ length: 12 }, (_, i) => {
              const deg = i * 30
              const major = i % 3 === 0
              return (
                <line
                  key={deg}
                  x1="44"
                  y1={major ? 2.5 : 4}
                  x2="44"
                  y2={major ? 7 : 6}
                  stroke="oklch(0.40 0.015 250)"
                  strokeWidth={major ? 1 : 0.55}
                  opacity={major ? 0.42 : 0.22}
                  transform={`rotate(${deg} 44 44)`}
                />
              )
            })}
        </svg>
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center">
          <span
            className={cn(
              disabled ? "opacity-40" : undefined,
              "motion-safe:animate-scale-in motion-reduce:animate-none",
            )}
            style={disabled ? undefined : { filter: `drop-shadow(0 0 6px ${color}66)` }}
          >
            {icon}
          </span>
          <span
            key={displayValue}
            className={cn(
              "type-hud-stat mt-0.5 motion-safe:animate-count-up motion-reduce:animate-none",
              disabled && "tabular-nums text-muted-foreground/50",
            )}
          >
            {displayValue}
          </span>
        </div>
      </div>
      <div className="text-center">
        <p className={cn("type-hud-label", disabled && "text-muted-foreground/55")}>{label}</p>
        <p className={cn("type-hud-caption", disabled && "text-muted-foreground/40")}>
          {disabled ? "Vacation" : `/ ${goalLabel} ${unit}`}
        </p>
      </div>
    </>
  )

  if (clickable) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? `Expand ${label.toLowerCase()}`}
        aria-expanded={selected}
        className={cn(
          "group flex flex-col items-center gap-1.5 rounded-xl px-1 py-0.5 touch-manipulation transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-300 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          selected && "scale-[1.02]",
        )}
      >
        {ringBody}
      </button>
    )
  }

  return <div className="flex flex-col items-center gap-1.5">{ringBody}</div>
}

interface WeeklyHeroProps {
  data: DashboardData
  loading: boolean
  /** Hub day is in vacation — hide calories ring from scoring and show paused UI. */
  vacationBlocksCalories?: boolean
  /** Controlled expansion from HubDashboard (fades SYSTEMS when set). */
  expanded?: HubExpandedPanel | null
  onExpandedChange?: (panel: HubExpandedPanel | null) => void
  /**
   * Collapsed overview: fill remaining hub column height on mobile and
   * distribute instrument sections (no default page scroll).
   */
  fillViewport?: boolean
  /** GRID progression overlay that replaced the today/week toggle. */
  /** Per-profile feature flag. Disabled hides all peptide / protocol surfaces. */
  protocolEnabled?: boolean
  /** Peptides / workouts summary for the protocol/training instrument rail + expand panels. */
  peptideSummary?: {
    lastDoseMg: number | null
    lastInjectedAt: string | null
    nextInjection: NextInjectionInfo | null
    todayMg: number
    intervalDays: number
    recentEntries: Array<{
      id?: string
      injectedAt: string
      doseMg: number
      injectionSite?: string
      compound?: string
    }>
    lastSiteUsed?: string | null
    /** Distinct Monday-start weeks with ≥1 dose. */
    dosedWeekCount?: number
    hungerLogs?: Array<{ date: string; hungerLevel: number }>
  }
  workoutSummary?: {
    periodCount: number
    periodGoal: number
    periodMode: "rotation" | "calendar"
    periodValues: number[]
    periodLabels: string[]
    periodDayIndex: number
    periodDayNumber: number
    periodPhaseLabel: string
    periodStartDate: string
    periodEndDate: string
    nextPeriodStartDate: string
    todayCount: number
    plannedToday: Array<{ id: string; name: string; exercises: string }>
    recoveryScore: number | null
  }
}

function FadeSection({
  show,
  children,
  className,
}: {
  show: boolean
  children: React.ReactNode
  className?: string
}) {
  if (!show) return null
  return (
    <div className={className}>
      {children}
    </div>
  )
}

function FocusDialReadouts({
  panel,
  left,
  right,
}: {
  panel: "calories" | "steps" | "sleep" | null
  left: { label: string; value: string; detail: string }
  right: { label: string; value: string; detail: string }
}) {
  if (panel == null) return null

  return (
    <div
      key={panel}
      className="pointer-events-none absolute inset-x-0 top-0 z-20 grid h-[var(--hub-ring-size)] grid-cols-[1fr_var(--hub-ring-size)_1fr] gap-2 lg:h-[124px] lg:grid-cols-[1fr_124px_1fr]"
      aria-hidden
    >
      <div className="flex min-w-0 items-center justify-end pr-1.5 text-right motion-safe:animate-fade-up motion-reduce:animate-none sm:pr-3">
        <div className="min-w-0 border-r border-white/[0.07] pr-2.5 sm:pr-4">
          <p className="type-hud-micro truncate">{left.label}</p>
          <p className="mt-1 truncate text-base font-semibold tabular-nums tracking-tight text-foreground/90 sm:text-lg">
            {left.value}
          </p>
          <p className="mt-0.5 truncate text-[9px] text-muted-foreground/45 sm:text-[10px]">
            {left.detail}
          </p>
        </div>
      </div>
      <div />
      <div className="flex min-w-0 items-center justify-start pl-1.5 text-left motion-safe:animate-fade-up motion-reduce:animate-none sm:pl-3">
        <div className="min-w-0 border-l border-white/[0.07] pl-2.5 sm:pl-4">
          <p className="type-hud-micro truncate">{right.label}</p>
          <p className="mt-1 truncate text-base font-semibold tabular-nums tracking-tight text-foreground/90 sm:text-lg">
            {right.value}
          </p>
          <p className="mt-0.5 truncate text-[9px] text-muted-foreground/45 sm:text-[10px]">
            {right.detail}
          </p>
        </div>
      </div>
    </div>
  )
}

type ProtocolMotionOrigin = {
  panel: "peptides" | "workouts"
  rect: HubMotionRect
}

function ProtocolGlyphMorph({
  origin,
  motionKey,
  captureRef,
  children,
}: {
  origin: HubMotionRect | null
  motionKey: string
  captureRef: { current: HTMLDivElement | null }
  children: React.ReactNode
}) {
  const morphRef = useHubOriginMorph<HTMLDivElement>(origin, motionKey, {
    durationMs: HUB_SECTION_MOTION_MS,
  })

  return (
    <div
      ref={(node) => {
        morphRef.current = node
        captureRef.current = node
      }}
      className="flex size-full items-center justify-center will-change-transform"
    >
      {children}
    </div>
  )
}

export function WeeklyHero({
  data,
  loading,
  vacationBlocksCalories = false,
  expanded: expandedProp,
  onExpandedChange,
  fillViewport = false,
  protocolEnabled = false,
  peptideSummary,
  workoutSummary,
}: WeeklyHeroProps) {
  const { activeDate, isToday, goToday } = useActiveDate()
  const { snapshot: progressSnapshot, loading: progressLoading } = useGridProgress()
  const [expandedLocal, setExpandedLocal] = useState<HubExpandedPanel | null>(null)
  const [protocolMotionOrigin, setProtocolMotionOrigin] =
    useState<ProtocolMotionOrigin | null>(null)
  const peptideRailGlyphRef = useRef<HTMLDivElement>(null)
  const workoutRailGlyphRef = useRef<HTMLDivElement>(null)
  const protocolFocusGlyphRef = useRef<HTMLDivElement>(null)
  const expanded = expandedProp !== undefined ? expandedProp : expandedLocal
  const setExpanded = (panel: HubExpandedPanel | null) => {
    onExpandedChange?.(panel)
    if (expandedProp === undefined) setExpandedLocal(panel)
  }
  const toggleExpand = (panel: HubExpandedPanel) => {
    if (panel === "peptides" && !protocolEnabled) return
    const closing = expanded === panel
    if (panel === "peptides" || panel === "workouts") {
      const source = closing
        ? protocolFocusGlyphRef.current
        : panel === "peptides"
          ? peptideRailGlyphRef.current
          : workoutRailGlyphRef.current
      const rect = readHubMotionRect(source)
      setProtocolMotionOrigin(rect ? { panel, rect } : null)
    } else {
      setProtocolMotionOrigin(null)
    }
    setExpanded(closing ? null : panel)
  }

  const [settingsFromProfile, setSettingsFromProfile] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const feedRef = useRef<HTMLDivElement>(null)

  // Feed data lives here, above the sections, so it survives expand/collapse.
  const { user } = useUser()
  const community = useCommunityMonth(activeDate.slice(0, 7), user?.id)
  const vitals = useVitalsDay(activeDate, user?.id)
  const gradeHero = {
    snapshot: progressSnapshot,
    community: community.data,
    suggestion: community.suggestion,
  }
  /** A future day is selected in the grade calendar: the hero becomes the planner. */
  const planningDay = communityDayView(activeDate, new Date(), community.data?.viewerTimeZone).planning
  const weightFeed = useWeightFeed(user?.id)
  const openCommunity = () => switchSection("community")
  /** "See all" in Today's activity: the crew list is grown in place. */
  const [crewOpen, setCrewOpen] = useState(false)
  const crewFeed = { ...gradeHero, onOpenCommunity: openCommunity, crewOpen, onCrewOpenChange: setCrewOpen }

  function switchSection(panel: HubSection | null) {
    if (panel === expanded) return
    const update = () => {
      setSettingsFromProfile(panel === "settings" && expanded === "profile")
      setExpanded(panel)
    }
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      update()
      return
    }
    document.startViewTransition(() => flushSync(update))
  }

  const returnToOverview = () => {
    if (isHubSection(expanded)) {
      switchSection(expanded === "settings" && settingsFromProfile ? "profile" : null)
      return
    }
    if (expanded === "peptides" || expanded === "workouts") {
      const rect = readHubMotionRect(protocolFocusGlyphRef.current)
      setProtocolMotionOrigin(rect ? { panel: expanded, rect } : null)
    } else {
      setProtocolMotionOrigin(null)
    }
    setExpanded(null)
  }

  const refDate = parseLocalDate(activeDate)

  // The workouts panel is a no-future screen: no scrubbing past today, and
  // leaving it returns the viewed date to today.
  useNoFutureDateScope(expanded === "workouts")

  // Collapse when the active day changes. The workouts panel stays open so the
  // user can scrub back to backfill a missed day (and so the entry clamp from a
  // planned-ahead date doesn't immediately close it).
  useLayoutEffect(() => {
    if (isHubSection(expanded) || expanded === "workouts") return
    setProtocolMotionOrigin(null)
    setExpanded(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only reset on date change
  }, [activeDate])

  useLayoutEffect(() => {
    if (isHubSection(expanded) && bodyRef.current) {
      bodyRef.current.scrollTop = 0
    }
  }, [expanded])

  const calGoal = data.calories.goal ?? TRACKING_TARGET_DEFAULTS.calories
  const stepsGoal = data.steps.goal ?? TRACKING_TARGET_DEFAULTS.steps
  const sleepGoal = data.sleep.goal ?? TRACKING_TARGET_DEFAULTS.sleep
  const caloriePct = calGoal > 0 ? Math.round((data.calories.todayValue / calGoal) * 100) : 0
  const calorieRemaining = Math.max(0, calGoal - data.calories.todayValue)
  const stepRemaining = Math.max(0, stepsGoal - data.steps.todayValue)
  const loggedSleepDays = data.sleep.last7.filter((value) => value > 0)
  const sleepWeekAvg = loggedSleepDays.length
    ? loggedSleepDays.reduce((sum, value) => sum + value, 0) / loggedSleepDays.length
    : 0
  const sleepGoalDays = data.sleep.last7.filter((value) => value >= sleepGoal).length

  const calValue = data.calories.todayValue
  const stepsValue = data.steps.todayValue
  const sleepValue = data.sleep.todayValue
  const readinessValue = data.readiness?.todayValue ?? null
  const hrvMs = data.readiness?.hrvMs ?? null
  const restingHeartRate = data.readiness?.restingHeartRate ?? null

  const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
  const dayLabel = `${monthNames[refDate.getMonth()]} ${refDate.getDate()}`

  const dayLabels = lastNWeekdayLabels(refDate, data.steps.last7.length)
  const stepsLabelRef = data.steps.refDay
    ? parseLocalDate(data.steps.refDay)
    : refDate
  const stepsDayLabels = lastNWeekdayLabels(stepsLabelRef, data.steps.last7.length)

  // Ring bay owns center-morph for calories/steps/sleep (see HubRingBay + hub-expand-motion rule).
  const expandedRing =
    expanded === "calories" || expanded === "steps" || expanded === "sleep"
      ? expanded
      : null
  const protocolFocused = (protocolEnabled && expanded === "peptides") || expanded === "workouts"
  const weightFocused = expanded === "weight"
  const showRings = expanded == null || expandedRing != null || protocolFocused
  const showWeighIn = expanded == null || weightFocused
  const showProtocolRail = expanded == null
  const peptideNext = peptideSummary?.nextInjection ?? null
  let peptideCue = "Log first shot"
  if (peptideNext) {
    if (peptideNext.overdue) peptideCue = `${Math.abs(peptideNext.daysUntil)}d overdue`
    else if (peptideNext.dueToday) peptideCue = "Due today"
    else if (peptideNext.daysUntil === 1) peptideCue = "Next · tomorrow"
    else peptideCue = `${peptideNext.daysUntil}d until next`
  }

  const periodWo = workoutSummary?.periodCount ?? 0
  const workoutGoal = workoutSummary?.periodGoal ?? 3
  const workoutPeriodLabel = workoutSummary?.periodMode === "rotation" ? "this rotation" : "this week"
  const woMet = periodWo >= workoutGoal
  const primaryPlan = workoutSummary?.plannedToday[0] ?? null
  const workoutCue = primaryPlan
    ? primaryPlan.name
    : woMet
      ? "Goal met"
      : periodWo === 0
        ? "Not yet"
        : `${periodWo}/${workoutGoal} ${workoutPeriodLabel}`

  return (
    <div
      className={cn(
        glassPanelClass,
        // Keep mobile padding stable across overview/expand so the card top
        // does not shift when fillViewport turns off.
        // Always clip to the rounded frame; expand panels scroll inside the
        // body below so card edges stay visible.
        // flex-1 (not h-full %) so the card always consumes the shell height —
        // percentage heights can stay short until a scroll reflow on mobile.
        "flex min-h-0 flex-col !overflow-clip !rounded-[1.35rem] border border-white/[0.09] p-4 transition-opacity duration-700 max-sm:!rounded-b-[2.65rem] max-lg:px-3 max-lg:pt-3 max-lg:pb-[max(1rem,env(safe-area-inset-bottom,0px))] lg:p-5",
        fillViewport && "min-h-0 flex-1",
        loading ? "opacity-50" : "opacity-100",
      )}
    >
      {/* Full-card HUD wash — one continuous dark steel → near-black fade */}
      <div
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        aria-hidden
        style={{
          background:
            "linear-gradient(180deg, oklch(0.20 0.01 250 / 10%) 0rem, oklch(0.14 0.008 250 / 14%) 20rem, oklch(0.08 0.005 250 / 22%) 38rem, oklch(0.08 0.005 250 / 22%) 100%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.10]"
        aria-hidden
        style={{
          backgroundImage:
            "linear-gradient(to right, oklch(0.30 0.01 250 / 18%) 1px, transparent 1px), linear-gradient(to bottom, oklch(0.30 0.01 250 / 12%) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          maskImage: "linear-gradient(180deg, black 0%, transparent 62%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/14 to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-70"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 75% 34% at 50% -5%, oklch(0.72 0.02 250 / 10%), transparent 68%), radial-gradient(ellipse 45% 30% at 100% 100%, oklch(0.45 0.04 220 / 7%), transparent 72%)",
          boxShadow:
            "inset 0 1px 0 oklch(1 0 0 / 7%), inset 0 -1px 0 oklch(0 0 0 / 45%)",
        }}
      />

      {/* The hub owns the app chrome on the home route. */}
      <div className="relative z-20 mb-[var(--hub-section-gap)] shrink-0 border-b border-white/[0.07] pb-2 sm:pb-2.5">
        <div className="flex min-w-0 items-center gap-2 px-0.5 max-[429px]:gap-1.5 sm:gap-3 sm:px-1">
          {/* The wordmark steps down with the screen so the section buttons
              always have room: 18px, 16px under 430, 15px under 350. */}
          <h1 className="font-kelly-slab min-w-0 shrink-0 text-lg font-semibold leading-none tracking-[-0.03em] max-[429px]:text-base max-[349px]:text-[15px] sm:text-xl">
            <span className="text-gradient-glass title-underline-accent block truncate">THEGRID</span>
          </h1>
          {/* Section shortcut where the legacy date nav was. Community has no
              button here: the grade, calendar and crew lead the overview itself
              ("See all" opens the full Community panel). */}
          <nav aria-label="Hub sections" className="flex min-w-0 flex-1 items-center justify-end gap-1.5 max-[429px]:gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => switchSection("habits")}
              aria-pressed={expanded === "habits"}
              className={cn(
                "ui-press inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-xl border border-amber-300/20 bg-amber-300/10 px-2.5 text-xs font-semibold text-amber-200 hover:border-amber-300/35 hover:bg-amber-300/[0.16] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 max-[429px]:gap-1 max-[429px]:px-2 max-[349px]:px-1.5 max-[349px]:text-[11px] sm:px-3 sm:text-[13px]",
                expanded === "habits" && "border-amber-300/40 bg-amber-300/[0.18]",
              )}
            >
              <ListChecks className="size-4 shrink-0 max-[429px]:size-3.5 max-[389px]:hidden" aria-hidden />
              <span className="truncate">Habits</span>
            </button>
          </nav>
          <ProfileHeaderTrigger className="!mt-0 min-h-9 min-w-9" onOpen={() => switchSection("profile")} />
        </div>
      </div>

      {/* Header — same h-7 slot; overview title ↔ back chrome crossfade (no push-down).
          Stays outside the scroll body so the card frame (and back control) remain pinned. */}
      <div
        className={cn(
          "relative mb-[var(--hub-section-gap)] flex h-7 shrink-0 items-center",
          expanded != null ? "z-20" : "z-10",
        )}
      >
        <div
          className={cn(
            "absolute inset-0 flex items-center justify-between gap-2 transition-[opacity,transform] duration-600 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
            expanded != null
              ? "pointer-events-none translate-y-0.5 opacity-0"
              : "translate-y-0 opacity-100",
          )}
          aria-hidden={expanded != null}
        >
          <div className="flex min-w-0 items-center gap-2">
            <div className="status-dot shrink-0 max-[359px]:hidden" />
            <h2
              className="type-hud-title whitespace-nowrap max-[429px]:tracking-[0.12em] motion-safe:animate-fade-up motion-reduce:animate-none"
            >
              {/* Below 400px the row cannot hold the full title beside the
                  section links; keep the full name for assistive tech. */}
              <span className="max-[399px]:sr-only">Daily </span>Overview
            </h2>
          </div>
          {/* Only surfaces when the Community calendar moved the hub off today. */}
          {!isToday && (
            <button
              type="button"
              onClick={goToday}
              tabIndex={expanded != null ? -1 : undefined}
              aria-label={`Viewing ${format(refDate, "EEEE, MMMM d")}. Back to today`}
              className="ui-press inline-flex min-h-7 shrink-0 items-center gap-1 rounded-lg border border-primary/25 bg-primary/10 px-2 text-[11px] font-semibold text-primary hover:border-primary/40 hover:bg-primary/[0.16] focus-visible:outline-2 focus-visible:outline-primary"
            >
              {dayLabel}
              <RotateCcw className="size-3" aria-hidden />
            </button>
          )}
        </div>

        <div
          className={cn(
            "absolute inset-0 flex items-center transition-[opacity,transform] duration-600 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none",
            expanded != null
              ? "translate-y-0 opacity-100"
              : "pointer-events-none -translate-y-0.5 opacity-0",
          )}
          aria-hidden={expanded == null}
        >
          <HubBackToOverview onBack={returnToOverview} label={expanded === "settings" && settingsFromProfile ? "Profile" : "Overview"} />
        </div>
      </div>

      <div
        ref={bodyRef}
        className={cn(
          "hub-feed-scroller relative z-10 [view-transition-name:hub-content]",
          fillViewport && "min-h-0 flex-1",
          (expanded === "community" || (fillViewport && expanded == null)) && "flex flex-col",
          // The overview scrolls too: on short phones (≈320–360px wide, <700px
          // tall) the stack is taller than the card, and clipping it here cut the
          // training rail, weigh-in and Crew Board off the bottom with no way to
          // reach them. When everything fits there is simply nothing to scroll.
          fillViewport && expanded !== "community" &&
            "overflow-x-hidden overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:size-0",
          fillViewport && expanded === "community" && "overflow-hidden",
          fillViewport && expanded != null && "-mx-3 px-3 lg:-mx-5 lg:px-5",
        )}
      >
        {isHubSection(expanded) && (
          <HubPresence key={expanded} open durationMs={HUB_SECTION_MOTION_MS} className={expanded === "community" ? "flex min-h-0 flex-1 flex-col" : "pb-4 motion-safe:animate-fade-up"}>
            {expanded === "community" && <CommunityPanel />}
            {expanded === "profile" && <ProfilePanel snapshot={progressSnapshot} loading={progressLoading} openSettings={() => switchSection("settings")} />}
            {expanded === "settings" && <SettingsPanel />}
            {expanded === "habits" && <HabitsPanel />}
          </HubPresence>
        )}
        {/* The overview is a feed: sections stack from the top, and each one's
            charts grow as it scrolls into the middle of the screen (HubFeedEngine).
            Expanding a panel reuses the same elements, so the ring / steps morphs
            still run on the one mounted instance. */}
        <div
          ref={feedRef}
          hidden={isHubSection(expanded)}
          className={cn(
            "relative motion-safe:animate-fade-up motion-reduce:animate-none",
            (protocolFocused || weightFocused || expanded === "vitals")
              ? "space-y-0"
              : fillViewport && expanded == null
              ? // grow to fill the card when the stack fits; never shrink below
                // its content, so the body above scrolls instead of clipping.
                "flex flex-[1_0_auto] flex-col gap-9 pb-6 space-y-0 sm:gap-10"
              : "space-y-4",
          )}
        >
        {/* Must stay the first child: it settles section sizes and scroll
            position before the siblings below measure their morphs. */}
        <HubFeedEngine scrollerRef={bodyRef} feedRef={feedRef} active={expanded == null} />

        {/* The grade leads: today's grade, what lifts it, and the grade calendar. */}
        <FeedSection show={expanded == null} label="Daily grade" className="shrink-0">
          <HubGradeHero {...gradeHero} />
        </FeedSection>

        <FeedSection
          show={expanded == null && !planningDay}
          label="Today’s activity"
          className="shrink-0"
          detail={<HubCrewPeek {...crewFeed} />}
          detailClassName="!pt-2"
        >
          <HubTodayActivity {...crewFeed} />
        </FeedSection>

        {/* Rings — HubRingBay owns center-morph (see hub-expand-motion rule).
            Always mounted: the rings must never remount. */}
        <FeedSection
          label="Calories, steps and sleep"
          className={fillViewport ? "max-lg:shrink-0" : undefined}
          staticClassName="relative"
        >
          <FadeSection show={showRings} className={fillViewport ? "shrink-0" : undefined}>
            <div className="relative">
              <div
                className={cn(
                  "transition-[opacity,transform] duration-[900ms] ease-[cubic-bezier(0.4,0,0.2,1)]",
                  protocolFocused
                    ? "pointer-events-none translate-y-1 scale-[0.985] opacity-0"
                    : "translate-y-0 scale-100 opacity-100",
                )}
                aria-hidden={protocolFocused}
              >
              <HubRingBay
              expanded={expandedRing}
              calories={
                <ProgressRing
                  value={calValue}
                  max={calGoal}
                  label="Calories"
                  unit="cal"
                  color="#ef4444"
                  icon={<Flame className="h-4 w-4 text-[#ef4444]" />}
                  disabled={vacationBlocksCalories}
                  centerLabel="—"
                  onClick={() => toggleExpand("calories")}
                  ariaLabel={
                    expanded === "calories" ? "Collapse calories" : "Expand calories"
                  }
                  animationIndex={0}
                  selected={expanded === "calories"}
                />
              }
              steps={
                <ProgressRing
                  value={stepsValue}
                  max={stepsGoal}
                  label="Steps"
                  unit="steps"
                  color="#22c55e"
                  icon={<Footprints className="h-4 w-4 text-[#22c55e]" />}
                  onClick={() => toggleExpand("steps")}
                  ariaLabel={expanded === "steps" ? "Collapse steps" : "Expand steps"}
                  animationIndex={1}
                  selected={expanded === "steps"}
                />
              }
              sleep={
                <ProgressRing
                  value={sleepValue}
                  max={sleepGoal}
                  label="Sleep"
                  unit="hrs"
                  color="#6366f1"
                  icon={<Moon className="h-4 w-4 text-[#6366f1]" />}
                  onClick={() => toggleExpand("sleep")}
                  ariaLabel={expanded === "sleep" ? "Collapse sleep" : "Expand sleep"}
                  animationIndex={2}
                  selected={expanded === "sleep"}
                />
              }
            />
            <FocusDialReadouts
              panel={expandedRing}
              left={
                expandedRing === "calories"
                  ? {
                      label: "Eaten",
                      value: data.calories.todayValue.toLocaleString(),
                      detail: `${caloriePct}% of target`,
                    }
                  : expandedRing === "steps"
                    ? {
                        label: "Today",
                        value: Math.round(data.steps.todayValue).toLocaleString(),
                        detail: `${Math.round((data.steps.todayValue / Math.max(stepsGoal, 1)) * 100)}% of goal`,
                      }
                    : {
                        label: "Last sleep",
                        value: `${data.sleep.todayValue.toFixed(1)}h`,
                        detail: `${sleepGoal}h target`,
                      }
              }
              right={
                expandedRing === "calories"
                  ? {
                      label: "Remaining",
                      value: calorieRemaining.toLocaleString(),
                      detail: `${calGoal.toLocaleString()} cal goal`,
                    }
                  : expandedRing === "steps"
                    ? {
                        label: stepRemaining > 0 ? "Remaining" : "Goal",
                        value: stepRemaining > 0 ? stepRemaining.toLocaleString() : "Met",
                        detail: `${stepsGoal.toLocaleString()} step goal`,
                      }
                    : {
                        label: "7-day avg",
                        value: `${sleepWeekAvg.toFixed(1)}h`,
                        detail: `${sleepGoalDays}/7 goal nights`,
                      }
              }
              />
              </div>

            <button
              type="button"
              onClick={returnToOverview}
              aria-label={expanded === "peptides" ? "Collapse peptides" : "Collapse workouts"}
              aria-hidden={!protocolFocused}
              tabIndex={protocolFocused ? undefined : -1}
              className={cn(
                // Top-align like HubRingBay rings (not items-center) so the dial
                // sits under Overview with the same gap as calories/steps/sleep.
                "absolute inset-x-0 top-0 z-20 grid h-[calc(var(--hub-ring-size)+3rem)] grid-cols-[1fr_var(--hub-ring-size)_1fr] items-start gap-2 px-1 transition-[opacity,transform] duration-[620ms] ease-[cubic-bezier(0.22,0.7,0.18,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/20 sm:px-2 lg:grid-cols-[1fr_124px_1fr]",
                protocolFocused
                  ? "translate-y-0 scale-100 opacity-100"
                  : "pointer-events-none -translate-y-1 scale-[0.985] opacity-0",
              )}
            >
              <div className="flex min-w-0 items-start justify-end pt-1 pr-1.5 text-right sm:pt-1.5 sm:pr-3">
                <div className="min-w-0 border-r border-white/[0.07] pr-2.5 sm:pr-4">
                  <p className="type-hud-micro">
                    {expanded === "peptides"
                      ? "Last dose"
                      : workoutSummary?.periodMode === "rotation"
                        ? "This rotation"
                        : "This week"}
                  </p>
                  <p className="mt-1 truncate text-base font-semibold tabular-nums text-foreground/90 sm:text-lg">
                    {expanded === "peptides"
                      ? peptideSummary?.lastDoseMg != null
                        ? `${peptideSummary.lastDoseMg} mg`
                        : "—"
                      : `${periodWo}/${workoutGoal}`}
                  </p>
                  <p className="mt-0.5 truncate text-[9px] text-muted-foreground/45 sm:text-[10px]">
                    {expanded === "peptides"
                      ? peptideSummary?.todayMg
                        ? `${peptideSummary.todayMg} mg today`
                        : "No dose today"
                      : workoutSummary?.todayCount
                        ? `${workoutSummary.todayCount} today`
                        : primaryPlan
                          ? `${primaryPlan.name} planned`
                          : "No session today"}
                  </p>
                </div>
              </div>

              <div className="flex size-[var(--hub-ring-size)] items-center justify-center lg:h-[124px] lg:w-[124px]">
                <ProtocolGlyphMorph
                  origin={
                    protocolFocused && protocolMotionOrigin?.panel === expanded
                      ? protocolMotionOrigin.rect
                      : null
                  }
                  motionKey={`focus-${expanded ?? "none"}`}
                  captureRef={protocolFocusGlyphRef}
                >
                  {expanded === "peptides" ? (
                    <PeptideVialGraphic
                      color={PEPTIDE_COLOR}
                      doseMg={peptideSummary?.lastDoseMg ?? null}
                      size="md"
                      className="shrink-0"
                    />
                  ) : (
                    <WeekWorkoutGoalRing
                      count={periodWo}
                      goal={workoutGoal}
                      size="md"
                      color="#c4d632"
                      className="shrink-0"
                    />
                  )}
                </ProtocolGlyphMorph>
              </div>

              <div className="flex min-w-0 items-start justify-start pt-1 pl-1.5 text-left sm:pt-1.5 sm:pl-3">
                <div className="min-w-0 border-l border-white/[0.07] pl-2.5 sm:pl-4">
                  <p className="type-hud-micro">
                    {expanded === "peptides" ? "Next" : "Recovery"}
                  </p>
                  <p
                    className={cn(
                      "mt-1 truncate text-base font-semibold tabular-nums text-foreground/90 sm:text-lg",
                      expanded === "peptides" && peptideNext?.overdue && "text-negative",
                    )}
                  >
                    {expanded === "peptides"
                      ? peptideNext?.overdue
                        ? `${Math.abs(peptideNext.daysUntil)}d late`
                        : peptideNext?.dueToday
                          ? "Today"
                          : peptideNext
                            ? `${peptideNext.daysUntil}d`
                            : "—"
                      : workoutSummary?.recoveryScore != null
                        ? `${workoutSummary.recoveryScore}/10`
                        : "—"}
                  </p>
                  <p className="mt-0.5 truncate text-[9px] text-muted-foreground/45 sm:text-[10px]">
                    {expanded === "peptides"
                      ? `Every ${peptideSummary?.intervalDays ?? 7} days`
                      : woMet
                        ? workoutSummary?.periodMode === "rotation" ? "Rotation goal met" : "Weekly goal met"
                        : `${Math.max(0, workoutGoal - periodWo)} to goal`}
                  </p>
                </div>
              </div>
              </button>
            </div>
          </FadeSection>

        </FeedSection>

        {/* Food: a collapsed Morning / Afternoon / Evening row that the full
            timeline grows out of. The same instance is the focused calories
            panel's body (pinned open there), so tapping the ring reloads nothing. */}
        <HubFoodSection
          show={expanded == null || expanded === "calories"}
          pinned={expanded === "calories"}
          consumed={data.calories.todayValue}
          target={calGoal}
          mode={data.calories.mode ?? FALLBACK_CALORIE_GOAL_MODE}
          vacationBlocked={vacationBlocksCalories}
          onOpen={() => toggleExpand("calories")}
          className="shrink-0"
        />
        <HubPresence
          open={protocolEnabled && expanded === "peptides"}
          durationMs={1000}
        >
          <div className="pt-3">
            <HubPeptidesExpand
              lastDoseMg={peptideSummary?.lastDoseMg ?? null}
              lastInjectedAt={peptideSummary?.lastInjectedAt ?? null}
              nextInjection={peptideNext}
              todayMg={peptideSummary?.todayMg ?? 0}
              intervalDays={peptideSummary?.intervalDays ?? 7}
              recentEntries={peptideSummary?.recentEntries ?? []}
              lastSiteUsed={peptideSummary?.lastSiteUsed ?? null}
              dosedWeekCount={peptideSummary?.dosedWeekCount ?? 0}
              hungerLogs={peptideSummary?.hungerLogs ?? []}
              hideHero
            />
          </div>
        </HubPresence>

        <HubPresence
          open={expanded === "workouts"}
          durationMs={1000}
        >
          <div className="pt-3">
            <HubWorkoutsExpand
              periodCount={periodWo}
              periodGoal={workoutGoal}
              periodMode={workoutSummary?.periodMode ?? "calendar"}
              todayCount={workoutSummary?.todayCount ?? data.workouts.todayValue}
              periodValues={workoutSummary?.periodValues ?? data.workouts.last7}
              periodLabels={workoutSummary?.periodLabels ?? dayLabels}
              periodDayIndex={workoutSummary?.periodDayIndex ?? 6}
              plannedToday={workoutSummary?.plannedToday ?? []}
              hideHero
            />
          </div>
        </HubPresence>

        {/* Training: the workout ring and today's plan head their own area, and
            the week's sessions grow out below. (Protocol has its own area further
            down; the two used to share one row.) */}
        <FeedSection
          show={showProtocolRail}
          label="Training"
          className={fillViewport ? "shrink-0" : undefined}
          detail={
            <TrainingDetail
              values={workoutSummary?.periodValues ?? data.workouts.last7}
              labels={workoutSummary?.periodLabels ?? dayLabels}
              dayIndex={workoutSummary?.periodDayIndex ?? 6}
              count={periodWo}
              goal={workoutGoal}
              rotation={workoutSummary?.periodMode === "rotation"}
              planned={workoutSummary?.plannedToday ?? []}
              onOpen={() => toggleExpand("workouts")}
            />
          }
        >
          <button
            type="button"
            onClick={() => toggleExpand("workouts")}
            aria-label={primaryPlan ? `Expand workouts, ${primaryPlan.name} planned` : "Expand workouts"}
            aria-expanded={false}
            className="ui-press group relative z-10 flex w-full min-w-0 items-center gap-3 rounded-2xl px-1 py-1 text-left touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 hover:bg-white/[0.03] focus-visible:outline-primary"
          >
            <span className="pointer-events-none size-[var(--hub-protocol-glyph)] shrink-0">
              <ProtocolGlyphMorph
                origin={
                  expanded == null && protocolMotionOrigin?.panel === "workouts"
                    ? protocolMotionOrigin.rect
                    : null
                }
                motionKey="rail-workouts"
                captureRef={workoutRailGlyphRef}
              >
                <WeekWorkoutGoalRing
                  count={periodWo}
                  goal={workoutGoal}
                  size="md"
                  color="#c4d632"
                  className="shrink-0"
                />
              </ProtocolGlyphMorph>
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  "type-hud-micro flex items-center gap-1.5",
                  primaryPlan ? "font-semibold text-[#dce95c]" : "text-muted-foreground/70",
                )}
              >
                {primaryPlan && (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-[#c4d632] shadow-[0_0_7px_#c4d632]"
                    aria-hidden
                  />
                )}
                {primaryPlan ? `Planned ${isToday ? "today" : "this day"}` : "Training"}
              </span>
              <span
                className="mt-0.5 line-clamp-2 block break-words text-base font-semibold leading-tight text-foreground/90 sm:text-lg"
                style={woMet ? { color: "#c4d632" } : undefined}
              >
                {workoutCue}
              </span>
              <span className="mt-1 block truncate text-[11px] tabular-nums text-muted-foreground/75">
                {primaryPlan
                  ? `${periodWo}/${workoutGoal} ${workoutPeriodLabel}`
                  : workoutSummary?.periodMode === "rotation"
                    ? `Day ${workoutSummary.periodDayNumber} · ${workoutSummary.periodPhaseLabel}`
                    : workoutSummary?.recoveryScore != null
                      ? `Recovery ${workoutSummary.recoveryScore}/10`
                      : periodWo === 0
                        ? "No sessions yet"
                        : `${periodWo} logged`}
              </span>
            </span>
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-muted-foreground transition-colors group-hover:border-white/20 group-hover:text-foreground"
              >
                <ChevronRight className="size-4" />
              </span>
          </button>
        </FeedSection>

        {/* Weigh-in follows training: the two things the day is graded on most. */}
        <FeedSection
          show={showWeighIn}
          label="Weight"
          className={fillViewport ? "shrink-0" : undefined}
          detail={
            expanded == null ? (
              <WeightDetail
                weight={weightFeed.data}
                ready={weightFeed.ready}
                onOpen={() => toggleExpand("weight")}
              />
            ) : null
          }
        >
          <div className="relative z-10">
            <DailyWeighIn
              embedded
              weightTrend={data.weightTrend}
              graphFocused={expanded === "weight"}
              onActivate={expanded === "weight" ? undefined : () => toggleExpand("weight")}
            />
            <HubPresence
              open={expanded === "weight"}
              durationMs={HUB_MOTION_MS}
              className="mt-4"
            >
              <HubWeightExpand />
            </HubPresence>
          </div>
        </FeedSection>

        {/* Protocol (optional): the vial and next-dose cue head their own area,
            and the dose cycle grows out below. */}
        <FeedSection
          show={protocolEnabled && showProtocolRail}
          label="Protocol"
          className={fillViewport ? "shrink-0" : undefined}
          detail={
            <ProtocolDetail
              next={peptideNext}
              lastDoseMg={peptideSummary?.lastDoseMg ?? null}
              lastInjectedAt={peptideSummary?.lastInjectedAt ?? null}
              todayMg={peptideSummary?.todayMg ?? 0}
              intervalDays={peptideSummary?.intervalDays ?? 7}
              recentEntries={peptideSummary?.recentEntries ?? []}
              lastSiteUsed={peptideSummary?.lastSiteUsed ?? null}
              dosedWeekCount={peptideSummary?.dosedWeekCount ?? 0}
              hungerLogs={peptideSummary?.hungerLogs ?? []}
              onOpen={() => toggleExpand("peptides")}
            />
          }
        >
          <button
            type="button"
            onClick={() => toggleExpand("peptides")}
            aria-label="Expand peptides"
            aria-expanded={false}
            className="ui-press group relative z-10 flex w-full min-w-0 items-center gap-3 rounded-2xl px-1 py-1 text-left touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 hover:bg-violet-400/[0.035] focus-visible:outline-violet-300"
          >
            {/* The dose badge hangs off the vial’s corner: leave it room beside the text. */}
            <span className="pointer-events-none size-[var(--hub-protocol-glyph)] mr-2.5 shrink-0">
              <ProtocolGlyphMorph
                origin={
                  expanded == null && protocolMotionOrigin?.panel === "peptides"
                    ? protocolMotionOrigin.rect
                    : null
                }
                motionKey="rail-peptides"
                captureRef={peptideRailGlyphRef}
              >
                <PeptideVialGraphic
                  color={PEPTIDE_COLOR}
                  doseMg={peptideSummary?.lastDoseMg ?? null}
                  size="md"
                  className="mx-0 shrink-0 opacity-90"
                />
              </ProtocolGlyphMorph>
            </span>
            <span className="min-w-0 flex-1">
              <span className="type-hud-micro block text-violet-200/70">Protocol</span>
              <span
                className={cn(
                  "mt-0.5 line-clamp-2 block break-words text-base font-semibold leading-tight text-violet-100/90 sm:text-lg",
                  peptideNext?.overdue && "text-negative",
                  peptideNext?.dueToday && "text-primary",
                )}
              >
                {peptideCue}
              </span>
              <span className="mt-1 block truncate text-[11px] tabular-nums text-muted-foreground/75">
                {peptideSummary?.lastDoseMg != null
                  ? `Last ${peptideSummary.lastDoseMg} mg`
                  : "No dose logged"}
              </span>
            </span>
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-muted-foreground transition-colors group-hover:border-white/20 group-hover:text-foreground"
              >
                <ChevronRight className="size-4" />
              </span>
          </button>
        </FeedSection>

        {expanded === "sleep" || expanded === "vitals" ? (
          <div
            className="pointer-events-none h-px bg-gradient-to-r from-transparent via-white/7 to-transparent"
            aria-hidden
          />
        ) : null}

        <HubPresence
          open={expanded === "sleep"}
          durationMs={HUB_SECTION_MOTION_MS}
        >
          <HubSleepFocus
            hours={data.sleep.todayValue}
            goal={sleepGoal}
            last7={data.sleep.last7}
            dayLabels={dayLabels}
          />
        </HubPresence>

        {/* Readiness and steps are two instances of the same instrument, each with
            the other half switched off, so each can lead its own feed section and
            still morph in place into its own focused scene (never remounted). */}
        <FeedSection
          show={expanded == null || expanded === "vitals"}
          label="Heart and readiness"
          className={fillViewport && expanded == null ? "shrink-0" : undefined}
          detail={
            expanded == null ? (
              <HeartDetail
                vitals={vitals.data}
                ready={vitals.ready}
                hrvMs={hrvMs}
                restingHeartRate={restingHeartRate}
                date={activeDate}
                startHour={data.steps.trackingStartHour ?? 5}
                isToday={isToday}
                onOpen={() => toggleExpand("vitals")}
              />
            ) : null
          }
        >
          <StepsActivityBars
            values={data.steps.last7}
            labels={stepsDayLabels}
            goal={stepsGoal}
            readiness={readinessValue}
            hrvMs={hrvMs}
            restingHeartRate={restingHeartRate}
            onReadinessClick={() => toggleExpand("vitals")}
            readinessSelected={expanded === "vitals"}
            hideSteps
            scene={expanded === "vitals" ? "vitals" : "overview"}
            scaleToFit={fillViewport && expanded == null}
            className=""
          />
        </FeedSection>

        <FeedSection
          show={expanded == null || expanded === "steps"}
          label="Steps"
          /* Never flex-shrink the compact steps chart; short phones still need a
             stable measured source before the focused scene is mounted. */
          className={fillViewport && expanded == null ? "shrink-0" : undefined}
          detail={
            expanded == null ? (
              <StepsDetail
                hourly={data.steps.hourly}
                startHour={data.steps.trackingStartHour ?? 5}
                today={stepsValue}
                goal={stepsGoal}
                last7={data.steps.last7}
                isToday={isToday}
                onOpen={() => toggleExpand("steps")}
              />
            ) : null
          }
        >
          {/* Keep StepsActivityBars mounted across expand/collapse — no key flip on
              expanded so the isometric bars grow in place instead of remounting. */}
          <StepsActivityBars
            values={data.steps.last7}
            labels={stepsDayLabels}
            goal={stepsGoal}
            hourly={data.steps.hourly}
            hourlyUnbucketed={data.steps.hourlyUnbucketed}
            trackingStartHour={data.steps.trackingStartHour}
            expanded={expanded === "steps"}
            onStepsClick={() => toggleExpand("steps")}
            hideReadiness
            scene={expanded === "steps" ? "steps" : "overview"}
            scaleToFit={fillViewport && expanded == null}
            className=""
          />
        </FeedSection>

        <HubPresence
          open={expanded === "vitals"}
          durationMs={HUB_SECTION_MOTION_MS}
          className={expanded === "vitals" ? "mt-4" : undefined}
        >
          <HubVitalsExpand
            readiness={readinessValue}
            fallbackHrvMs={hrvMs}
            fallbackRhr={restingHeartRate}
          />
        </HubPresence>

        <FeedSection
          show={expanded == null}
          label="Sleep"
          className="shrink-0"
          detail={
            <SleepDetail
              last7={data.sleep.last7}
              labels={dayLabels}
              goal={sleepGoal}
              onOpen={() => toggleExpand("sleep")}
            />
          }
        >
          <FeedSectionHeader
            icon={Moon}
            title="Sleep"
            value={sleepValue > 0 ? sleepValue.toFixed(1) : "—"}
            unit={isToday ? "hrs last night" : "hrs that night"}
            caption={
              loggedSleepDays.length
                ? `7-day avg ${sleepWeekAvg.toFixed(1)}h · ${sleepGoalDays}/${data.sleep.last7.length} at goal`
                : "No sleep logged this week"
            }
            color="#818cf8"
            onOpen={() => toggleExpand("sleep")}
          />
        </FeedSection>

        {/* Cardio and water close the feed, each its own section like the rest:
            the tile leads and its detail grows out on scroll. */}
        <CardioTracker feed={{ show: expanded == null, className: "shrink-0" }} />
        <WaterTracker feed={{ show: expanded == null, className: "shrink-0" }} />
        </div>

      </div>
    </div>
  )
}
