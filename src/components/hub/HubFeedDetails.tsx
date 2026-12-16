"use client"

import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react"
import { Activity, ArrowDown, ArrowUp, Check, Dumbbell, Heart, HeartPulse, Maximize2, Minimize2, Minus, Plus, type LucideIcon } from "lucide-react"
import { FeedAreaTitle, FeedDetailCard, FeedOpenButton } from "@/components/hub/HubFeed"
import { FeedTrendChart, revealInFeed } from "@/components/hub/FeedTrendChart"
import { HubCollapse, HUB_MOTION_MS } from "@/components/hub/HubMotion"
import type { VitalsDay } from "@/components/hub/useHubFeedData"
import { compareToUsual, type UsualComparison, type UsualVerdict } from "@/lib/hub-body-feed"
import { READINESS_BAND_ACCENT, READINESS_BAND_LABEL, readinessBand, type ReadinessBand } from "@/lib/readiness-score"
import { cn, parseLocalDate } from "@/lib/utils"

/**
 * The charts that grow out of a hub feed section as it scrolls into view.
 *
 * Nothing here animates on a timer. Every bar, line and fill reads the
 * section's `--p` (0…1, written by HubFeedEngine) through the `feed-*` classes
 * in globals.css, so the chart is exactly as grown as the section is open and
 * runs backwards when you scroll back. `--i` staggers marks left to right;
 * `--feed-step` / `--feed-span` on the chart set how far apart they start.
 */

const HEART_COLOR = "#fb7185"
const HRV_COLOR = "#a78bfa"
const STEPS_COLOR = "#22c55e"
const SLEEP_COLOR = "#818cf8"
const TRAINING_COLOR = "#c4d632"

/** CSS custom properties alongside normal styles. */
export type Vars = CSSProperties & Record<`--${string}`, string | number>

export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`
}

export function DetailHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <p className="type-hud-micro truncate">{title}</p>
      {children != null && (
        <p className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{children}</p>
      )}
    </div>
  )
}

export function MiniStat({
  label,
  value,
  unit,
  detail,
  index,
}: {
  label: string
  value: ReactNode
  /** Shown small after the value so the number itself never truncates on a narrow phone. */
  unit?: string
  detail?: ReactNode
  index: number
}) {
  return (
    <div
      className="feed-rise min-w-0 rounded-xl border border-white/[0.07] bg-black/15 px-2.5 py-2 max-[359px]:px-2"
      style={{ "--i": index } as Vars}
    >
      <p className="type-hud-micro truncate max-[359px]:text-[8px] max-[359px]:tracking-[0.04em]">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold tabular-nums text-foreground">
        {value}
        {unit && <span className="ml-0.5 text-[10px] font-medium text-muted-foreground">{unit}</span>}
      </p>
      {detail != null && <p className="truncate text-[10px] text-muted-foreground/70 max-[359px]:text-[9px]">{detail}</p>}
    </div>
  )
}

/**
 * One fact that explains itself: an icon, the value with its unit, and a word
 * for what it is. Goes in a wrapping row (`<ul className="flex flex-wrap gap-1.5">`).
 */
export function StatChip({
  icon: Icon,
  color,
  value,
  label,
  index,
}: {
  icon: LucideIcon
  color: string
  value: ReactNode
  label: string
  index: number
}) {
  return (
    <li
      className="feed-rise flex min-w-0 items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/15 py-1 pl-1 pr-2.5"
      style={{ "--i": index } as Vars}
    >
      <span
        className="grid size-5 shrink-0 place-items-center rounded-full"
        style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
      >
        <Icon className="size-3" style={{ color }} aria-hidden />
      </span>
      <span className="whitespace-nowrap text-[12px] font-semibold tabular-nums text-foreground">{value}</span>
      <span className="truncate text-[11px] text-muted-foreground">{label}</span>
    </li>
  )
}

const VERDICT_TONE: Record<UsualVerdict, string> = {
  better: "border-emerald-300/25 bg-emerald-300/10 text-emerald-200",
  usual: "border-white/10 bg-white/[0.04] text-muted-foreground",
  worse: "border-amber-300/25 bg-amber-300/10 text-amber-200",
}

/** The gap to the person's usual: an arrow for the direction, coloured by whether that is good. */
export function UsualDelta({ comparison }: { comparison: UsualComparison }) {
  const Arrow = comparison.delta > 0 ? ArrowUp : comparison.delta < 0 ? ArrowDown : Minus
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
        VERDICT_TONE[comparison.verdict],
      )}
    >
      <Arrow className="size-2.5" aria-hidden />
      {comparison.delta === 0 ? "usual" : Math.abs(comparison.delta)}
    </span>
  )
}

/** "Nov 27" from yyyy-MM-dd. */
function shortDay(ymd: string): string {
  const day = parseLocalDate(ymd)
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][day.getMonth()]} ${day.getDate()}`
}

/**
 * A recovery signal as its own tile: the value, how far it sits from the
 * person's usual, and the last two weeks drawn so that usual is visible.
 * Tiles are told apart by colour, icon and chart: `line` runs through the
 * shaded usual band, `bars` stand against the dashed usual line. The last
 * point is the viewed day; the dates under the graph say what it spans.
 * With `zoom` the tile is a button that grows the full-size chart in place.
 */
