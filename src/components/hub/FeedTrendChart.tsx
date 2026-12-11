"use client"

import { useState, type CSSProperties } from "react"
import { X } from "lucide-react"
import { cn, parseLocalDate } from "@/lib/utils"

/**
 * The full-size version of a mini trend graph, grown in place under the graph
 * that was tapped (see VitalTile). Everything is labelled: what it is and over
 * how long, a value scale, every day along the bottom, the person's usual, and
 * the day under the finger. Tapping a day shows its reading in the heading.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>

export type TrendPoint = {
  /** yyyy-MM-dd */
  date: string
  value: number | null
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

function dayName(ymd: string): string {
  const day = parseLocalDate(ymd)
  return `${WEEKDAYS[day.getDay()]}, ${MONTHS[day.getMonth()]} ${day.getDate()}`
}

/** Three to five round ticks that cover [low, high]. */
export function trendTicks(low: number, high: number): number[] {
  const spread = Math.max(high - low, 1)
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]
  const step = steps.find((candidate) => spread / candidate <= 4) ?? steps[steps.length - 1]
  const first = Math.floor(low / step) * step
  const last = Math.ceil(high / step) * step
  const ticks: number[] = []
  for (let tick = first; tick <= last + step / 2; tick += step) ticks.push(tick)
  if (ticks.length < 3) ticks.push(last + step)
  return ticks
}

