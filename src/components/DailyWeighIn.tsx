"use client"

import { useEffect, useState, useRef, useCallback, useMemo, type ReactNode } from "react"
import { flushSync } from "react-dom"
import Link from "next/link"
import { ArrowDown, ArrowUp, ChevronRight, Minus, Users, TrendingDown, TrendingUp } from "lucide-react"
import { apiFetch } from "@/lib/api-fetch"
import { useCommunityVersion } from "@/components/communities/useCommunities"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { DEFAULT_WEIGHT_UNIT } from "@/lib/units"
import { useActiveDate } from "@/context/DateContext"
import { useUser } from "@/context/UserContext"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"
import { format } from "date-fns"
import { parseLocalDate } from "@/lib/utils"
import { useCountUp } from "@/components/useCountUp"
import { useHubMeasuredMorph } from "@/components/hub/HubMotion"
import { FeedAreaTitle, focusFeedSection } from "@/components/hub/HubFeed"
import { RemoveEntryButton, removeLoggedEntry } from "@/components/hub/RemoveEntryButton"
import { GradeLetterBadge } from "@/components/progress/DailyGradeBadge"
import type { CrewDayGrade } from "@/lib/community"

type Status = "loading" | "ready"

function sameNumber(a: string, b: number | null): boolean {
  if (b == null) return false
  const n = parseFloat(a)
  return !Number.isNaN(n) && Math.abs(n - b) < 1e-6
}

interface WeighInPayload {
  todayEntry?: { id?: string; value: number } | null
  latestEntry?: { value: number } | null
  previousEntry?: { value: number } | null
  recentValues?: number[]
  unit?: string
}

function applyPayload(
  data: WeighInPayload,
  setters: {
    setValue: (v: string) => void
    setUnit: (u: string) => void
    setDayWeight: (n: number | null) => void
    setDayEntryId: (id: string | null) => void
    setLatestWeight: (n: number | null) => void
    setPreviousWeight: (n: number | null) => void
    setRecentValues: (v: number[]) => void
  }
) {
  const dayVal = data.todayEntry?.value ?? null
  const latestVal = data.latestEntry?.value ?? null
  const prevVal = data.previousEntry?.value ?? null
  setters.setDayWeight(dayVal)
  setters.setDayEntryId(typeof data.todayEntry?.id === "string" ? data.todayEntry.id : null)
  setters.setLatestWeight(latestVal)
  setters.setPreviousWeight(prevVal)
  setters.setRecentValues(
    Array.isArray(data.recentValues)
      ? data.recentValues.filter((n) => typeof n === "number" && Number.isFinite(n))
      : [],
  )
  setters.setUnit(typeof data.unit === "string" ? data.unit : DEFAULT_WEIGHT_UNIT)

  if (dayVal != null) {
    setters.setValue(String(dayVal))
  } else if (latestVal != null) {
    setters.setValue(String(latestVal))
  } else {
    setters.setValue("")
  }
}

interface WeightTrendSummary {
  baselineTrend: "losing" | "maintaining" | "gaining"
  vsBaselineLb: number
  /** Oldestâ†’newest trailing averages (up to 7 points). */
  last7?: (number | null)[]
  recordLow?: number | null
  recordLowIsLatest?: boolean
}

/** The weight area's colour in the hub. */
const WEIGHT_ACCENT = "#2dd4bf"
const SPARK_W = 88
const SPARK_H = 24

function weightWeekSpark(
  values: (number | null)[] | undefined,
): { line: string; area: string; lastX: number; lastY: number; dots: { x: number; y: number }[] } | null {
  if (!values?.length) return null
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v))
  if (nums.length < 2) return null

  const min = Math.min(...nums)
  const max = Math.max(...nums)
  const range = max - min
  // Give flat / near-flat weeks a little vertical room so the line still reads.
  const padY = 3.5
  const visualRange = Math.max(range, 0.8)
  const mid = (min + max) / 2
  const yMin = mid - visualRange / 2
  const n = nums.length

  const yFor = (v: number) =>
    SPARK_H - padY - ((v - yMin) / visualRange) * (SPARK_H - padY * 2)

  const dots = nums.map((v, i) => ({
    x: n === 1 ? SPARK_W / 2 : (i / (n - 1)) * SPARK_W,
    y: yFor(v),
  }))

  const line = dots
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ")

  const last = dots[dots.length - 1]!
  const first = dots[0]!
  const area = `${line} L${last.x.toFixed(1)},${SPARK_H} L${first.x.toFixed(1)},${SPARK_H} Z`

  return { line, area, lastX: last.x, lastY: last.y, dots }
}