export function VitalTile({
  label,
  icon: Icon,
  color,
  value,
  unit,
  comparison,
  series,
  dates,
  chart,
  index,
  zoom,
}: {
  label: string
  icon: LucideIcon
  color: string
  value: number | null
  unit: string
  comparison: UsualComparison | null
  /** Oldest first, ending on the viewed day; null where there was no reading. */
  series: Array<number | null>
  /** yyyy-MM-dd for each point of `series`, to label the graph's span. */
  dates?: string[]
  chart: "line" | "bars"
  index: number
  /** Tapping the tile opens its full-size chart (`controls` is that chart's id). */
  zoom?: { open: boolean; controls: string; onToggle: () => void }
}) {
  const points = series
    .map((reading, position) => ({ position, reading }))
    .filter((point): point is { position: number; reading: number } => point.reading != null && point.reading > 0)
  const readings = points.map((point) => point.reading)
  const low = Math.min(...readings, comparison?.low ?? Infinity)
  const high = Math.max(...readings, comparison?.high ?? -Infinity)
  const spread = Math.max(high - low, 1)
  // Bars need a floor well under the lowest reading, or the lowest night would have no height.
  const floor = low - spread * (chart === "bars" ? 0.6 : 0.2)
  const ceiling = high + spread * 0.2
  const y = (reading: number) => 100 - ((reading - floor) / (ceiling - floor)) * 100
  const x = (position: number) => (series.length > 1 ? (position / (series.length - 1)) * 100 : 50)
  const end = points[points.length - 1]
  const tint = (amount: number) => `color-mix(in srgb, ${color} ${amount}%, transparent)`
  const hasGraph = points.length >= 3

  let plot: ReactNode = null
  let legend: ReactNode = null
  if (hasGraph && chart === "line") {
    plot = (
      <div className="relative mt-3 h-9">
        {comparison && (
          <span
            className="feed-fade absolute inset-x-0 rounded"
            style={{
              top: `${y(comparison.high)}%`,
              height: `${Math.max(y(comparison.low) - y(comparison.high), 8)}%`,
              background: tint(20),
            }}
          />
        )}
        <svg className="feed-wipe-x absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path
            d={points.map((point, at) => `${at ? "L" : "M"}${x(point.position).toFixed(2)},${y(point.reading).toFixed(2)}`).join(" ")}
            fill="none"
            stroke={color}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span
          className="feed-fade absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background"
          style={{ left: `${x(end.position)}%`, top: `${y(end.reading)}%`, background: color, boxShadow: `0 0 8px ${color}` }}
        />
      </div>
    )
    if (comparison) {
      legend = (
        <p className="mt-1.5 flex items-center gap-1.5 whitespace-nowrap text-[10px] tabular-nums text-muted-foreground/80">
          <span className="h-2 w-3 shrink-0 rounded-sm" style={{ background: tint(34) }} />
          usual {comparison.low}–{comparison.high}
        </p>
      )
    }
  } else if (hasGraph) {
    plot = (
      <div className="relative mt-3 h-9">
        <div
          className="absolute inset-0 grid items-end gap-[2px]"
          style={
            { gridTemplateColumns: `repeat(${series.length}, minmax(0, 1fr))`, "--feed-step": 0.03, "--feed-span": 0.4 } as Vars
          }
        >
          {series.map((reading, position) => (
            <span
              key={position}
              className="feed-grow-y rounded-[2px]"
              style={
                {
                  "--i": position,
                  height: reading != null && reading > 0 ? `${Math.max(100 - y(reading), 8)}%` : "0%",
                  background: position === end.position ? color : tint(34),
                  boxShadow: position === end.position ? `0 0 8px ${tint(60)}` : undefined,
                } as Vars
              }
            />
          ))}
        </div>
        {comparison && (
          <span
            className="feed-fade pointer-events-none absolute inset-x-0 border-t border-dashed border-white/60"
            style={{ top: `${y(comparison.usual)}%` }}
          />
        )}
      </div>
    )
    if (comparison) {
      legend = (
        <p className="mt-1.5 flex items-center gap-1.5 whitespace-nowrap text-[10px] tabular-nums text-muted-foreground/80">
          <span className="w-3 shrink-0 border-t border-dashed border-white/60" />
          usual {comparison.usual}
        </p>
      )
    }
  }
  // What the graph spans, under it: its first day and its last.
  const axis =
    hasGraph && dates && dates.length === series.length ? (
      <p className="mt-1 flex justify-between gap-1 whitespace-nowrap text-[9px] tabular-nums text-muted-foreground/55">
        <span>{shortDay(dates[0])}</span>
        <span>{shortDay(dates[dates.length - 1])}</span>
      </p>
    ) : null

  const description =
    value == null
      ? `${label}: no reading yet`
      : comparison
        ? `${label}: ${value} ${unit}, ${
            comparison.delta === 0 ? "at" : `${Math.abs(comparison.delta)} ${comparison.delta > 0 ? "above" : "below"}`
          } the usual ${comparison.usual}; usual range ${comparison.low} to ${comparison.high}`
        : `${label}: ${value} ${unit}`
  const ZoomIcon = zoom?.open ? Minimize2 : Maximize2
  const body = (
    <div aria-hidden>
      <p className="flex items-center gap-1.5">
        <span className="grid size-5 shrink-0 place-items-center rounded-full" style={{ background: tint(20) }}>
          <Icon className="size-3" style={{ color }} />
        </span>
        <span className="type-hud-micro min-w-0 flex-1 truncate max-[359px]:text-[8px] max-[359px]:tracking-[0.04em]">{label}</span>
        {zoom && hasGraph && <ZoomIcon className="size-3.5 shrink-0 text-muted-foreground/70" />}
      </p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-1.5 gap-y-1 max-[359px]:gap-x-1">
        <p className="flex items-baseline gap-1 whitespace-nowrap max-[359px]:gap-0.5">
          <span className="text-2xl font-semibold leading-none tabular-nums text-foreground max-[359px]:text-lg">{value ?? "—"}</span>
          {value != null && <span className="text-[11px] text-muted-foreground max-[359px]:text-[10px]">{unit}</span>}
        </p>
        {comparison && <UsualDelta comparison={comparison} />}
      </div>
      {plot}
      {axis}
      {legend}
    </div>
  )
  const frame = {
    "--i": index,
    borderColor: zoom?.open ? tint(70) : `color-mix(in srgb, ${color} 24%, rgb(255 255 255 / 7%))`,
    background: `radial-gradient(130% 100% at 0% 0%, ${tint(zoom?.open ? 24 : 16)}, transparent 72%), rgb(0 0 0 / 18%)`,
    boxShadow: zoom?.open ? `0 0 14px ${tint(28)}` : undefined,
  } as Vars
  const frameClass = "feed-rise min-w-0 rounded-xl border px-3 py-2.5 max-[359px]:px-2"

  if (zoom && hasGraph) {
    return (
      <button
        type="button"
        onClick={zoom.onToggle}
        aria-expanded={zoom.open}
        aria-controls={zoom.controls}
        aria-label={`${description}. ${zoom.open ? "Hide" : "Show"} the full ${label} chart`}
        className={cn(
          frameClass,
          "ui-press w-full touch-manipulation text-left transition-[border-color,box-shadow] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2",
        )}
        style={{ ...frame, outlineColor: color }}
      >
        {body}
      </button>
    )
  }
  return (
    <div className={frameClass} style={frame} role="img" aria-label={description}>
      {body}
    </div>
  )
}

