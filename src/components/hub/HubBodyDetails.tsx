"use client"

import { useId } from "react"
import { addDays, format } from "date-fns"
import { CalendarDays, Check, Syringe, TrendingDown, TrendingUp } from "lucide-react"
import { FeedDetailCard, FeedOpenButton } from "@/components/hub/HubFeed"
import { DetailHeading, MiniStat, StatChip, type Vars } from "@/components/hub/HubFeedDetails"
import type { WeightFeed } from "@/components/hub/useHubFeedData"
import {
  compareToUsual,
  doseCycle,
  doseHistory,
  weightFeedWindow,
  weightFeedX,
  weightGoalProgress,
} from "@/lib/hub-body-feed"
import type { NextInjectionInfo } from "@/lib/hub-tile-prefs"
import { PEPTIDE_COLOR, injectionSiteLabel } from "@/lib/peptides"
import { cn, parseLocalDate } from "@/lib/utils"

/**
 * The Weight and Protocol cards that grow out of their hub feed sections.
 * Like the other feed details, every mark reads the section's `--p` through
 * the `feed-*` classes, so nothing here runs on a timer.
 */

const WEIGHT_COLOR = "#2dd4bf"

/** "−2.9", "+1.2" or "0": a change with a real minus sign. */
function signed(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits))
  if (rounded === 0) return "0"
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(digits).replace(/\.0+$/, "")}`
}

function trim(value: number): string {
  return String(Math.round(value * 10) / 10)
}

function dayLabel(ymd: string): string {
  return format(parseLocalDate(ymd), "MMM d")
}

const EMPTY_NOTE =
  "mt-3 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[11px] leading-relaxed text-muted-foreground"

/* ── Weight: the 30-day trend, the road to the goal ──────────────────── */

export function WeightDetail({
  weight,
  ready,
  onOpen,
}: {
  weight: WeightFeed | null
  /** False while the weight payload is still loading. */
  ready: boolean
  onOpen: () => void
}) {
  const gradientId = useId()
  const view = weightFeedWindow(weight?.points ?? [])
  const unit = weight?.unit ?? "lbs"
  /** "lbs" → "lb" for per-week rates. */
  const unitSingular = unit.replace(/s$/, "")
  const insight = weight?.insight ?? null
  const analytics = weight?.analytics ?? null
  const target = weight?.target ?? null
  const start = weight?.startValue ?? null
  const current = view.last
  const progress = weightGoalProgress({ start, current, target })
  const rate = analytics?.primaryRate ?? null
  const projection = analytics?.projection ?? null
  const hasChart = view.points.length > 1 && view.low != null && view.high != null

  // Chart geometry in a 0–100 box; the SVG stretches to the plot.
  const low = view.low ?? 0
  const high = view.high ?? 1
  const pad = Math.max(0.6, (high - low) * 0.2)
  const floor = low - pad
  const ceiling = high + pad
  const x = (date: string) => weightFeedX(view, date) * 100
  const y = (value: number) => 100 - ((value - floor) / (ceiling - floor)) * 100
  let line = ""
  for (const [index, point] of view.points.entries()) {
    line += `${index ? " L" : "M"}${x(point.date).toFixed(2)},${y(point.average).toFixed(2)}`
  }
  const lastPoint = view.points[view.points.length - 1]
  const area = hasChart
    ? `${line} L${x(lastPoint.date).toFixed(2)},100 L${x(view.points[0].date).toFixed(2)},100 Z`
    : ""
  const goalOnChart = target != null && target > floor && target < ceiling
  const middle = hasChart ? view.points[Math.floor(view.points.length / 2)].date : ""

  const remaining =
    progress?.remaining ?? (target != null && current != null ? Math.round(Math.abs(current - target) * 10) / 10 : null)
  let goalDetail = "no goal set"
  if (progress?.reached) goalDetail = "goal reached"
  else if (target != null) {
    if (projection?.etaDate) {
      const eta = parseLocalDate(projection.etaDate)
      // Within the year ahead the day is worth showing; further out, the month and year.
      const today = parseLocalDate(analytics?.today ?? view.to)
      const soon = eta.getTime() - today.getTime() < 330 * 86_400_000
      goalDetail = `by ${format(eta, soon ? "MMM d" : "MMM yyyy")}`
    } else if (projection?.blockedReason === "wrong-direction") goalDetail = "moving away"
    else if (projection?.blockedReason === "flat") goalDetail = "holding steady"
    else goalDetail = `goal ${trim(target)}`
  }

  return (
    <FeedDetailCard accent={WEIGHT_COLOR}>
      <DetailHeading title="Last 30 days">
        {view.change != null ? (
          <>
            <span className="font-semibold text-foreground">{signed(view.change)}</span> {unit} on trend
          </>
        ) : null}
      </DetailHeading>

      {hasChart ? (
        <>
          <div
            className="relative mt-5 h-24"
            role="img"
            aria-label={`Weight trend over the last 30 days: from ${trim(view.first ?? 0)} to ${trim(current ?? 0)} ${unit}, with ${view.weighIns} weigh-ins.`}
          >
            <svg
              className="feed-wipe-x absolute inset-0 size-full overflow-visible"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={WEIGHT_COLOR} stopOpacity="0.3" />
                  <stop offset="100%" stopColor={WEIGHT_COLOR} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={area} fill={`url(#${gradientId})`} />
              <path
                d={line}
                fill="none"
                stroke={WEIGHT_COLOR}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {/* Each weigh-in, around the smoothed line. */}
            <div className="feed-wipe-x pointer-events-none absolute -inset-1" aria-hidden>
              {/* The wipe box is a little larger than the plot so edge dots are not cut in half. */}
              <div className="absolute inset-1">
                {view.points.map((point) =>
                  point.raw == null ? null : (
                    <span
                      key={point.date}
                      className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40"
                      style={{ left: `${x(point.date)}%`, top: `${y(point.raw)}%` }}
                    />
                  ),
                )}
              </div>
            </div>
            {goalOnChart && target != null && (
              <div
                className="feed-fade pointer-events-none absolute inset-x-0 h-px"
                style={{ top: `${y(target)}%` }}
                aria-hidden
              >
                <div className="h-0 border-t-[1.5px] border-dashed border-amber-300/90" />
                <span className="absolute -top-3 left-0 text-[8px] font-semibold uppercase tracking-[0.14em] text-amber-300/85">
                  Goal {trim(target)}
                </span>
              </div>
            )}
            <div
              className="feed-fade pointer-events-none absolute"
              style={
                { left: `${x(lastPoint.date)}%`, top: `${y(lastPoint.average)}%`, "--i": 1, "--feed-step": 0.5, "--feed-span": 0.5 } as Vars
              }
              aria-hidden
            >
              <span
                className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ background: WEIGHT_COLOR, boxShadow: `0 0 10px ${WEIGHT_COLOR}` }}
              />
              <span className="absolute -top-5 right-1.5 rounded bg-background/70 px-1 text-[10px] font-semibold tabular-nums text-foreground">
                {trim(lastPoint.average)}
              </span>
            </div>
          </div>
          <div className="mt-1.5 flex justify-between text-[9px] tabular-nums text-muted-foreground/60" aria-hidden>
            <span>{dayLabel(view.from)}</span>
            <span>{dayLabel(middle)}</span>
            <span>{dayLabel(view.to)}</span>
          </div>
        </>
      ) : (
        <p className={EMPTY_NOTE}>
          {!ready
            ? "Loading weight…"
            : view.points.length
              ? "Log a few more weigh-ins to see your trend here."
              : "No weigh-ins yet. Log your weight above to start the trend."}
        </p>
      )}

      {progress && start != null && target != null && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-2 text-[10px] tabular-nums text-muted-foreground/75">
            <span>Start {trim(start)}</span>
            <span className="font-semibold text-foreground">
              {progress.reached ? "Goal reached" : `${Math.round(progress.fraction * 100)}% of the way`}
            </span>
            <span>Goal {trim(target)}</span>
          </div>
          <div
            className="relative mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"
            role="img"
            aria-label={`${Math.round(progress.fraction * 100)} percent of the way from ${trim(start)} to ${trim(target)} ${unit}`}
          >
            <div
              className="feed-grow-x absolute inset-y-0 left-0 rounded-full"
              style={{
                width: `${progress.fraction * 100}%`,
                background: `linear-gradient(90deg, color-mix(in srgb, ${WEIGHT_COLOR} 45%, transparent), ${WEIGHT_COLOR})`,
                boxShadow: `0 0 10px color-mix(in srgb, ${WEIGHT_COLOR} 45%, transparent)`,
              }}
            />
          </div>
        </div>
      )}

      {/* Two across on a narrow phone: "197.4 lbs" needs the room. */}
      <div
        className="mt-3 grid grid-cols-3 gap-2 max-[359px]:grid-cols-2 max-[359px]:gap-1.5"
        style={{ "--feed-step": 0.05, "--feed-span": 0.25 } as Vars}
      >
        <MiniStat
          index={0}
          label="Trend"
          value={current != null ? trim(current) : "—"}
          unit={current != null ? unit : undefined}
          detail={insight?.vsPreviousLb != null ? `${signed(insight.vsPreviousLb)} in 7 days` : "7-day average"}
        />
        <MiniStat
          index={1}
          label="Pace"
          value={rate ? signed(rate.lbPerWeek) : "—"}
          unit={rate ? `${unitSingular}/wk` : undefined}
          detail={rate ? `${rate.windowDays}-day rate` : "needs more data"}
        />
        <MiniStat
          index={2}
          label="To goal"
          value={progress?.reached ? "0" : remaining != null ? trim(remaining) : "—"}
          unit={remaining != null || progress?.reached ? unit : undefined}
          detail={goalDetail}
        />
        <MiniStat
          index={3}
          label="Since start"
          value={start != null && current != null ? signed(current - start) : "—"}
          unit={start != null && current != null ? unit : undefined}
          detail={start != null ? `from ${trim(start)}` : "no start set"}
        />
        <MiniStat
          index={4}
          label="Record low"
          value={insight?.recordLow != null ? trim(insight.recordLow) : "—"}
          unit={insight?.recordLow != null ? unit : undefined}
          detail={
            insight?.recordLowIsLatest
              ? "new low"
              : insight?.recordLowDate
                ? dayLabel(insight.recordLowDate)
                : "all time"
          }
        />
        <MiniStat
          index={5}
          label="Weigh-ins"
          value={view.weighIns}
          unit="/30"
          detail="days logged"
        />
      </div>

      <FeedOpenButton color={WEIGHT_COLOR} onClick={onOpen} className="mt-3">
        Open weight
      </FeedOpenButton>
    </FeedDetailCard>
  )
}