export function FeedTrendChart({
  id,
  title,
  span,
  unit,
  color,
  kind,
  points,
  usual,
  todayDate,
  onClose,
}: {
  id?: string
  /** What is drawn, e.g. "Resting heart rate". */
  title: string
  /** Over how long, e.g. "Last 14 nights". */
  span: string
  unit: string
  color: string
  kind: "line" | "bars"
  /** Oldest first; null where there was no reading. */
  points: TrendPoint[]
  /** The person's usual range and middle, drawn as a band (line) or a dashed line (bars). */
  usual?: { low: number; high: number; usual: number } | null
  /** The viewed day, named "Today" along the bottom when it is today. */
  todayDate?: string
  onClose?: () => void
}) {
  const readings = points.flatMap((point, index) =>
    point.value != null && point.value > 0 ? [{ index, value: point.value }] : [],
  )
  const lastIndex = readings.length ? readings[readings.length - 1].index : points.length - 1
  const [picked, setPicked] = useState<number | null>(null)
  const selected = picked ?? lastIndex
  const selectedValue = points[selected]?.value ?? null

  if (readings.length === 0) {
    return (
      <section id={id} aria-label={`${title}, ${span}`} className="rounded-2xl border border-white/[0.07] bg-black/20 p-3.5">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="mt-2 text-[12px] text-muted-foreground">No readings in this stretch yet.</p>
      </section>
    )
  }

  const values = readings.map((reading) => reading.value)
  const low = Math.min(...values, usual?.low ?? Infinity)
  const high = Math.max(...values, usual?.high ?? -Infinity)
  const ticks = trendTicks(low, high)
  const floor = ticks[0]
  const ceiling = ticks[ticks.length - 1]
  const y = (value: number) => 100 - ((value - floor) / Math.max(ceiling - floor, 1)) * 100
  const x = (index: number) => ((index + 0.5) / points.length) * 100
  const tint = (amount: number) => `color-mix(in srgb, ${color} ${amount}%, transparent)`
  const best = readings.reduce((a, b) => (b.value > a.value ? b : a))
  const worst = readings.reduce((a, b) => (b.value < a.value ? b : a))

  // The line breaks over a missing night instead of bridging it.
  let path = ""
  readings.forEach((reading, at) => {
    const joined = at > 0 && readings[at - 1].index === reading.index - 1
    path += `${joined ? " L" : " M"}${x(reading.index).toFixed(2)},${y(reading.value).toFixed(2)}`
  })

  return (
    <section
      id={id}
      aria-label={`${title}, ${span}`}
      className="feed-trend-chart rounded-2xl border p-3.5 max-[359px]:px-2.5"
      style={{
        borderColor: `color-mix(in srgb, ${color} 24%, rgb(255 255 255 / 7%))`,
        background: `radial-gradient(120% 90% at 0% 0%, ${tint(12)}, transparent 70%), rgb(0 0 0 / 22%)`,
      }}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{title}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{span}</p>
        </div>
        <div className="flex shrink-0 items-start gap-2">
          <div className="text-right" aria-live="polite">
            <p className="flex items-baseline justify-end gap-1 tabular-nums">
              <span className="text-xl font-semibold leading-none" style={{ color }}>
                {selectedValue != null && selectedValue > 0 ? Math.round(selectedValue) : "—"}
              </span>
              <span className="text-[11px] text-muted-foreground">{unit}</span>
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">
              {points[selected] ? (points[selected].date === todayDate ? "Today" : dayName(points[selected].date)) : ""}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close the ${title.toLowerCase()} chart`}
              className="ui-press grid size-7 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ outlineColor: color }}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </header>

      <div className="mt-4 flex gap-2">
        {/* The value scale. */}
        <div className="relative h-40 w-7 shrink-0 text-right text-[9px] tabular-nums text-muted-foreground/70" aria-hidden>
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>
              {tick}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-40">
            {ticks.map((tick) => (
              <span
                key={tick}
                className="absolute inset-x-0 border-t border-white/[0.06]"
                style={{ top: `${y(tick)}%` }}
                aria-hidden
              />
            ))}

            {/* Usual: a band behind the line, a dashed level across the bars. */}
            {usual && kind === "line" && (
              <span
                className="absolute inset-x-0"
                style={{
                  top: `${y(usual.high)}%`,
                  height: `${Math.max(y(usual.low) - y(usual.high), 1.5)}%`,
                  background: tint(16),
                }}
                aria-hidden
              />
            )}
            {usual && kind === "bars" && (
              <span
                className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-white/55"
                style={{ top: `${y(usual.usual)}%` }}
                aria-hidden
              />
            )}

            {/* The day under the finger. */}
            <span
              className="pointer-events-none absolute inset-y-0 w-px transition-[left] duration-200"
              style={{ left: `${x(selected)}%`, background: tint(45) }}
              aria-hidden
            />

            {kind === "bars" ? (
              <div
                className="absolute inset-0 grid items-end gap-[3px]"
                style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
                aria-hidden
              >
                {points.map((point, index) => (
                  <span
                    key={point.date}
                    className="feed-trend-bar rounded-t-[3px]"
                    style={
                      {
                        "--i": index,
                        height:
                          point.value != null && point.value > 0 ? `${Math.max(100 - y(point.value), 2)}%` : "0%",
                        background: index === selected ? color : tint(38),
                        boxShadow: index === selected ? `0 0 10px ${tint(55)}` : undefined,
                      } as Vars
                    }
                  />
                ))}
              </div>
            ) : (
              <>
                <svg
                  className="feed-trend-line absolute inset-0 size-full overflow-visible"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {readings.map((reading) => (
                  <span
                    key={reading.index}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{
                      left: `${x(reading.index)}%`,
                      top: `${y(reading.value)}%`,
                      width: reading.index === selected ? 10 : 6,
                      height: reading.index === selected ? 10 : 6,
                      background: reading.index === selected ? color : "var(--background)",
                      border: `2px solid ${color}`,
                      boxShadow: reading.index === selected ? `0 0 10px ${color}` : undefined,
                    }}
                    aria-hidden
                  />
                ))}
              </>
            )}

            {/* One tap target per day, the full height of the plot. */}
            <div
              className="absolute inset-0 z-20 grid"
              style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            >
              {points.map((point, index) => (
                <button
                  key={point.date}
                  type="button"
                  onClick={() => setPicked(index)}
                  aria-pressed={index === selected}
                  aria-label={`${point.date === todayDate ? "Today" : dayName(point.date)}: ${
                    point.value != null && point.value > 0 ? `${Math.round(point.value)} ${unit}` : "no reading"
                  }`}
                  className="h-full touch-manipulation focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/40"
                />
              ))}
            </div>
          </div>

          {/* Every day along the bottom; the month where it starts or changes. */}
          <div
            className="mt-1.5 grid text-center text-[9px] tabular-nums leading-tight text-muted-foreground/65"
            style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
            aria-hidden
          >
            {points.map((point, index) => {
              const day = parseLocalDate(point.date)
              const month =
                index === 0 || parseLocalDate(points[index - 1].date).getMonth() !== day.getMonth()
              return (
                <span key={point.date} className={cn("min-w-0", index === selected && "font-semibold text-foreground")}>
                  {day.getDate()}
                  <span className="block h-3 overflow-visible whitespace-nowrap text-[8px] uppercase tracking-wide text-muted-foreground/50">
                    {month ? MONTHS[day.getMonth()] : ""}
                  </span>
                </span>
              )
            })}
          </div>
        </div>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] tabular-nums text-muted-foreground">
        {usual && (
          <li className="flex items-center gap-1.5">
            {kind === "line" ? (
              <span className="h-2.5 w-3.5 rounded-sm" style={{ background: tint(30) }} aria-hidden />
            ) : (
              <span className="w-3.5 border-t border-dashed border-white/60" aria-hidden />
            )}
            usual {kind === "line" ? `${usual.low}–${usual.high}` : usual.usual} {unit}
          </li>
        )}
        <li>
          high <span className="font-semibold text-foreground">{Math.round(best.value)}</span>{" "}
          <span className="text-muted-foreground/70">{dayName(points[best.index].date).slice(5)}</span>
        </li>
        <li>
          low <span className="font-semibold text-foreground">{Math.round(worst.value)}</span>{" "}
          <span className="text-muted-foreground/70">{dayName(points[worst.index].date).slice(5)}</span>
        </li>
      </ul>
    </section>
  )
}

/**
 * Scroll the feed just enough that `element`, which has grown in place below
 * what was on screen, is wholly in view, without pushing its top off the top.
 */
export function revealInFeed(element: HTMLElement | null) {
  const scroller = element?.closest<HTMLElement>(".hub-feed-scroller")
  if (!element || !scroller) return
  const box = element.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const below = box.bottom - (view.bottom - 16)
  const room = box.top - (view.top + 72)
  const by = Math.min(below, room)
  if (by <= 0) return
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  scroller.scrollBy({ top: by, behavior: smooth ? "smooth" : "auto" })
}