/** Dashed amber target line, the same mark the weekly steps chart uses. */
export function GoalLine({ bottom, label }: { bottom: string; label: string }) {
  return (
    <div className="feed-fade pointer-events-none absolute inset-x-0 z-10 h-px" style={{ bottom }} aria-hidden>
      <div
        className="h-0 border-t-[1.5px] border-dashed border-amber-300/90"
        style={{ boxShadow: "0 0 8px #fbbf2466" }}
      />
      <span className="absolute -top-3 right-0 text-[8px] font-semibold uppercase tracking-[0.14em] text-amber-300/85">
        {label}
      </span>
    </div>
  )
}

/* ── Heart: the day's heart rate, HRV and readiness ──────────────────── */

const HEART_BUCKETS = 96
const DAY_MS = 24 * 60 * 60 * 1000

/* ── Readiness: the area's header ────────────────────────────────────── */

/** The score scale, low to high: each band's share of 0–100. */
const READINESS_SCALE: Array<{ band: ReadinessBand; from: number; to: number }> = [
  { band: "very_low", from: 0, to: 30 },
  { band: "low", from: 30, to: 50 },
  { band: "balanced", from: 50, to: 70 },
  { band: "high", from: 70, to: 85 },
  { band: "peak", from: 85, to: 100 },
]

/**
 * Readiness at a glance, in the same shape as the other area headers: a dial
 * with the score's arc, the band as a pill, the score, and HRV / resting HR.
 * Under it the 0–100 scale in its five bands, today's band lit and a marker
 * where the score sits.
 */
