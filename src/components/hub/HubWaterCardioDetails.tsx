"use client"

import { useId, useState, useSyncExternalStore } from "react"
import {
  CalendarCheck,
  CalendarClock,
  Flame,
  HeartPulse,
  Loader2,
  Plus,
  Route,
} from "lucide-react"
import { FeedDetailCard, FeedMore, type FeedMoreState } from "@/components/hub/HubFeed"
import { HubCollapse } from "@/components/hub/HubMotion"
import { RemoveEntryButton } from "@/components/hub/RemoveEntryButton"
import { DetailHeading, GoalLine, MiniStat, StatChip, hourLabel, type Vars } from "@/components/hub/HubFeedDetails"
import { cardioActivityLabel, cardioSessionAverageBpm } from "@/lib/cardio"
import { shiftDayKey, type CardioSummary } from "@/lib/cardio-summary"
import { CARDIO_INTENSITY, type CardioIntensity, type CardioIntensityKey } from "@/lib/cardio-intensity"
import type { CardioSessionHeartRate } from "@/lib/cardio-session-heart-rate"
import { WATER_LOG_PRESETS } from "@/lib/water"
import { cn, parseLocalDate } from "@/lib/utils"

/**
 * Water and cardio, grown out of their hub feed sections. Like the other feed
 * charts, every mark reads the section's `--p` through the `feed-*` classes,
 * so they grow as the section scrolls open and shrink as it folds away.
 */

export const WATER_COLOR = "#22d3ee"
export const CARDIO_COLOR = "#facc15"
const DAY_MS = 24 * 60 * 60 * 1000
const METERS_PER_MILE = 1609.344

const ACTIVITY_COLOR: Record<string, string> = {
  cycling: "#facc15",
  running: "#fb923c",
  stair_stepper: "#a78bfa",
  elliptical: "#34d399",
  rowing: "#38bdf8",
  swimming: "#22d3ee",
  hiit: "#f87171",
  cardio: "#94a3b8",
}
const activityColor = (activity: string) => ACTIVITY_COLOR[activity] ?? "#94a3b8"

const ounces = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1))
const minutesText = (value: number) => String(Math.round(value))
const miles = (meters: number) => (meters / METERS_PER_MILE).toFixed(meters >= METERS_PER_MILE * 10 ? 0 : 1)
const clock = (iso: string) => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date
    .toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    .replace(/\s?([AP])M$/i, (_, half: string) => half.toLowerCase())
}
const weekdayLetter = (dayKey: string) =>
  parseLocalDate(dayKey).toLocaleDateString(undefined, { weekday: "narrow" })

/**
 * The current minute, or null on the server and during hydration — so anything
 * drawn from "now" renders the same on both sides first, then catches up.
 */
function subscribeToMinutes(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000)
  return () => window.clearInterval(timer)
}
function useCurrentMinute(): number | null {
  const minute = useSyncExternalStore(
    subscribeToMinutes,
    () => Math.floor(Date.now() / 60_000),
    () => null,
  )
  return minute == null ? null : minute * 60_000
}