/* ── Protocol: where the dose cycle stands ───────────────────────────── */

type DoseEntry = { id?: string; injectedAt: string; doseMg: number; injectionSite?: string; compound?: string }

/** Doses and hunger logs drawn as bars. */
const RECENT_DOSES = 6
const RECENT_HUNGER = 7

export function ProtocolDetail({
  next,
  lastDoseMg,
  lastInjectedAt,
  todayMg,
  intervalDays,
  recentEntries,
  lastSiteUsed,
  dosedWeekCount,
  hungerLogs,
  onOpen,
}: {
  next: NextInjectionInfo | null
  lastDoseMg: number | null
  lastInjectedAt: string | null
  todayMg: number
  intervalDays: number
  /** Newest first. */
  recentEntries: DoseEntry[]
  lastSiteUsed: string | null
  /** Distinct weeks with a dose. */
  dosedWeekCount: number
  hungerLogs: Array<{ date: string; hungerLevel: number }>
  onOpen: () => void
}) {
  const cycle = next ? doseCycle(next.daysUntil, intervalDays) : null
  const late = next?.overdue ?? false
  const history = doseHistory(recentEntries)
  const doses = (history?.doses ?? []).slice(-RECENT_DOSES)
  const maxDose = Math.max(...doses.map((dose) => dose.doseMg), 0)
  const hunger = [...hungerLogs]
    .filter((log) => log.hungerLevel >= 1)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-RECENT_HUNGER)
  const latestHunger = hunger[hunger.length - 1]
  // Hunger against the days before it: lower is the protocol doing its job.
  const hungerUsual = latestHunger
    ? compareToUsual(
        latestHunger.hungerLevel,
        hunger.slice(0, -1).map((log) => log.hungerLevel),
        { higherIsBetter: false, tolerance: 1 },
      )
    : null
  const segments = cycle && cycle.interval <= 14 ? cycle.interval : 0
  const fill = late ? "var(--negative)" : PEPTIDE_COLOR
  // Older rows carry a long site name ("Abdomen — upper left"); the area is enough here.
  const site = lastSiteUsed ? injectionSiteLabel(lastSiteUsed).split(" — ")[0].toLowerCase() : null

  return (
    <FeedDetailCard accent={PEPTIDE_COLOR}>
      <DetailHeading title="This cycle">
        {todayMg > 0 ? (
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-200">
            <Check className="size-3" aria-hidden />
            Dosed today
          </span>
        ) : cycle ? (
          <>
            day <span className="font-semibold text-foreground">{Math.max(cycle.elapsed, 1)}</span> of {cycle.interval}
          </>
        ) : null}
      </DetailHeading>

      {cycle && next ? (
        <div className="mt-3">
          <div
            role="img"
            aria-label={
              late
                ? `Dose is ${cycle.late} ${cycle.late === 1 ? "day" : "days"} overdue`
                : `Day ${cycle.elapsed} of ${cycle.interval} in the dose cycle`
            }
          >
            {segments ? (
              <div
                className="grid gap-1"
                style={
                  {
                    gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))`,
                    "--feed-step": 0.07,
                    "--feed-span": 0.07 * Math.max(segments - 1, 0),
                  } as Vars
                }
              >
                {Array.from({ length: segments }, (_, index) => (
                  <span key={index} className="relative h-2 overflow-hidden rounded-full bg-white/[0.07]">
                    {index < cycle.elapsed && (
                      <span
                        className="feed-grow-x absolute inset-0 rounded-full"
                        style={
                          {
                            "--i": index,
                            background: fill,
                            boxShadow: `0 0 8px color-mix(in srgb, ${fill} 50%, transparent)`,
                          } as Vars
                        }
                      />
                    )}
                  </span>
                ))}
              </div>
            ) : (
              <div className="relative h-2 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="feed-grow-x absolute inset-y-0 left-0 rounded-full"
                  style={{ width: `${cycle.fraction * 100}%`, background: fill }}
                />
              </div>
            )}
          </div>
          {/* Each pill is a day: its weekday underneath, today in bold, the syringe on dose day. */}
          {segments > 0 && (
            <div
              className="mt-1.5 grid gap-1 text-center text-[9px] text-muted-foreground/60"
              style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
              aria-hidden
            >
              {Array.from({ length: segments }, (_, index) => (
                <span
                  key={index}
                  className={cn(
                    "flex h-3 items-center justify-center",
                    !late && index === cycle.elapsed - 1 && "font-bold text-foreground",
                  )}
                >
                  {index === segments - 1 ? (
                    <Syringe className="size-3" style={{ color: fill }} />
                  ) : (
                    format(addDays(parseLocalDate(next.nextDateKey), index - (segments - 1)), "EEEEE")
                  )}
                </span>
              ))}
            </div>
          )}
          <div className="mt-1.5 flex items-baseline justify-between gap-2 text-[10px] tabular-nums text-muted-foreground/75">
            <span className="min-w-0 truncate">
              Last dose{lastInjectedAt ? ` · ${format(new Date(lastInjectedAt), "EEE, MMM d")}` : ""}
            </span>
            <span className={cn("min-w-0 truncate text-right", late ? "font-semibold text-negative" : "font-medium text-foreground/85")}>
              {late ? "Was due" : "Next dose"} · {next.nextLabel}
            </span>
          </div>
        </div>
      ) : (
        <p className={EMPTY_NOTE}>No dose logged yet. Log your first shot to start the cycle.</p>
      )}

      {(lastDoseMg != null || dosedWeekCount > 0) && (
        <ul className="mt-3.5 flex flex-wrap gap-1.5" style={{ "--feed-step": 0.1, "--feed-span": 0.2 } as Vars}>
          {lastDoseMg != null && (
            <StatChip
              index={0}
              icon={Syringe}
              color={PEPTIDE_COLOR}
              value={`${trim(lastDoseMg)} mg`}
              label={site ? `last · ${site}` : "last dose"}
            />
          )}
          {history?.previous != null && (
            <StatChip
              index={1}
              icon={history.current > history.previous ? TrendingUp : TrendingDown}
              color={PEPTIDE_COLOR}
              value={`${trim(history.previous)} → ${trim(history.current)} mg`}
              label={format(new Date(history.since), "MMM d")}
            />
          )}
          {dosedWeekCount > 0 && (
            <StatChip
              index={2}
              icon={CalendarDays}
              color={PEPTIDE_COLOR}
              value={`${dosedWeekCount} ${dosedWeekCount === 1 ? "week" : "weeks"}`}
              label="on protocol"
            />
          )}
        </ul>
      )}

      {doses.length > 1 && (
        <>
          <div className="mt-4">
            <DetailHeading title={`Last ${doses.length} doses`}>mg per dose</DetailHeading>
          </div>
          <ol
            className="mt-2 grid items-end gap-1.5"
            style={
              {
                gridTemplateColumns: `repeat(${doses.length}, minmax(0, 1fr))`,
                "--feed-step": 0.07,
                "--feed-span": 0.07 * (doses.length - 1),
              } as Vars
            }
          >
            {doses.map((dose, index) => {
              const latest = index === doses.length - 1
              // Name the amount only where it changes (and on the first and latest bar).
              const named = index === 0 || latest || dose.stepped
              return (
                <li
                  key={dose.injectedAt}
                  className="flex min-w-0 flex-col items-center gap-1"
                  aria-label={`${format(new Date(dose.injectedAt), "MMM d")}: ${trim(dose.doseMg)} milligrams`}
                >
                  <span
                    className={cn(
                      "feed-fade h-3.5 whitespace-nowrap text-[10px] font-semibold tabular-nums",
                      latest ? "text-foreground" : "text-muted-foreground",
                    )}
                    style={{ "--i": index } as Vars}
                    aria-hidden
                  >
                    {named ? `${trim(dose.doseMg)} mg` : ""}
                  </span>
                  <span className="flex h-10 w-full items-end" aria-hidden>
                    <span
                      className="feed-grow-y w-full rounded-md"
                      style={
                        {
                          "--i": index,
                          height: `${Math.max(14, maxDose > 0 ? (dose.doseMg / maxDose) * 100 : 0)}%`,
                          background: latest
                            ? `linear-gradient(180deg, color-mix(in srgb, ${PEPTIDE_COLOR} 70%, white), ${PEPTIDE_COLOR})`
                            : `color-mix(in srgb, ${PEPTIDE_COLOR} 38%, transparent)`,
                          boxShadow: latest ? `0 0 12px color-mix(in srgb, ${PEPTIDE_COLOR} 45%, transparent)` : undefined,
                        } as Vars
                      }
                    />
                  </span>
                  <span className="truncate text-[9px] tabular-nums text-muted-foreground/65" aria-hidden>
                    {format(new Date(dose.injectedAt), "MMM d")}
                  </span>
                </li>
              )
            })}
          </ol>
        </>
      )}

      {latestHunger && (
        <div className="mt-4">
          <DetailHeading title="Hunger">
            {hungerUsual ? (
              <span
                className={cn(
                  "font-semibold",
                  hungerUsual.verdict === "better"
                    ? "text-emerald-200"
                    : hungerUsual.verdict === "worse"
                      ? "text-amber-200"
                      : "text-muted-foreground",
                )}
              >
                {hungerUsual.verdict === "better"
                  ? "Lower than usual"
                  : hungerUsual.verdict === "worse"
                    ? "Higher than usual"
                    : "About usual"}
              </span>
            ) : null}
          </DetailHeading>
          {/* A 1–10 scale read straight off the graphic: the numbered dot is the latest log, the tick is the usual. */}
          <div
            className="relative mx-2.5 mt-8 h-2 rounded-full"
            style={{ background: "linear-gradient(90deg, rgb(52 211 153 / 40%), rgb(251 191 36 / 40%), rgb(251 113 133 / 45%))" }}
            role="img"
            aria-label={`Hunger ${latestHunger.hungerLevel} out of 10${hungerUsual ? `, usual ${hungerUsual.usual}` : ""}`}
          >
            {hungerUsual && (
              <>
                <span
                  className="feed-fade absolute bottom-full mb-2.5 -translate-x-1/2 whitespace-nowrap text-[9px] font-medium tabular-nums text-muted-foreground"
                  style={{ left: `clamp(0.75rem, ${((hungerUsual.usual - 1) / 9) * 100}%, calc(100% - 0.75rem))` }}
                >
                  usual {hungerUsual.usual}
                </span>
                <span
                  className="feed-fade absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/60"
                  style={{ left: `${((hungerUsual.usual - 1) / 9) * 100}%` }}
                />
              </>
            )}
            <span
              className="feed-fade absolute top-1/2 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[10px] font-bold tabular-nums text-black shadow-[0_0_10px_rgb(255_255_255/35%)]"
              style={{ left: `${((Math.min(10, latestHunger.hungerLevel) - 1) / 9) * 100}%` }}
            >
              {latestHunger.hungerLevel}
            </span>
          </div>
          <div className="mt-3 flex justify-between text-[9px] uppercase tracking-[0.12em] text-muted-foreground/60" aria-hidden>
            <span>Not hungry</span>
            <span>Very hungry</span>
          </div>
        </div>
      )}

      <FeedOpenButton color={PEPTIDE_COLOR} onClick={onOpen} className="mt-3">
        Open protocol
      </FeedOpenButton>
    </FeedDetailCard>
  )
}