export function ReadinessHeader({
  readiness,
  hrvMs,
  restingHeartRate,
  trailing,
}: {
  readiness: number | null
  hrvMs: number | null
  restingHeartRate: number | null
  /** The area's More toggle; given, the HRV/RHR chips move under the score to make room. */
  trailing?: ReactNode
}) {
  const score =
    readiness != null && Number.isFinite(readiness) ? Math.max(0, Math.min(100, Math.round(readiness))) : null
  const band = readinessBand(score)
  const accent = band ? READINESS_BAND_ACCENT[band] : "#64748b"
  const hrv = hrvMs != null && Number.isFinite(hrvMs) ? Math.round(hrvMs) : null
  const rhr = restingHeartRate != null && Number.isFinite(restingHeartRate) ? Math.round(restingHeartRate) : null
  const radius = 21
  const circumference = 2 * Math.PI * radius
  const vitalChips = (
    <span
      className={cn(
        "flex shrink-0 gap-1 text-[11px] tabular-nums",
        trailing != null ? "flex-row self-center" : "flex-col items-end",
      )}
    >
      <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.07] bg-black/15 px-2 py-0.5">
        <Activity className="size-3" style={{ color: HRV_COLOR }} aria-hidden />
        <span className="font-semibold text-foreground">{hrv ?? "—"}</span>
        <span className="text-muted-foreground">ms</span>
      </span>
      <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.07] bg-black/15 px-2 py-0.5">
        <Heart className="size-3" style={{ color: HEART_COLOR }} aria-hidden />
        <span className="font-semibold text-foreground">{rhr ?? "—"}</span>
        <span className="text-muted-foreground">bpm</span>
      </span>
    </span>
  )

  return (
    <div className="relative z-10 w-full min-w-0 px-1 py-1">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="relative grid size-[var(--hub-protocol-glyph)] shrink-0 place-items-center"
          role="img"
          aria-label={score != null ? `Readiness ${score} of 100` : "No readiness score yet"}
        >
          <svg viewBox="0 0 48 48" className="absolute inset-0 size-full -rotate-90" aria-hidden>
            <circle cx="24" cy="24" r={radius} fill="none" stroke="oklch(1 0 0 / 8%)" strokeWidth="3.5" />
            {score != null && (
              <circle
                cx="24"
                cy="24"
                r={radius}
                fill="none"
                stroke={accent}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${(score / 100) * circumference} ${circumference}`}
                className="transition-[stroke-dasharray] duration-700 ease-out"
              />
            )}
          </svg>
          <span
            className="grid size-[62%] place-items-center rounded-full"
            style={{
              background: `color-mix(in srgb, ${accent} 13%, transparent)`,
              boxShadow: `0 0 18px color-mix(in srgb, ${accent} 22%, transparent)`,
              color: accent,
            }}
          >
            <HeartPulse className="size-[55%]" aria-hidden />
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <FeedAreaTitle color={accent}>Readiness</FeedAreaTitle>
          {/* The band sits beside the score; the vitals wrap under them on narrow phones. */}
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="flex items-baseline gap-1">
              <span className="text-xl font-semibold leading-none tracking-tight tabular-nums text-foreground">
                {score ?? "—"}
              </span>
              <span className="text-xs text-muted-foreground">/ 100</span>
            </span>
            {band && (
              <span
                className="shrink-0 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-semibold"
                style={{ color: accent, background: `color-mix(in srgb, ${accent} 14%, transparent)` }}
              >
                {READINESS_BAND_LABEL[band]}
              </span>
            )}
            {trailing != null && vitalChips}
          </span>
        </span>

        {trailing ?? vitalChips}
      </div>

      {/* The scale: five bands, today's lit, a marker at the score. */}
      <div className="mt-3" aria-hidden>
        <div className="relative flex h-1.5 gap-[3px]">
          {READINESS_SCALE.map(({ band: key, from, to }) => (
            <span
              key={key}
              className="rounded-full transition-opacity duration-500"
              style={{
                width: `${to - from}%`,
                background: READINESS_BAND_ACCENT[key],
                opacity: key === band ? 0.95 : 0.22,
                boxShadow: key === band ? `0 0 10px color-mix(in srgb, ${accent} 55%, transparent)` : undefined,
              }}
            />
          ))}
          {score != null && (
            <span
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white transition-[left] duration-700 ease-out"
              style={{ left: `${score}%`, borderColor: accent, boxShadow: `0 0 8px ${accent}` }}
            />
          )}
        </div>
        <div className="mt-1 flex text-[9px] text-muted-foreground/60">
          {READINESS_SCALE.map(({ band: key, from, to }) => (
            <span
              key={key}
              className={cn("truncate text-center", key === band && "font-semibold")}
              style={{ width: `${to - from}%`, color: key === band ? accent : undefined }}
            >
              {READINESS_BAND_LABEL[key]}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

export function HeartDetail({
  vitals,
  ready,
  hrvMs,
  restingHeartRate,
  date,
  startHour,
  isToday,
}: {
  vitals: VitalsDay | null
  /** False while the day's vitals are still loading. */
  ready: boolean
  /** Dashboard values, used until (or instead of) the vitals payload. */
  hrvMs: number | null
  restingHeartRate: number | null
  /** Viewed day, yyyy-MM-dd. */
  date: string
  /** Hour the tracking day starts (5 = 5am). */
  startHour: number
  isToday: boolean
}) {
  const gradientId = useId()
  const samples = vitals?.samples ?? []
  const dayStart = parseLocalDate(date).getTime() + startHour * 60 * 60 * 1000

  // 15-minute buckets across the tracking day: mean for the line, max for the peak.
  const buckets = Array.from({ length: HEART_BUCKETS }, () => ({ sum: 0, count: 0, max: 0, min: Infinity }))
  for (const sample of samples) {
    const index = Math.floor(((new Date(sample.time).getTime() - dayStart) / DAY_MS) * HEART_BUCKETS)
    if (index < 0 || index >= HEART_BUCKETS || !Number.isFinite(sample.bpm) || sample.bpm <= 0) continue
    buckets[index].sum += sample.bpm
    buckets[index].count += 1
    buckets[index].max = Math.max(buckets[index].max, sample.bpm)
    buckets[index].min = Math.min(buckets[index].min, sample.bpm)
  }
  const filled = buckets
    .map((bucket, index) => ({ index, bpm: bucket.count ? bucket.sum / bucket.count : 0, max: bucket.max, min: bucket.min }))
    .filter((bucket) => bucket.bpm > 0)
  const sampled = filled.map((bucket) => bucket.bpm)
  const round = (value: number | null | undefined) =>
    value != null && Number.isFinite(value) ? Math.round(value) : null

  const resting = round(vitals?.restingHeartRate ?? restingHeartRate)
  const hrv = round(vitals?.hrvMs ?? hrvMs)
  const average = round(
    vitals?.hrAvg ?? (sampled.length ? sampled.reduce((sum, bpm) => sum + bpm, 0) / sampled.length : null),
  )
  // The day summary and the samples can disagree by a few beats: the spoken summary takes the true
  // extremes of both, while the marks on the chart name the readings they sit on.
  const extreme = (pick: (...values: number[]) => number, values: (number | null | undefined)[]) => {
    const known = values.filter((value): value is number => value != null && Number.isFinite(value) && value > 0)
    return known.length ? Math.round(pick(...known)) : null
  }
  const peak = extreme(Math.max, [vitals?.hrMax, ...filled.map((bucket) => bucket.max)])
  const lowest = extreme(Math.min, [vitals?.hrMin, ...filled.map((bucket) => bucket.min)])

  // What's normal for this person: the other days in the last two weeks.
  const usualDays = (vitals?.trend14 ?? [])
    .filter((day) => day.date !== date)
    .sort((a, b) => a.date.localeCompare(b.date))
  const hrvUsual = compareToUsual(hrv, usualDays.map((day) => day.hrvMs), { higherIsBetter: true, tolerance: 5 })
  const restingUsual = compareToUsual(resting, usualDays.map((day) => day.restingHeartRate), {
    higherIsBetter: false,
    tolerance: 2,
  })
  const trendDates = [...usualDays.map((day) => day.date), date]
  const restingSeries = [...usualDays.map((day) => day.restingHeartRate), resting]
  const hrvSeries = [...usualDays.map((day) => day.hrvMs), hrv]

  // A tapped tile grows its full-size chart under the pair; the last one shown
  // stays mounted while it closes, so it does not blank mid-collapse.
  const [zoom, setZoom] = useState<"resting" | "hrv" | null>(null)
  const [zoomShown, setZoomShown] = useState<"resting" | "hrv" | null>(null)
  const zoomId = useId()
  const toggleZoom = (metric: "resting" | "hrv") => {
    if (zoom === metric) {
      setZoom(null)
      return
    }
    setZoom(metric)
    setZoomShown(metric)
  }
  useEffect(() => {
    if (!zoom) return
    const timer = window.setTimeout(() => revealInFeed(document.getElementById(zoomId)), HUB_MOTION_MS * 0.6)
    return () => window.clearTimeout(timer)
  }, [zoom, zoomId])

  // Chart geometry in a 0–100 box; the SVG stretches to the plot. The day's low sits a fifth of
  // the way up, which leaves room under it for its label.
  const ceiling = Math.max(...filled.map((bucket) => bucket.max), 0) + 10
  const base = Math.min(...filled.map((bucket) => bucket.min), resting ?? Infinity)
  const floor = (base - 0.2 * ceiling) / 0.8
  const x = (index: number) => ((index + 0.5) / HEART_BUCKETS) * 100
  const y = (bpm: number) => 100 - ((bpm - floor) / Math.max(ceiling - floor, 1)) * 100
  const peakBucket = filled.reduce<(typeof filled)[number] | null>(
    (best, bucket) => (best == null || bucket.max > best.max ? bucket : best),
    null,
  )
  const hasChart = filled.length > 1
  const lowBucket = filled.reduce<(typeof filled)[number] | null>(
    (best, bucket) => (best == null || bucket.min < best.min ? bucket : best),
    null,
  )
  // The line is each stretch's mean, except where the day's peak and low happened: there it reaches
  // the reading itself, so the marks sit on the line instead of floating off a short spike's mean.
  const plotted = (bucket: (typeof filled)[number]) =>
    bucket.index === peakBucket?.index ? bucket.max : bucket.index === lowBucket?.index ? bucket.min : bucket.bpm
  let line = ""
  let area = ""
  let runStart = -1
  filled.forEach((bucket, position) => {
    const previous = filled[position - 1]
    // A gap of more than 45 minutes (watch off) breaks the line instead of bridging it.
    const joined = previous != null && bucket.index - previous.index <= 3
    const point = `${x(bucket.index).toFixed(2)},${y(plotted(bucket)).toFixed(2)}`
    if (!joined) {
      if (previous) area += ` L${x(previous.index).toFixed(2)},100 L${x(runStart).toFixed(2)},100 Z`
      runStart = bucket.index
      line += ` M${point}`
      area += ` M${point}`
    } else {
      line += ` L${point}`
      area += ` L${point}`
    }
  })
  if (filled.length) {
    area += ` L${x(filled[filled.length - 1].index).toFixed(2)},100 L${x(runStart).toFixed(2)},100 Z`
  }

  return (
    <FeedDetailCard accent={HEART_COLOR}>
      <DetailHeading title={isToday ? "Heart rate today" : "Heart rate that day"}>
        {average != null ? (
          <>
            avg <span className="font-semibold text-foreground">{average}</span> bpm
          </>
        ) : null}
      </DetailHeading>

      {hasChart ? (
        <>
          <div
            className="relative mt-5 h-24"
            role="img"
            aria-label={`Heart rate across the day from ${hourLabel(startHour)}: lowest ${lowest ?? "unknown"}, average ${average ?? "unknown"}, peak ${peak ?? "unknown"} beats per minute.`}
          >
            <svg
              className="feed-wipe-x absolute inset-0 size-full overflow-visible"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={HEART_COLOR} stopOpacity="0.34" />
                  <stop offset="100%" stopColor={HEART_COLOR} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={area} fill={`url(#${gradientId})`} />
              <path
                d={line}
                fill="none"
                stroke={HEART_COLOR}
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {resting != null && resting > floor && (
              <div
                className="feed-fade pointer-events-none absolute inset-x-0 h-px"
                style={{ top: `${y(resting)}%` }}
                aria-hidden
              >
                <div className="h-0 border-t border-dashed border-white/35" />
                <span className="absolute -top-3.5 right-0 rounded bg-background/80 px-1 text-[8px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Resting {resting}
                </span>
              </div>
            )}
            {/* The day's two extremes, named where they happened. */}
            {peakBucket && (
              <div
                className="feed-fade pointer-events-none absolute"
                style={
                  { left: `${x(peakBucket.index)}%`, top: `${y(peakBucket.max)}%`, "--i": 1, "--feed-step": 0.5, "--feed-span": 0.5 } as Vars
                }
                aria-hidden
              >
                <span
                  className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ background: HEART_COLOR, boxShadow: `0 0 10px ${HEART_COLOR}` }}
                />
                <span
                  className={cn(
                    "absolute -top-4 whitespace-nowrap text-[10px] font-semibold tabular-nums text-foreground",
                    x(peakBucket.index) > 75 ? "right-1.5" : "left-1.5",
                  )}
                >
                  {Math.round(peakBucket.max)} <span className="font-medium text-muted-foreground">peak</span>
                </span>
              </div>
            )}
            {lowBucket && lowBucket.index !== peakBucket?.index && (
              <div
                className="feed-fade pointer-events-none absolute"
                style={
                  { left: `${x(lowBucket.index)}%`, top: `${y(lowBucket.min)}%`, "--i": 1, "--feed-step": 0.5, "--feed-span": 0.5 } as Vars
                }
                aria-hidden
              >
                <span
                  className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] bg-background"
                  style={{ borderColor: HEART_COLOR }}
                />
                <span
                  className={cn(
                    "absolute top-1 whitespace-nowrap text-[10px] font-semibold tabular-nums text-foreground",
                    x(lowBucket.index) > 75 ? "right-1.5" : "left-1.5",
                  )}
                >
                  {Math.round(lowBucket.min)} <span className="font-medium text-muted-foreground">low</span>
                </span>
              </div>
            )}
          </div>
          <div className="mt-1.5 flex justify-between text-[9px] tabular-nums text-muted-foreground/60" aria-hidden>
            {[0, 6, 12, 18, 24].map((offset) => (
              <span key={offset}>{hourLabel(startHour + offset)}</span>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[11px] leading-relaxed text-muted-foreground">
          {!ready
            ? "Loading heart rate…"
            : vitals?.hasConnection
              ? "No heart-rate samples synced for this day yet."
              : "Connect a wearable in Settings to see your heart rate through the day."}
        </p>
      )}

      {/* The two overnight signals of recovery, side by side, each drawn against the person's own usual. */}
      <div className="mt-4 grid grid-cols-2 gap-2" style={{ "--feed-step": 0.12, "--feed-span": 0.12 } as Vars}>
        <VitalTile
          index={0}
          label="Resting HR"
          icon={Heart}
          color={HEART_COLOR}
          value={resting}
          unit="bpm"
          comparison={restingUsual}
          series={restingSeries}
          dates={trendDates}
          chart="line"
          zoom={{ open: zoom === "resting", controls: zoomId, onToggle: () => toggleZoom("resting") }}
        />
        <VitalTile
          index={1}
          label="HRV"
          icon={Activity}
          color={HRV_COLOR}
          value={hrv}
          unit="ms"
          comparison={hrvUsual}
          series={hrvSeries}
          dates={trendDates}
          chart="bars"
          zoom={{ open: zoom === "hrv", controls: zoomId, onToggle: () => toggleZoom("hrv") }}
        />
      </div>
      <HubCollapse open={zoom != null} className={cn(zoom != null && "mt-2")}>
        <div id={zoomId} inert={zoom == null}>
          {zoomShown === "resting" && (
            <FeedTrendChart
              key={`resting-${date}`}
              title="Resting heart rate"
              span={`Last ${trendDates.length} nights`}
              unit="bpm"
              color={HEART_COLOR}
              kind="line"
              points={trendDates.map((day, at) => ({ date: day, value: restingSeries[at] ?? null }))}
              usual={restingUsual}
              todayDate={isToday ? date : undefined}
              onClose={() => setZoom(null)}
            />
          )}
          {zoomShown === "hrv" && (
            <FeedTrendChart
              key={`hrv-${date}`}
              title="Heart rate variability"
              span={`Last ${trendDates.length} nights`}
              unit="ms"
              color={HRV_COLOR}
              kind="bars"
              points={trendDates.map((day, at) => ({ date: day, value: hrvSeries[at] ?? null }))}
              usual={hrvUsual}
              todayDate={isToday ? date : undefined}
              onClose={() => setZoom(null)}
            />
          )}
        </div>
      </HubCollapse>

    </FeedDetailCard>
  )
}