interface DailyWeighInProps {
  embedded?: boolean
  /** Hub: the area's More toggle, at the end of the weight row. */
  trailing?: ReactNode
  /** Baseline weight trend from the hub dashboard (shown under the large weight). */
  weightTrend?: WeightTrendSummary | null
  /** Hub: tap the weigh-in header row to expand the average trend (does not fire on form controls). */
  onActivate?: () => void
  /** Hub shared-element state: widen and fade the sparkline into the correlation graph bay. */
  graphFocused?: boolean
  /** Hub overview: open the daily Community check-in. */
  onCommunityCheckIn?: () => void
}

const CREW_TEASER_MAX = 5

/** Today's crew grades for the tile teaser; empty until someone has graded activity today. */
function useCrewDayGrades(): CrewDayGrade[] {
  const { user } = useUser()
  const userId = user?.id
  const [grades, setGrades] = useState<CrewDayGrade[]>([])
  const communityVersion = useCommunityVersion()
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    apiFetch("/api/community/today", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { grades?: CrewDayGrade[] } | null) => {
        if (!cancelled) setGrades(Array.isArray(data?.grades) ? data.grades : [])
      })
      // The teaser is decorative: on failure just keep the row hidden.
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [userId, communityVersion])
  return grades
}

function CommunityCheckInButton({ onClick }: { onClick: () => void }) {
  const grades = useCrewDayGrades()
  const shown = grades.slice(0, CREW_TEASER_MAX)
  const extra = grades.length - shown.length
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        "Crew Board: grades, activity and the leaderboard" +
        (grades.length
          ? `. Today: ${grades.map((g) => `${g.name} ${g.grade}`).join(", ")}`
          : "")
      }
      className="group relative flex min-h-[clamp(4.25rem,10svh,5rem)] min-w-0 touch-manipulation items-start overflow-hidden border-l border-white/[0.07] px-3 py-2 text-left transition-[background-color,border-color] duration-500 hover:border-teal-300/25 hover:bg-teal-300/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-300/30 active:bg-teal-300/[0.055]"
    >
      <div
        className="pointer-events-none absolute -right-2 -top-2 size-20 rounded-full bg-teal-300/[0.035] blur-xl transition-[background-color,transform] duration-700 group-hover:-translate-x-1 group-hover:translate-y-1 group-hover:bg-teal-300/[0.07]"
        aria-hidden
      />
      <Users
        className="pointer-events-none absolute right-2.5 top-2.5 size-7 text-teal-100/20 transition-[color,transform] duration-500 group-hover:-translate-y-0.5 group-hover:text-teal-100/40"
        strokeWidth={1.35}
        aria-hidden
      />
      <span
        className="pointer-events-none absolute right-2.5 top-2.5 size-1.5 rounded-full bg-teal-300/85 shadow-[0_0_8px_oklch(0.78_0.11_185/0.7)]"
        aria-hidden
      />

      <span className="relative min-w-0 flex-1">
        <span className="type-hud-micro block text-teal-100/65">Community</span>
        <span className="mt-0.5 block break-words pr-7 text-sm font-semibold leading-tight tracking-[-0.01em] text-foreground">
          Crew Board
        </span>
        <span className="type-hud-caption mt-0.5 line-clamp-2 leading-snug tracking-normal">Grades, activity &amp; the leaderboard</span>
        {shown.length > 0 && (
          <span
            className="mt-1.5 flex min-w-0 items-center gap-1 animate-in fade-in duration-500"
            aria-hidden
          >
            {shown.map((g) => (
              <GradeLetterBadge key={g.id} grade={g.grade} label={`${g.name}: grade ${g.grade}`} />
            ))}
            {extra > 0 && (
              <span className="text-[10px] font-medium tabular-nums text-muted-foreground">
                +{extra}
              </span>
            )}
          </span>
        )}
      </span>
      <ChevronRight
        className="relative ml-1 mt-0.5 size-3.5 shrink-0 text-muted-foreground/45 transition-[color,transform] duration-300 group-hover:translate-x-0.5 group-hover:text-teal-100/80"
        aria-hidden
      />
    </button>
  )
}