/** Seven bars against a goal line: the shared week chart for both areas. */
function WeekBars({
  days,
  goal,
  goalLabel,
  color,
  deep,
  format,
  describe,
}: {
  days: Array<{ date: string; value: number }>
  goal: number
  goalLabel: string
  color: string
  /** Darker stop for the bar gradient. */
  deep: string
  format: (value: number) => string
  describe: string
}) {
  const ceiling = Math.max(goal * 1.18, ...days.map((day) => day.value), 1)
  const last = days.length - 1
  const columns = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }
  return (
    <>
      <div
        className="relative mt-6 h-20"
        style={{ "--feed-step": 0.07, "--feed-span": 0.42 } as Vars}
        role="img"
        aria-label={`${describe}: ${days.map((day) => (day.value > 0 ? format(day.value) : "none")).join(", ")}`}
      >
        <GoalLine bottom={`${(goal / ceiling) * 100}%`} label={goalLabel} />
        <div className="absolute inset-0 grid items-end gap-1.5 sm:gap-2.5" style={columns}>
          {days.map((day, index) => {
            const height = (day.value / ceiling) * 100
            const met = day.value >= goal
            return (
              <div key={day.date} className="relative h-full" style={{ "--i": index } as Vars}>
                {day.value > 0 ? (
                  <>
                    <span
                      className="feed-fade absolute inset-x-0 z-20 text-center text-[10px] font-medium tabular-nums text-foreground/85 [text-shadow:0_0_3px_var(--background),0_0_6px_var(--background),0_0_6px_var(--background)]"
                      style={{ bottom: `calc(${height}% + 3px)` }}
                    >
                      {format(day.value)}
                    </span>
                    <span
                      className={cn(
                        "feed-grow-y absolute inset-x-0 bottom-0 mx-auto max-w-10 rounded-lg",
                        index === last && "ring-1 ring-white/45",
                      )}
                      style={{
                        height: `${Math.max(height, 4)}%`,
                        background: met
                          ? `linear-gradient(180deg, color-mix(in srgb, ${color} 55%, white), ${color} 55%, ${deep})`
                          : `linear-gradient(180deg, color-mix(in srgb, ${color} 55%, transparent), color-mix(in srgb, ${deep} 40%, transparent))`,
                        boxShadow: met ? `0 0 14px color-mix(in srgb, ${color} 35%, transparent)` : undefined,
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
        style={columns}
        aria-hidden
      >
        {days.map((day, index) => (
          <span key={day.date} className={cn(index === last && "font-semibold text-foreground")}>
            {weekdayLetter(day.date)}
          </span>
        ))}
      </div>
    </>
  )
}

/* ── Water ───────────────────────────────────────────────────────────── */

export function WaterDetail({
  entries,
  totalOz,
  goalOz,
  history,
  date,
  isToday,
  busy,
  onAdd,
  more,
  onRemoveDrink,
}: {
  entries: Array<{ id: string; amountOz: number; createdAt: string }>
  totalOz: number
  goalOz: number
  /** Last seven days, oldest first; null until loaded. */
  history: Array<{ date: string; totalOz: number }> | null
  /** Viewed day, yyyy-MM-dd. */
  date: string
  isToday: boolean
  busy: boolean
  onAdd: (amountOz: number) => void
  /** The full view, opened from the More toggle in the water header. */
  more: FeedMoreState
  /** Deletes a drink logged by accident; resolves true once it is gone. */
  onRemoveDrink?: (id: string) => Promise<boolean>
}) {
  const gradientId = useId()
  // Removed drinks fold away at once; the reload that follows drops them for good.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set())
  const largestDrink = Math.max(...entries.map((entry) => entry.amountOz), 1)
  const dayStart = parseLocalDate(date).getTime()
  // Fraction of the day each drink landed at (logs entered later clamp to the day).
  const drinks = [...entries]
    .map((entry) => ({
      ...entry,
      at: Math.min(1, Math.max(0, (new Date(entry.createdAt).getTime() - dayStart) / DAY_MS)),
    }))
    .filter((entry) => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at)
  const now = useCurrentMinute()
  // Today's line runs up to the current minute; a past day's runs to midnight.
  const nowAt = !isToday ? 1 : now == null ? 0 : Math.min(1, Math.max(0, (now - dayStart) / DAY_MS))
  const end = Math.max(nowAt, drinks.at(-1)?.at ?? 0)
  const ceiling = Math.max(goalOz * 1.15, totalOz, 1)
  const y = (value: number) => 100 - (value / ceiling) * 100

  // A staircase: flat until each drink, then up by its size.
  const points: Array<{ id: string; x: number; y: number }> = []
  const steps = ["M0,100"]
  let running = 0
  for (const drink of drinks) {
    const x = (drink.at * 100).toFixed(2)
    steps.push(`L${x},${y(running).toFixed(2)}`)
    running += drink.amountOz
    steps.push(`L${x},${y(running).toFixed(2)}`)
    points.push({ id: drink.id, x: drink.at * 100, y: y(running) })
  }
  steps.push(`L${(end * 100).toFixed(2)},${y(running).toFixed(2)}`)
  const line = steps.join(" ")
  const area = `${line} L${(end * 100).toFixed(2)},100 Z`

  const remaining = Math.max(0, goalOz - totalOz)
  const days = (history ?? []).map((day) =>
    // Today's bar follows the live total, so a quick add moves it at once.
    day.date === date ? { date: day.date, value: totalOz } : { date: day.date, value: day.totalOz },
  )
  const logged = days.filter((day) => day.value > 0)
  const average = logged.length ? logged.reduce((sum, day) => sum + day.value, 0) / logged.length : 0
  const goalDays = days.filter((day) => day.value >= goalOz).length
  const lastDrink = entries[0]

  return (
    <>
    <FeedDetailCard accent={WATER_COLOR}>
      <DetailHeading title={isToday ? "Today's intake" : "Intake that day"}>
        <span className="font-semibold text-foreground">{ounces(totalOz)}</span> / {ounces(goalOz)} oz
      </DetailHeading>

      <div
        className="relative mt-5 h-20"
        role="img"
        aria-label={`Water through the day: ${ounces(totalOz)} of ${ounces(goalOz)} ounces across ${drinks.length} ${drinks.length === 1 ? "drink" : "drinks"}.`}
      >
        <GoalLine bottom={`${(goalOz / ceiling) * 100}%`} label="Goal" />
        <svg
          className="feed-wipe-x absolute inset-0 size-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={WATER_COLOR} stopOpacity="0.32" />
              <stop offset="100%" stopColor={WATER_COLOR} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gradientId})`} />
          <path
            d={line}
            fill="none"
            stroke={WATER_COLOR}
            strokeWidth="1.75"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="feed-wipe-x pointer-events-none absolute inset-0" aria-hidden>
          {points.map((point) => (
            <span
              key={point.id}
              className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: `${point.x}%`,
                top: `${point.y}%`,
                background: "#ecfeff",
                boxShadow: `0 0 8px ${WATER_COLOR}`,
              }}
            />
          ))}
        </div>
        <span className="absolute inset-x-0 bottom-0 h-px bg-white/10" aria-hidden />
      </div>
      <div className="mt-1.5 flex justify-between text-[9px] tabular-nums text-muted-foreground/60" aria-hidden>
        {[0, 6, 12, 18, 24].map((hour) => (
          <span key={hour}>{hourLabel(hour)}</span>
        ))}
      </div>

      {/* One tap logs a drink, right from the feed. */}
      <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {WATER_LOG_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={busy}
            onClick={() => onAdd(preset.amountOz)}
            aria-label={`Log ${preset.amountOz} ounces, ${preset.label}`}
            className="ui-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-cyan-200/15 bg-cyan-400/[0.07] py-1.5 pl-2 pr-3 text-[11px] text-cyan-50/90 transition-colors hover:border-cyan-200/30 hover:bg-cyan-400/[0.13] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin text-cyan-200/70" aria-hidden />
            ) : (
              <Plus className="size-3.5 shrink-0 text-cyan-200/70" aria-hidden />
            )}
            <span className="font-semibold tabular-nums">{preset.amountOz} oz</span>
            <span className="text-[10px] text-cyan-100/55">{preset.label.split(" / ")[0]}</span>
          </button>
        ))}
      </div>
    </FeedDetailCard>
    {/* Third size: the week and the numbers behind it. */}
    <FeedMore {...more} className="mt-3">
      <FeedDetailCard accent={WATER_COLOR}>
        {days.length > 0 && (
          <div>
            <DetailHeading title="Last 7 days">
              <span className="font-semibold text-foreground">{goalDays}</span> of {days.length} at goal
            </DetailHeading>
            <WeekBars
              days={days}
              goal={goalOz}
              goalLabel={`${ounces(goalOz)} oz`}
              color={WATER_COLOR}
              deep="#0284c7"
              format={(value) => String(Math.round(value))}
              describe={`Ounces of water on each of the last ${days.length} days against a ${ounces(goalOz)} ounce goal`}
            />
          </div>
        )}

        <div
          className="mt-3 grid grid-cols-3 gap-2 max-[359px]:gap-1.5"
          style={{ "--feed-step": 0.08, "--feed-span": 0.16 } as Vars}
        >
          <MiniStat
            index={0}
            label="To goal"
            value={remaining > 0 ? ounces(remaining) : "Met"}
            unit={remaining > 0 ? "oz" : undefined}
            detail={remaining > 0 ? `${Math.round((totalOz / Math.max(goalOz, 1)) * 100)}% there` : "goal hit"}
          />
          <MiniStat
            index={1}
            label="7-day avg"
            value={average > 0 ? String(Math.round(average)) : "—"}
            unit={average > 0 ? "oz" : undefined}
            detail="per day"
          />
          <MiniStat
            index={2}
            label="Drinks"
            value={entries.length}
            detail={lastDrink ? `last ${clock(lastDrink.createdAt)}` : "none yet"}
          />
        </div>

        {/* The day's drinks, newest first, each one removable if it was logged by accident. */}
        {entries.length > 0 && (
          <div className="mt-4">
            <DetailHeading title={isToday ? "Today's drinks" : "Drinks that day"}>
              <span className="font-semibold text-foreground">{entries.length}</span>{" "}
              {entries.length === 1 ? "drink" : "drinks"}
            </DetailHeading>
            <ul className="-mb-1 mt-2" style={{ "--feed-step": 0.05, "--feed-span": 0.3 } as Vars}>
              {entries.map((entry, index) => (
                <li key={entry.id} className="feed-rise" style={{ "--i": index } as Vars}>
                  <HubCollapse open={!removed.has(entry.id)}>
                    <div className="pb-1">
                      <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-black/15 py-1 pl-3 pr-1">
                        <span className="w-12 shrink-0 text-[13px] font-semibold tabular-nums text-foreground/92">
                          {ounces(entry.amountOz)}
                          <span className="ml-0.5 text-[10px] font-medium text-muted-foreground">oz</span>
                        </span>
                        {/* Each drink's size against the day's biggest. */}
                        <span className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.05]" aria-hidden>
                          <span
                            className="feed-grow-x absolute inset-y-0 left-0 rounded-full"
                            style={{
                              width: `${Math.max((entry.amountOz / largestDrink) * 100, 6)}%`,
                              background: `linear-gradient(90deg, #0284c7, ${WATER_COLOR})`,
                            }}
                          />
                        </span>
                        <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
                          {clock(entry.createdAt)}
                        </span>
                        {onRemoveDrink ? (
                          <RemoveEntryButton
                            what={`${ounces(entry.amountOz)} ounce drink at ${clock(entry.createdAt)}`}
                            onRemove={async () => {
                              const ok = await onRemoveDrink(entry.id)
                              if (ok) setRemoved((current) => new Set(current).add(entry.id))
                              return ok
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                  </HubCollapse>
                </li>
              ))}
            </ul>
          </div>
        )}

      </FeedDetailCard>
    </FeedMore>
    </>
  )
}

/* ── Cardio ──────────────────────────────────────────────────────────── */

export interface CardioDetailSession {
  id: string
  activityType: string
  displayName: string | null
  minutes: number
  calories: number | null
  distanceMeters: number | null
  avgHeartRate: number | null
  startTime: string
  heartRate?: CardioSessionHeartRate
  /** LISS, tempo, HIIT, … from heart rate (see classifyCardioIntensity). */
  intensity?: CardioIntensity | null
}

/** A session's type as a small coloured tag: LISS, Tempo, HIIT, … */
function IntensityTag({ intensity, className }: { intensity: CardioIntensityKey; className?: string }) {
  const { label, color, meaning } = CARDIO_INTENSITY[intensity]
  return (
    <span
      className={cn("shrink-0 rounded-full border px-1.5 py-px text-[10px] font-bold tracking-wide", className)}
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
      }}
      title={meaning}
    >
      {label}
    </span>
  )
}

/** The zone a share of time is spent in, as a horizontal strip of zone colours. */
function ZoneStrip({ zones, label }: { zones: Array<{ key: string; color: string; minutes: number }>; label: string }) {
  const total = zones.reduce((sum, zone) => sum + zone.minutes, 0)
  if (total <= 0) return null
  return (
    <div className="feed-grow-x mt-2 flex h-1.5 gap-px overflow-hidden rounded-full bg-white/[0.06]" role="img" aria-label={label}>
      {zones
        .filter((zone) => zone.minutes > 0)
        .map((zone) => (
          <span key={zone.key} style={{ width: `${(zone.minutes / total) * 100}%`, background: zone.color }} />
        ))}
    </div>
  )
}

/** Which session type time in each zone points to, shown beside the zone. */
const ZONE_POINTS_TO: Record<string, CardioIntensityKey> = {
  LIGHT: "recovery",
  MODERATE: "liss",
  VIGOROUS: "tempo",
  PEAK: "hiit",
}

const dayName = (dayKey: string, today: string) => {
  if (dayKey === today) return "Today"
  if (dayKey === shiftDayKey(today, -1)) return "Yesterday"
  return parseLocalDate(dayKey).toLocaleDateString(undefined, { weekday: "short" })
}

function SessionFacts({
  minutes,
  distanceMeters,
  bpm,
  calories,
}: {
  minutes: number
  distanceMeters: number | null
  bpm: number | null
  calories: number | null
}) {
  const facts = [
    `${minutesText(minutes)} min`,
    distanceMeters != null && distanceMeters > 0 ? `${miles(distanceMeters)} mi` : null,
    bpm != null ? `${bpm} bpm` : null,
    calories != null && calories > 0 ? `${Math.round(calories)} cal` : null,
  ].filter(Boolean)
  return <>{facts.join(" · ")}</>
}

/**
 * Whether cardio has a full view to show (zones, sessions or an activity mix);
 * the header only offers More when it does.
 */
export function cardioHasMore(
  sessions: CardioDetailSession[],
  summary: CardioSummary | null,
  date: string,
): boolean {
  const week = summary?.week
  return (
    sessions.length > 0 ||
    (week?.sessionList ?? []).some((session) => session.date !== date) ||
    (week?.byActivity ?? []).length > 0 ||
    (week?.zones ?? []).some((zone) => zone.minutes > 0)
  )
}

export function CardioDetail({
  sessions,
  totalMinutes,
  goalMinutes,
  plannedText,
  summary,
  date,
  isToday,
  more,
  onRemoveSession,
}: {
  /** The viewed day's sessions, newest first. */
  sessions: CardioDetailSession[]
  totalMinutes: number
  goalMinutes: number
  /** e.g. "30 min cardio" when the day has cardio planned but not logged. */
  plannedText: string | null
  /** The week's summary; null until loaded. */
  summary: CardioSummary | null
  date: string
  isToday: boolean
  /** The full view, opened from the More toggle in the cardio header. */
  more: FeedMoreState
  /** Deletes a session logged by accident; resolves true once it is gone. */
  onRemoveSession?: (id: string) => Promise<boolean>
}) {
  const week = summary?.week
  // Removed sessions fold away at once; the reload that follows drops them for good.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set())
  // The viewed day's bar follows the live total, so a new log moves it at once.
  const days = (week?.days ?? []).map((day) => ({
    date: day.date,
    value: day.date === date ? Math.max(day.minutes, totalMinutes) : day.minutes,
  }))
  const weekMinutes = days.reduce((sum, day) => sum + day.value, 0)
  const goalDays = days.filter((day) => day.value >= goalMinutes).length
  const mix = week?.byActivity ?? []
  const types = week?.byIntensity ?? []
  const typedMinutes = types.reduce((sum, type) => sum + type.minutes, 0)
  const zoneRows = week?.zones ?? []
  const zoneMax = Math.max(...zoneRows.map((zone) => zone.minutes), 0)
  const zoneColor = new Map(zoneRows.map((zone) => [zone.key, zone.color]))

  // This week's sessions, newest first: the viewed day from the live list (so a new log shows at
  // once), the other days from the summary.
  const rows = [
    ...sessions.map((session) => ({
      id: session.id,
      day: date,
      startTime: session.startTime,
      name: session.displayName?.trim() || cardioActivityLabel(session.activityType),
      activityType: session.activityType,
      minutes: session.minutes,
      bpm: cardioSessionAverageBpm(session),
      calories: session.calories,
      distanceMeters: session.distanceMeters,
      intensity: session.intensity?.key ?? null,
      zones: (session.heartRate?.zones ?? []).map(({ key, color, minutes }) => ({ key, color, minutes })),
    })),
    ...(week?.sessionList ?? [])
      .filter((session) => session.date !== date)
      .map((session) => ({
        id: session.id,
        day: session.date,
        startTime: session.startTime,
        name: session.label,
        activityType: session.activityType,
        minutes: session.minutes,
        bpm: session.avgHeartRate,
        calories: session.calories,
        distanceMeters: session.distanceMeters,
        intensity: session.intensity,
        zones: Object.entries(session.zoneMinutes).map(([key, minutes]) => ({
          key,
          color: zoneColor.get(key) ?? "#94a3b8",
          minutes,
        })),
      })),
  ].slice(0, 6)
  const hasWeekChips =
    week != null &&
    (week.avgHeartRate != null || week.calories > 0 || week.distanceMeters > 0 || (summary?.streakDays ?? 0) > 1)

  const hasMore = cardioHasMore(sessions, summary, date)

  return (
    <>
    <FeedDetailCard accent={CARDIO_COLOR}>
      <DetailHeading title="This week">
        {days.length > 0 ? (
          <>
            <span className="font-semibold text-foreground">{minutesText(weekMinutes)}</span> min ·{" "}
            <span className="font-semibold text-foreground">{goalDays}</span>/{days.length} at goal
          </>
        ) : null}
      </DetailHeading>

      {days.length > 0 ? (
        <WeekBars
          days={days}
          goal={goalMinutes}
          goalLabel={`${minutesText(goalMinutes)} min`}
          color={CARDIO_COLOR}
          deep="#ea580c"
          format={(value) => `${minutesText(value)}m`}
          describe={`Cardio minutes on each of the last ${days.length} days against a ${minutesText(goalMinutes)} minute goal`}
        />
      ) : (
        <div className="skeleton mt-4 h-24" aria-label="Loading cardio history" />
      )}

      {hasWeekChips && summary && week && (
        <ul className="mt-3.5 flex flex-wrap gap-1.5" style={{ "--feed-step": 0.08, "--feed-span": 0.24 } as Vars}>
          {week.avgHeartRate != null && (
            <StatChip index={0} icon={HeartPulse} color="#fb7185" value={`${week.avgHeartRate} bpm`} label="avg" />
          )}
          {week.calories > 0 && (
            <StatChip index={1} icon={Flame} color="#fb923c" value={`${week.calories.toLocaleString()} cal`} label="burned" />
          )}
          {week.distanceMeters > 0 && (
            <StatChip index={2} icon={Route} color="#38bdf8" value={`${miles(week.distanceMeters)} mi`} label="covered" />
          )}
          {summary.streakDays > 1 && (
            <StatChip index={3} icon={CalendarCheck} color={CARDIO_COLOR} value={`${summary.streakDays} days`} label="in a row" />
          )}
        </ul>
      )}

      {/* What kind of sessions the week was, each typed from its heart rate. */}
      {types.length > 0 && (
        <div className="mt-4">
          <DetailHeading title="Session types">
            <span className="font-semibold text-foreground">{types.reduce((sum, type) => sum + type.sessions, 0)}</span>{" "}
            typed by heart rate
          </DetailHeading>
          <div
            className="feed-grow-x mt-2.5 flex h-2.5 gap-px overflow-hidden rounded-full bg-white/[0.06]"
            role="img"
            aria-label={`Session types this week: ${types.map((type) => `${type.label} ${type.sessions} sessions, ${minutesText(type.minutes)} minutes`).join("; ")}`}
          >
            {types.map((type) => (
              <span
                key={type.key}
                style={{ width: `${typedMinutes > 0 ? (type.minutes / typedMinutes) * 100 : 0}%`, background: type.color }}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-hidden style={{ "--feed-step": 0.06, "--feed-span": 0.24 } as Vars}>
            {types.map((type, index) => (
              <li
                key={type.key}
                className="feed-rise flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/15 py-0.5 pl-1 pr-2.5 text-[11px]"
                style={{ "--i": index } as Vars}
              >
                <IntensityTag intensity={type.key} />
                <span className="font-semibold tabular-nums text-foreground">{type.sessions}×</span>
                <span className="tabular-nums text-muted-foreground">{minutesText(type.minutes)}m</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </FeedDetailCard>
    {/* Third size: time in each zone, every session typed, and the activity mix. */}
    {hasMore && (
      <FeedMore {...more} className="mt-3">
        <FeedDetailCard accent={CARDIO_COLOR} className="[&>*:first-child]:!mt-0">
          {/* Time in each heart-rate zone this week, with the person's bpm range for each. */}
          {zoneRows.length > 0 && zoneMax > 0 && (
            <div className="mt-4">
              <DetailHeading title="Heart-rate zones">
                <span className="font-semibold text-foreground">
                  {minutesText(zoneRows.reduce((sum, zone) => sum + zone.minutes, 0))}
                </span>{" "}
                min measured
              </DetailHeading>
              <ul
                className="mt-2.5 space-y-2"
                style={{ "--feed-step": 0.08, "--feed-span": 0.24 } as Vars}
                aria-label={`Minutes in each heart-rate zone this week: ${zoneRows.map((zone) => `${zone.label} ${minutesText(zone.minutes)}`).join(", ")}`}
              >
                {[...zoneRows].reverse().map((zone, index) => (
                  <li
                    key={zone.key}
                    className="grid grid-cols-[minmax(0,6.25rem)_minmax(0,1fr)_2.25rem] items-center gap-2.5 max-[359px]:grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_2rem] max-[359px]:gap-2"
                    style={{ "--i": index } as Vars}
                    aria-hidden
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[12px] font-medium text-foreground/90">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: zone.color }} />
                        <span className="truncate">{zone.label}</span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap pl-3.5 text-[10px] tabular-nums text-muted-foreground/75">
                        {zone.maxBpm == null ? `${zone.minBpm}+` : zone.minBpm <= 0 ? `<${zone.maxBpm + 1}` : `${zone.minBpm}–${zone.maxBpm}`}
                        <span
                          className="font-semibold"
                          style={{ color: CARDIO_INTENSITY[ZONE_POINTS_TO[zone.key] ?? "liss"].color }}
                        >
                          {CARDIO_INTENSITY[ZONE_POINTS_TO[zone.key] ?? "liss"].label}
                        </span>
                      </span>
                    </span>
                    <span className="relative h-2 overflow-hidden rounded-full bg-white/[0.06]">
                      <span
                        className="feed-grow-x absolute inset-y-0 left-0 rounded-full"
                        style={{
                          width: `${zone.minutes > 0 ? Math.max((zone.minutes / zoneMax) * 100, 3) : 0}%`,
                          background: zone.color,
                          boxShadow: `0 0 8px color-mix(in srgb, ${zone.color} 40%, transparent)`,
                        }}
                      />
                    </span>
                    <span className="text-right text-[11px] font-semibold tabular-nums text-foreground/90">
                      {minutesText(zone.minutes)}m
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Each session this week with its type, and its zones when a wearable recorded them. */}
          {(rows.length > 0 || plannedText) && (
            <div className="mt-4">
              <DetailHeading title="Sessions">
                {rows.length > 0 ? (
                  <>
                    <span className="font-semibold text-foreground">{week?.sessions ?? rows.length}</span> this week
                  </>
                ) : null}
              </DetailHeading>
              {plannedText && sessions.length === 0 && (
                <p className="mt-2 flex items-center gap-2 rounded-xl border border-dashed border-white/10 px-3 py-2.5 text-[12px]">
                  <CalendarClock className="size-3.5 shrink-0 text-amber-200/80" aria-hidden />
                  <span className="min-w-0 flex-1 font-medium text-foreground/90">{plannedText}</span>
                  <span className="shrink-0 rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    {isToday ? "Planned today" : "Planned"}
                  </span>
                </p>
              )}
              {rows.length > 0 && (
                <ul className="-mb-1.5 mt-2" style={{ "--feed-step": 0.08, "--feed-span": 0.4 } as Vars}>
                  {rows.map((row, index) => {
                    const when = dayName(row.day, isToday ? date : (summary?.week.days.at(-1)?.date ?? date))
                    return (
                      <li key={row.id} className="feed-rise" style={{ "--i": index } as Vars}>
                        <HubCollapse open={!removed.has(row.id)}>
                          <div className="pb-1.5">
                            <div className="flex items-start gap-1 rounded-xl border border-white/[0.07] bg-black/15 py-2 pl-3 pr-1.5">
                              <div className="min-w-0 flex-1">
                                {/* Name and type keep their full width; the day drops to its own line when it would squeeze them. */}
                                <div className="flex flex-wrap items-center justify-between gap-x-2">
                                  <p className="flex max-w-full shrink-0 items-center gap-1.5 text-[13px] font-medium text-foreground/92">
                                    <span
                                      aria-hidden
                                      className="size-1.5 shrink-0 rounded-full"
                                      style={{ background: activityColor(row.activityType) }}
                                    />
                                    <span className="truncate">{row.name}</span>
                                    {row.intensity && <IntensityTag intensity={row.intensity} />}
                                  </p>
                                  <p className="shrink-0 text-[10px] tabular-nums text-muted-foreground/70">
                                    {when}
                                    {row.startTime ? ` · ${clock(row.startTime)}` : ""}
                                  </p>
                                </div>
                                <p className="mt-0.5 truncate text-[11px] tabular-nums text-muted-foreground">
                                  <SessionFacts
                                    minutes={row.minutes}
                                    distanceMeters={row.distanceMeters}
                                    bpm={row.bpm}
                                    calories={row.calories}
                                  />
                                </p>
                                <ZoneStrip
                                  zones={row.zones}
                                  label={`Heart-rate zones: ${row.zones
                                    .filter((zone) => zone.minutes > 0)
                                    .map((zone) => `${zone.key.toLowerCase()} ${Math.round(zone.minutes)} minutes`)
                                    .join(", ")}`}
                                />
                              </div>
                              {onRemoveSession && (
                                <RemoveEntryButton
                                  className="-mt-1"
                                  what={`${row.name}, ${minutesText(row.minutes)} minutes, ${when}`}
                                  onRemove={async () => {
                                    const ok = await onRemoveSession(row.id)
                                    if (ok) setRemoved((current) => new Set(current).add(row.id))
                                    return ok
                                  }}
                                />
                              )}
                            </div>
                          </div>
                        </HubCollapse>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {/* What kind of cardio the week was made of. */}
          {mix.length > 0 && (
            <div className="mt-4">
              <DetailHeading title="Activities">
                <span className="font-semibold text-foreground">{mix.length}</span> this week
              </DetailHeading>
              <div
                className="feed-grow-x mt-2.5 flex h-2 gap-px overflow-hidden rounded-full bg-white/[0.06]"
                role="img"
                aria-label={`Cardio by activity this week: ${mix.map((entry) => `${entry.label} ${Math.round(entry.share * 100)} percent`).join(", ")}`}
              >
                {mix.map((entry) => (
                  <span
                    key={entry.activity}
                    style={{ width: `${entry.share * 100}%`, background: activityColor(entry.activity) }}
                  />
                ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-hidden>
                {mix.slice(0, 4).map((entry) => (
                  <li key={entry.activity} className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="size-2 rounded-full" style={{ background: activityColor(entry.activity) }} />
                    {entry.label}
                    <span className="font-semibold tabular-nums text-foreground">{Math.round(entry.share * 100)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

        </FeedDetailCard>
      </FeedMore>
    )}
    </>
  )
}