/* ── Steps: the day by the hour ──────────────────────────────────────── */

export function StepsDetail({
  hourly,
  startHour,
  today,
  goal,
  last7,
  isToday,
  onLog,
}: {
  hourly: number[] | undefined
  /** Hour the tracking day starts (5 = 5am). */
  startHour: number
  today: number
  goal: number
  last7: number[]
  isToday: boolean
  /** Open the quick log for steps. */
  onLog: () => void
}) {
  const values = Array.from({ length: 24 }, (_, index) => {
    const value = Number(hourly?.[index] ?? 0)
    return Number.isFinite(value) && value > 0 ? value : 0
  })
  const synced = values.reduce((sum, value) => sum + value, 0)
  const peak = Math.max(...values, 1)
  const peakIndex = values.indexOf(Math.max(...values))
  const nowIndex = isToday ? (new Date().getHours() - startHour + 24) % 24 : 23
  const remaining = Math.max(0, Math.round(goal - today))
  const logged = last7.filter((value) => value > 0)
  const average = logged.length ? Math.round(logged.reduce((sum, value) => sum + value, 0) / logged.length) : 0

  // Running total, on its own scale: the line climbs toward the dashed goal.
  // Steps with no hour (manual logs) lift the whole line, so it ends at the
  // day's real total rather than short of a goal that was actually met.
  const ceiling = Math.max(goal, today, synced, 1) * 1.08
  const line: string[] = []
  values.reduce((total, value, index) => {
    const next = total + value
    if (index <= nowIndex) {
      line.push(`${(((index + 0.5) / 24) * 100).toFixed(2)},${(100 - (next / ceiling) * 100).toFixed(2)}`)
    }
    return next
  }, Math.max(0, today - synced))

  return (
    <FeedDetailCard accent={STEPS_COLOR}>
      <DetailHeading title={isToday ? "Today by the hour" : "That day by the hour"}>
        <span className="font-semibold text-foreground">{Math.round(today).toLocaleString()}</span> /{" "}
        {goal.toLocaleString()}
      </DetailHeading>

      {synced > 0 ? (
        <>
          <div
            className="relative mt-5 h-24"
            style={{ "--feed-step": 0.028, "--feed-span": 0.65 } as Vars}
            role="img"
            aria-label={`Steps per hour from ${hourLabel(startHour)}. Busiest hour ${hourLabel(startHour + peakIndex)} with ${Math.round(peak).toLocaleString()} steps.`}
          >
            <div className="absolute inset-0 flex items-end gap-[2px]">
              {values.map((value, index) => (
                <span
                  key={index}
                  className="feed-grow-y min-w-0 flex-1 rounded-t-[3px]"
                  style={
                    {
                      "--i": index,
                      height: value > 0 ? `${Math.max(7, (value / peak) * 100)}%` : "2px",
                      background:
                        value > 0
                          ? `linear-gradient(180deg, color-mix(in srgb, ${STEPS_COLOR} 70%, white), ${STEPS_COLOR})`
                          : "oklch(1 0 0 / 12%)",
                      opacity: index > nowIndex ? 0.35 : index === peakIndex ? 1 : 0.72,
                      boxShadow:
                        index === peakIndex ? `0 0 12px color-mix(in srgb, ${STEPS_COLOR} 55%, transparent)` : undefined,
                    } as Vars
                  }
                />
              ))}
            </div>
            <GoalLine bottom={`${(goal / ceiling) * 100}%`} label="Goal" />
            {line.length > 1 && (
              <svg
                className="feed-wipe-x pointer-events-none absolute inset-0 size-full overflow-visible"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden
              >
                <polyline
                  points={line.join(" ")}
                  fill="none"
                  stroke="oklch(0.97 0.01 150)"
                  strokeOpacity="0.85"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
          </div>
          <div className="mt-1.5 flex justify-between text-[9px] tabular-nums text-muted-foreground/60" aria-hidden>
            {[0, 6, 12, 18, 24].map((offset) => (
              <span key={offset}>{hourLabel(startHour + offset)}</span>
            ))}
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground/75" aria-hidden>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-1 rounded-[2px]" style={{ background: STEPS_COLOR }} />
              Per hour
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-[2px] w-3 rounded-full bg-white/80" />
              Running total
            </span>
          </p>
        </>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[11px] text-muted-foreground">
          No hour-by-hour sync for this day yet.
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2 max-[359px]:gap-1.5" style={{ "--feed-step": 0.08, "--feed-span": 0.16 } as Vars}>
        <MiniStat
          index={0}
          label="To goal"
          value={remaining > 0 ? remaining.toLocaleString() : "Met"}
          detail={remaining > 0 ? "steps left" : "goal hit"}
        />
        <MiniStat index={1} label="7-day avg" value={average ? average.toLocaleString() : "—"} detail="per day" />
        <MiniStat
          index={2}
          label="Busiest"
          value={synced > 0 ? hourLabel(startHour + peakIndex) : "—"}
          detail={synced > 0 ? `${peak >= 1000 ? `${(peak / 1000).toFixed(1)}k` : Math.round(peak)} steps` : "no sync"}
        />
      </div>

      <FeedOpenButton color={STEPS_COLOR} onClick={onLog} className="mt-3" icon={Plus}>
        Log steps
      </FeedOpenButton>
    </FeedDetailCard>
  )
}

/* ── Sleep: the last seven nights ────────────────────────────────────── */

export function SleepDetail({
  last7,
  labels,
  goal,
}: {
  last7: number[]
  labels: string[]
  goal: number
}) {
  const ceiling = Math.max(goal * 1.18, ...last7, 1)
  const lastIndex = last7.length - 1
  const logged = last7.filter((value) => value > 0)

  return (
    <FeedDetailCard accent={SLEEP_COLOR}>
      <DetailHeading title="Last 7 nights">
        {logged.length ? (
          <>
            <span className="font-semibold text-foreground">
              {last7.filter((value) => value >= goal).length}
            </span>{" "}
            of {last7.length} at goal
          </>
        ) : (
          "Nothing logged"
        )}
      </DetailHeading>

      <div
        className="relative mt-6 h-24"
        style={{ "--feed-step": 0.07, "--feed-span": 0.42 } as Vars}
        role="img"
        aria-label={`Hours slept on each of the last ${last7.length} nights against a ${goal} hour goal: ${last7
          .map((value) => (value > 0 ? value.toFixed(1) : "none"))
          .join(", ")}`}
      >
        <GoalLine bottom={`${(goal / ceiling) * 100}%`} label={`${goal}h goal`} />
        <div
          className="absolute inset-0 grid items-end gap-1.5 sm:gap-2.5"
          style={{ gridTemplateColumns: `repeat(${last7.length}, minmax(0, 1fr))` }}
        >
          {last7.map((hours, index) => {
            const height = (hours / ceiling) * 100
            const met = hours >= goal
            return (
              <div key={index} className="relative h-full" style={{ "--i": index } as Vars}>
                {hours > 0 ? (
                  <>
                    <span
                      className="feed-fade absolute inset-x-0 z-20 text-center text-[10px] font-medium tabular-nums text-foreground/85 [text-shadow:0_0_3px_var(--background),0_0_6px_var(--background),0_0_6px_var(--background)]"
                      style={{ bottom: `calc(${height}% + 3px)` }}
                    >
                      {hours.toFixed(1)}
                    </span>
                    <span
                      className={cn(
                        "feed-grow-y absolute inset-x-0 bottom-0 mx-auto max-w-10 rounded-lg",
                        index === lastIndex && "ring-1 ring-white/45",
                      )}
                      style={{
                        height: `${height}%`,
                        background: met
                          ? `linear-gradient(180deg, #c7d2fe, ${SLEEP_COLOR} 55%, #4f46e5)`
                          : `linear-gradient(180deg, color-mix(in srgb, ${SLEEP_COLOR} 60%, transparent), color-mix(in srgb, #4f46e5 38%, transparent))`,
                        boxShadow: met ? "0 0 14px rgb(129 140 248 / 35%)" : undefined,
                      }}
                    />
                  </>
                ) : (
                  <span className="absolute inset-x-0 bottom-0 mx-auto h-1 max-w-10 rounded-full bg-white/10" />
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div
        className="mt-1.5 grid gap-1.5 text-center text-[10px] text-muted-foreground/70 sm:gap-2.5"
        style={{ gridTemplateColumns: `repeat(${last7.length}, minmax(0, 1fr))` }}
        aria-hidden
      >
        {last7.map((_, index) => (
          <span key={index} className={cn(index === lastIndex && "font-semibold text-foreground")}>
            {labels[index] ?? ""}
          </span>
        ))}
      </div>

    </FeedDetailCard>
  )
}

/* ── Training: this week or rotation ─────────────────────────────────── */

export function TrainingDetail({
  values,
  labels,
  dayIndex,
  count,
  goal,
  rotation,
  planned,
}: {
  /** Sessions logged on each day of the current week / rotation. */
  values: number[]
  labels: string[]
  /** Index of the viewed day within the period. */
  dayIndex: number
  count: number
  goal: number
  rotation: boolean
  planned: Array<{ id: string; name: string }>
}) {
  const left = Math.max(0, goal - count)
  const segments = Math.max(goal, 1)

  return (
    <FeedDetailCard accent={TRAINING_COLOR}>
      <DetailHeading title={rotation ? "This rotation" : "This week"}>
        <span className="font-semibold text-foreground">{count}</span> of {goal} sessions
      </DetailHeading>

      <ol
        className="mt-3 grid gap-1 sm:gap-2"
        style={
          {
            gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))`,
            "--feed-step": 0.06,
            "--feed-span": 0.06 * Math.max(values.length - 1, 0),
          } as Vars
        }
      >
        {values.map((sessions, index) => {
          const done = sessions > 0
          const current = index === dayIndex
          const future = index > dayIndex
          return (
            <li
              key={index}
              className="feed-rise flex min-w-0 flex-col items-center gap-1"
              style={{ "--i": index } as Vars}
              aria-label={`${labels[index] ?? `Day ${index + 1}`}: ${
                done ? `${sessions} ${sessions === 1 ? "session" : "sessions"}` : future ? "upcoming" : "no session"
              }${current ? ", viewed day" : ""}`}
            >
              <span
                className={cn(
                  "grid aspect-square w-full max-w-9 place-items-center rounded-full border text-[11px] font-bold tabular-nums",
                  done
                    ? "border-transparent text-black"
                    : current
                      ? "border-dashed border-[#c4d632]/80 text-[#dce95c]"
                      : future
                        ? "border-white/[0.07] text-transparent"
                        : "border-white/10 text-muted-foreground/40",
                )}
                style={
                  done
                    ? {
                        background: `linear-gradient(160deg, #e3f06b, ${TRAINING_COLOR})`,
                        boxShadow: "0 0 12px rgb(196 214 50 / 35%)",
                      }
                    : undefined
                }
              >
                {done ? (
                  sessions > 1 ? (
                    sessions
                  ) : (
                    <Check className="size-3.5" strokeWidth={3} aria-hidden />
                  )
                ) : current ? (
                  <span className="size-1.5 rounded-full bg-[#c4d632]" aria-hidden />
                ) : future ? null : (
                  <span aria-hidden>·</span>
                )}
              </span>
              <span
                className={cn(
                  "truncate text-[10px]",
                  current ? "font-semibold text-foreground" : "text-muted-foreground/65",
                )}
                aria-hidden
              >
                {labels[index] ?? ""}
              </span>
            </li>
          )
        })}
      </ol>

      <div
        className="mt-3 flex gap-1"
        style={{ "--feed-step": 0.1, "--feed-span": 0.1 * (segments - 1) } as Vars}
        role="img"
        aria-label={`${count} of ${goal} sessions done`}
      >
        {Array.from({ length: segments }, (_, index) => (
          <span key={index} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
            {index < count && (
              <span
                className="feed-grow-x block h-full rounded-full"
                style={{ "--i": index, background: TRAINING_COLOR } as Vars}
              />
            )}
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[10px] text-muted-foreground">
        {left > 0
          ? `${left} more to hit your ${rotation ? "rotation" : "weekly"} goal`
          : `${rotation ? "Rotation" : "Weekly"} goal met`}
      </p>

      {planned.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {planned.map((plan) => (
            <li
              key={plan.id}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-[#c4d632]/20 bg-[#c4d632]/[0.06] px-2.5 py-2"
            >
              <Dumbbell className="size-3.5 shrink-0 text-[#dce95c]" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">{plan.name}</span>
              <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-[#dce95c]/80">
                Planned
              </span>
            </li>
          ))}
        </ul>
      )}

    </FeedDetailCard>
  )
}