/** Read-only weight readout (count-up animated). Never focusable as a text field, so it can't open the keyboard. */
function AnimatedWeightValue({
  value,
  placeholder,
  className,
}: {
  value: string
  placeholder: string
  className: string
}) {
  const numericValue = value.trim() === "" ? null : Number(value)
  const animated = useCountUp(
    numericValue != null && Number.isFinite(numericValue) ? numericValue : null,
    { durationMs: 1000, enabled: true },
  )
  const displayed =
    animated != null ? animated.toFixed(value.includes(".") ? 1 : 0) : value

  return <span className={className}>{displayed.trim() === "" ? placeholder : displayed}</span>
}

export function DailyWeighIn({
  embedded = false,
  trailing,
  weightTrend = null,
  onActivate,
  graphFocused = false,
  onCommunityCheckIn,
}: DailyWeighInProps) {
  const { activeDate } = useActiveDate()
  const { user } = useUser()
  const [status, setStatus] = useState<Status>("loading")
  const [value, setValue] = useState("")
  const [dayWeight, setDayWeight] = useState<number | null>(null)
  /** The viewed day's weigh-in, so one logged by accident can be removed. */
  const [dayEntryId, setDayEntryId] = useState<string | null>(null)
  const [latestWeight, setLatestWeight] = useState<number | null>(null)
  const [previousWeight, setPreviousWeight] = useState<number | null>(null)
  const [recentValues, setRecentValues] = useState<number[]>([])
  const [unit, setUnit] = useState(DEFAULT_WEIGHT_UNIT)
  const [submitting, setSubmitting] = useState(false)
  /** Server rejection (e.g. an impossible weight), shown under the input while editing. */
  const [submitError, setSubmitError] = useState<string | null>(null)
  /** Tapped the readout: reveal the Edit button (keyboard still closed). */
  const [editRevealed, setEditRevealed] = useState(false)
  /** Explicit edit mode: the number input is mounted and focused. Only entered via the Edit button. */
  const [editing, setEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const formMotionRef = useHubMeasuredMorph<HTMLFormElement>(
    graphFocused ? "focused" : "overview",
    { durationMs: 760 },
  )

  const vacationBlocksLog = useMemo(
    () => isVacationBlockingCalendarDay(user?.vacationResumeDate, activeDate),
    [user?.vacationResumeDate, activeDate]
  )

  const vacationResumeLabel =
    user?.vacationResumeDate != null && user.vacationResumeDate !== ""
      ? format(parseLocalDate(user.vacationResumeDate), "MMM d, yyyy")
      : null

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setStatus("loading")
    setEditing(false)
    setEditRevealed(false)
    const res = await apiFetch(`/api/weigh-in?d=${activeDate}`)
    const data = await res.json()
    if (!res.ok) {
      setStatus("ready")
      return
    }
    applyPayload(data, {
      setValue,
      setUnit,
      setDayWeight,
      setDayEntryId,
      setLatestWeight,
      setPreviousWeight,
      setRecentValues,
    })
    setStatus("ready")
  }, [activeDate])

  useEffect(() => {
    if (vacationBlocksLog) {
      setDayWeight(null)
      setLatestWeight(null)
      setPreviousWeight(null)
      setRecentValues([])
      setValue("")
      setStatus("ready")
      return
    }
    load().catch(() => setStatus("ready"))
  }, [load, vacationBlocksLog])

  useEffect(() => {
    if (vacationBlocksLog) return
    const refresh = () => {
      load(false).catch(() => setStatus("ready"))
    }
    window.addEventListener("grid:log-saved", refresh)
    return () => window.removeEventListener("grid:log-saved", refresh)
  }, [load, vacationBlocksLog])

  const logged = dayWeight != null
  const greyedHint =
    !logged &&
    latestWeight != null &&
    sameNumber(value, latestWeight)

  function startEditing() {
    // flushSync mounts the input synchronously so focus() runs inside the tap gesture â€”
    // required for iOS Safari to actually raise the keyboard.
    flushSync(() => {
      setEditing(true)
      setEditRevealed(false)
    })
    const input = inputRef.current
    if (input) {
      input.focus({ preventScroll: true })
      input.select()
    }
  }

  function cancelEditing() {
    setValue(dayWeight != null ? String(dayWeight) : latestWeight != null ? String(latestWeight) : "")
    setEditing(false)
    setEditRevealed(false)
    setSubmitError(null)
    inputRef.current?.blur()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!editing) return
    if (vacationBlocksLog || !value.trim() || submitting) return
    if (logged && sameNumber(value, dayWeight)) {
      cancelEditing()
      return
    }
    setSubmitting(true)
    setSubmitError(null)

    try {
      const res = await apiFetch("/api/weigh-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, date: activeDate }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setSubmitError(
          data && typeof data.error === "string" ? data.error : "Could not save weight.",
        )
        return
      }

      const ref = await apiFetch(`/api/weigh-in?d=${activeDate}`)
      const data = await ref.json()
      if (ref.ok) {
        applyPayload(data, {
          setValue,
          setUnit,
          setDayWeight,
          setDayEntryId,
          setLatestWeight,
          setPreviousWeight,
          setRecentValues,
        })
      }
      inputRef.current?.blur()
      setEditing(false)
      setEditRevealed(false)
      window.dispatchEvent(new CustomEvent("grid:log-saved"))
    } finally {
      setSubmitting(false)
    }
  }

  if (status === "loading") return null

  if (vacationBlocksLog && vacationResumeLabel) {
    const vacationBody = (
      <div className="space-y-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Weigh-in
        </p>
        <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2.5 text-[11px] leading-relaxed text-amber-100/90">
          Vacation until{" "}
          <span className="font-semibold tabular-nums">{vacationResumeLabel}</span>. Weight is hidden
          and logging is paused.
        </p>
        <Link
          href="/more"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "inline-flex w-fit gap-1 text-muted-foreground hover:text-foreground"
          )}
        >
          Settings
          <ChevronRight className="size-3.5 opacity-60" />
        </Link>
      </div>
    )
    if (embedded) {
      return (
        <div
          className={cn(
            "animate-in fade-in slide-in-from-bottom-1 duration-300",
            onCommunityCheckIn && !graphFocused && "grid grid-cols-2 gap-2 sm:gap-3",
          )}
        >
          <div className="min-w-0">{vacationBody}</div>
          {onCommunityCheckIn && !graphFocused && <CommunityCheckInButton onClick={onCommunityCheckIn} />}
        </div>
      )
    }
    return (
      <div className="glass-panel p-4 animate-in fade-in slide-in-from-top-2 duration-300">
        {vacationBody}
      </div>
    )
  }

  const delta =
    logged && previousWeight != null && dayWeight != null
      ? Math.round((dayWeight - previousWeight) * 10) / 10
      : null
  const deltaLine =
    logged && delta != null && delta !== 0 ? (
      <p className="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
        {delta > 0 ? (
          <ArrowUp className="h-3 w-3 shrink-0 text-red-400/90" />
        ) : (
          <ArrowDown className="h-3 w-3 shrink-0 text-[#22c55e]" />
        )}
        <span className="tabular-nums">{Math.abs(delta)}</span> {unit} vs last
      </p>
    ) : null

  const trend = weightTrend?.baselineTrend ?? null
  const trendDelta = weightTrend?.vsBaselineLb ?? 0
  const sparkSeries =
    weightTrend?.last7 && weightTrend.last7.filter((v): v is number => v != null).length >= 2
      ? weightTrend.last7.filter((v): v is number => v != null)
      : recentValues
  const spark = weightWeekSpark(sparkSeries)
  const sparkColor =
    trend === "losing"
      ? "#22c55e"
      : trend === "gaining"
        ? "#ef4444"
        : "#14b8a6"
  const trendIcon =
    trend === "losing" ? (
      <TrendingDown className="h-3.5 w-3.5 shrink-0" style={{ color: "#22c55e" }} aria-hidden />
    ) : trend === "gaining" ? (
      <TrendingUp className="h-3.5 w-3.5 shrink-0" style={{ color: "#ef4444" }} aria-hidden />
    ) : trend === "maintaining" ? (
      <Minus className="h-3.5 w-3.5 shrink-0" style={{ color: "#64748b" }} aria-hidden />
    ) : null
  const trendLabel =
    trend === "losing" ? "Losing" : trend === "gaining" ? "Gaining" : trend === "maintaining" ? "Maintaining" : null
  const trendValue =
    trendLabel != null
      ? `${trendLabel} ${trendDelta > 0 ? `+${trendDelta}` : trendDelta} lb`
      : null

  const titleClass = embedded
    ? "type-hud-subsection"
    : "text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/85"
  const titleText = logged ? "Logged weight" : "Weigh-in"
  /** In the hub the header names the area, like every other area header. */
  const title = (inButton: boolean) =>
    embedded ? (
      <FeedAreaTitle as={inButton ? "span" : "h3"} color={WEIGHT_ACCENT}>Weight</FeedAreaTitle>
    ) : (
      <p className={cn(titleClass, inButton && "transition-colors group-hover:text-foreground/90")}>{titleText}</p>
    )
  const lastHint =
    logged && previousWeight != null ? (
      <p className="text-[11px] text-muted-foreground/65">
        Last recorded{" "}
        <span className="tabular-nums text-foreground/75">
          {previousWeight} {unit}
        </span>
      </p>
    ) : !logged && latestWeight != null ? (
      <p className="type-hud-caption">
        Last <span className="tabular-nums text-foreground/75">{latestWeight}</span> {unit}
      </p>
    ) : null
  const atlChip =
    weightTrend?.recordLow != null ? (
      <p
        className={cn(
          "flex shrink-0 items-center gap-1 px-1 py-0.5 tabular-nums",
          weightTrend.recordLowIsLatest ? "text-teal-200/90" : "text-foreground/75",
          embedded ? "type-hud-micro normal-case tracking-normal" : "text-[11px] font-medium",
        )}
      >
        <span className="text-muted-foreground/60">Low</span>
        <span>{weightTrend.recordLow}</span>
      </p>
    ) : null
  const trendChip =
    trendIcon && trendValue ? (
      <p
        className={cn(
          "flex shrink-0 items-center gap-1 px-1 py-0.5 tabular-nums text-foreground/75",
          embedded ? "type-hud-micro normal-case tracking-normal" : "text-[11px] font-medium",
        )}
      >
        {trendIcon}
        <span>{trendValue}</span>
      </p>
    ) : null

  const weekSparkline = spark ? (
    <span
      className={cn(
        "relative block origin-center overflow-visible motion-reduce:transition-none",
        embedded ? "w-full" : "mx-1 min-w-[3.5rem] flex-1 max-[359px]:hidden sm:min-w-[4.5rem]",
        "transition-[opacity,transform,height,max-width] duration-[680ms] ease-[cubic-bezier(0.22,0.7,0.18,1)]",
        graphFocused
          ? "h-10 max-w-none scale-x-[1.4] scale-y-110 opacity-0"
          : "hub-weight-spark-reveal h-6 w-[5.5rem] max-w-[6.5rem] scale-100 opacity-100",
      )}
    >
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        className="h-full w-full overflow-visible"
        aria-hidden
      >
        <defs>
          <linearGradient id="weighSparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={sparkColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={sparkColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={spark.area} fill="url(#weighSparkFill)" stroke="none" />
        <path
          d={spark.line}
          fill="none"
          stroke={sparkColor}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {spark.dots.slice(0, -1).map((d, i) => (
          <circle
            key={i}
            cx={d.x}
            cy={d.y}
            r="1.15"
            fill={sparkColor}
            opacity={0.55}
          />
        ))}
        <circle
          cx={spark.lastX}
          cy={spark.lastY}
          r="2.35"
          fill={sparkColor}
          stroke="oklch(0.16 0.01 250)"
          strokeWidth="1.15"
        />
      </svg>
    </span>
  ) : null

  // In the hub the sparkline is a shortcut to its full-size version: tapping it
  // glides the area up, which grows the 30-day chart in its detail.
  const sparkDays = weightTrend?.last7 && weightTrend.last7.filter((v) => v != null).length >= 2
  const trendSpark =
    weekSparkline && embedded ? (
      <button
        type="button"
        onClick={(event) => focusFeedSection(event.currentTarget)}
        aria-label={`Weight, ${sparkDays ? "last 7 days" : "recent weigh-ins"}: show the full trend chart`}
        className="ui-press group mx-1 flex min-w-[3.5rem] flex-1 touch-manipulation flex-col items-center gap-1 rounded-lg px-1 py-1 hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-300 max-[359px]:hidden sm:min-w-[4.5rem]"
      >
        {weekSparkline}
        <span className="text-[8px] font-semibold uppercase leading-none tracking-[0.14em] text-muted-foreground/55 transition-colors group-hover:text-teal-200/80">
          {sparkDays ? "7 days" : "Recent"}
        </span>
      </button>
    ) : (
      weekSparkline
    )

  const formInner = (
    <div className={cn(embedded ? "space-y-1.5" : "space-y-3.5")}>
      {onActivate ? (
        <button
          type="button"
          onClick={onActivate}
          aria-label="Expand weight trend"
          className="group flex min-h-11 w-full touch-manipulation items-center justify-between gap-2 text-left transition-colors hover:bg-white/[0.03] active:bg-white/[0.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/25"
        >
          <div className="min-w-0 shrink-0 space-y-0.5">
            {title(true)}
            {lastHint}
          </div>
          {weekSparkline}
          <div className="flex min-w-0 shrink-0 items-center gap-1.5">
            {/* Phones: stack the two readouts so neither is pushed off the edge. */}
            <div className="flex min-w-0 flex-col items-end sm:flex-row sm:items-center sm:gap-1.5">
              {atlChip}
              {trendChip}
            </div>
            <ChevronRight
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground/55 transition-colors group-hover:text-foreground/80"
              aria-hidden
            />
          </div>
        </button>
      ) : (
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 shrink-0 space-y-0.5">
            {title(false)}
            {lastHint}
          </div>
          {trendSpark}
          <div className="flex min-w-0 shrink-0 flex-col items-end sm:flex-row sm:items-center sm:gap-1.5">
            {atlChip}
            {trendChip}
          </div>
        </div>
      )}

      <div
        className={cn(
          onCommunityCheckIn && embedded && !graphFocused
            ? "grid grid-cols-2 gap-2 sm:gap-3"
            : "block",
        )}
      >
        <div className="min-w-0 space-y-2 py-0.5">
          <div
            className={cn(
              "flex min-w-0 items-end gap-x-2 gap-y-1 pb-1.5",
              embedded ? "border-b border-white/[0.06]" : "border-b border-white/10",
            )}
          >
            {editing ? (
              <Input
                ref={inputRef}
                type="number"
                inputMode="decimal"
                step="0.1"
                placeholder={latestWeight != null ? `${latestWeight}` : "â€”"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelEditing()
                }}
                aria-invalid={submitError != null}
                aria-label={`Weight in ${unit}`}
                className={cn(
                  "h-auto min-h-0 min-w-0 w-[min(100%,12rem)] flex-1 border-0 rounded-none bg-transparent px-0 py-0 font-extralight tracking-tight tabular-nums shadow-none backdrop-blur-none",
                  embedded ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl",
                  "placeholder:text-muted-foreground/35 focus-visible:border-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:bg-transparent",
                  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
                )}
                required
              />
            ) : (
              <button
                type="button"
                onClick={() => setEditRevealed((v) => !v)}
                aria-label={logged ? `Logged weight ${dayWeight} ${unit}` : "Weigh-in"}
                aria-expanded={editRevealed}
                className="min-w-0 flex-1 touch-manipulation text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
              >
                <AnimatedWeightValue
                  value={value}
                  placeholder="â€”"
                  className={cn(
                    "block font-extralight leading-none tracking-tight tabular-nums",
                    embedded ? "text-3xl sm:text-4xl" : "text-4xl sm:text-5xl",
                    logged
                      ? "text-foreground/90"
                      : greyedHint || value.trim() === ""
                        ? "text-muted-foreground/60"
                        : "text-foreground/90",
                  )}
                />
              </button>
            )}
            <span
              className={cn(
                "shrink-0 pb-1.5 tracking-wide",
                embedded ? "type-hud-unit" : "text-sm font-medium text-muted-foreground/55",
              )}
            >
              {unit}
            </span>
            {!editing && editRevealed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={startEditing}
                className="h-7 min-h-7 shrink-0 self-center border border-white/10 bg-white/[0.03] px-2.5 type-hud-micro text-muted-foreground/85 hover:border-teal-400/25 hover:bg-teal-400/[0.06] hover:text-teal-100/90 animate-in fade-in duration-200"
              >
                Edit weight
              </Button>
            )}
            {trailing != null && <span className="ml-auto shrink-0 self-center">{trailing}</span>}
          </div>

          <div className={cn("flex flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4", embedded ? "gap-1" : "gap-2")}>
            {/* Revealed with Edit weight: a weigh-in logged by accident can be taken back. It
                sits on this line because the confirm does not fit beside the reading. */}
            {!editing && editRevealed && logged && dayEntryId ? (
              <div className="flex min-w-0 items-center justify-between gap-2 animate-in fade-in duration-200">
                {deltaLine ?? <span />}
                <RemoveEntryButton
                  what={`the weigh-in of ${dayWeight} ${unit}`}
                  onRemove={() =>
                    removeLoggedEntry(
                      () => apiFetch(`/api/weight?id=${encodeURIComponent(dayEntryId)}`, { method: "DELETE" }),
                      { category: "weight" },
                    )
                  }
                />
              </div>
            ) : (
              (deltaLine ?? <span className="hidden sm:block" />)
            )}
            {editing ? (
              <div className="flex w-full gap-2 sm:w-auto">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={cancelEditing}
                  disabled={submitting}
                  className={cn(
                    "flex-1",
                    embedded
                      ? "h-7 min-h-7 px-2 type-hud-micro text-muted-foreground/70"
                      : "text-muted-foreground",
                  )}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={embedded ? "ghost" : "glass"}
                  disabled={!value.trim() || submitting}
                  size="sm"
                  className={cn(
                    "flex-1",
                    embedded
                      ? "h-7 min-h-7 border border-white/10 bg-white/[0.03] px-2 type-hud-micro text-muted-foreground/85 hover:border-teal-400/25 hover:bg-teal-400/[0.06] hover:text-teal-100/90"
                      : "bg-muted/20 hover:bg-muted/30",
                  )}
                >
                  {logged ? "Save" : embedded ? "Log weight" : "Log"}
                </Button>
              </div>
            ) : null}
          </div>
          {editing && submitError && (
            <p className="text-xs text-destructive" role="alert">
              {submitError}
            </p>
          )}
        </div>

        {onCommunityCheckIn && embedded && !graphFocused && <CommunityCheckInButton onClick={onCommunityCheckIn} />}
      </div>
    </div>
  )

  if (embedded) {
    return (
      <form
        ref={formMotionRef}
        onSubmit={handleSubmit}
        className="will-change-transform"
      >
        {formInner}
      </form>
    )
  }

  return (
    <form
      ref={formMotionRef}
      onSubmit={handleSubmit}
      className="glass-panel p-4 animate-in fade-in slide-in-from-top-2 duration-300"
    >
      {formInner}
    </form>
  )
}
