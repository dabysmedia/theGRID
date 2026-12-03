"use client"

import { useCallback, useId, useState } from "react"
import { ChartScrubHit, useAxisLockedScrub } from "@/components/charts/useAxisLockedScrub"
import {
  CARDIO_HR_BUCKET_MS,
  cardioSessionZoneForBpm,
  type CardioSessionHeartRate,
} from "@/lib/cardio-session-heart-rate"
import { nearestSeriesPoint, plotRatioFromView, ratioToTime } from "@/lib/chart-scrub"

const WIDTH = 400
const HEIGHT = 150
const LEFT = 30
const RIGHT = 394
const TOP = 10
const BOTTOM = 140

function formatAmount(value: number): string {
  return value > 0 && value < 0.1 ? "<0.1" : String(Math.round(value * 10) / 10)
}

export function CardioHeartRateChart({
  heartRate,
  startTime,
  endTime,
}: {
  heartRate: CardioSessionHeartRate
  startTime: string
  endTime: string
}) {
  const gradientId = useId()
  const [scrubRatio, setScrubRatio] = useState<number | null>(null)
  const clearScrub = useCallback(() => setScrubRatio(null), [])
  const handlers = useAxisLockedScrub({ onScrub: setScrubRatio, onClear: clearScrub })
  const { averageBpm, points, zones, measuredMinutes } = heartRate
  const start = Date.parse(startTime)
  const end = Date.parse(endTime)
  const elapsed = (end - start) / 60_000
  const values = points.map(({ v }) => v)
  const min = points.length ? Math.floor((Math.min(...values) - 5) / 10) * 10 : 0
  const max = points.length ? Math.ceil((Math.max(...values) + 5) / 10) * 10 : 1
  const x = (t: number) => LEFT + ((t - start) / (end - start)) * (RIGHT - LEFT)
  const y = (v: number) => BOTTOM - ((v - min) / (max - min)) * (BOTTOM - TOP)
  const line = points.map((point, index) => {
    const previous = points[index - 1]
    const command = previous && point.t - previous.t <= CARDIO_HR_BUCKET_MS ? "L" : "M"
    return `${command}${x(point.t)},${y(point.v)}`
  }).join(" ")
  const selected = scrubRatio == null ? null : nearestSeriesPoint(
    points,
    ratioToTime(start, end, plotRatioFromView(scrubRatio, LEFT, RIGHT, WIDTH)),
  )
  const currentZone = selected ? cardioSessionZoneForBpm(selected.v, zones) : null
  const visibleCutoffs = zones.filter((zone) => zone.minBpm > min && zone.minBpm <= max)
  const gradientStops = points.length ? [
    { y: TOP, color: cardioSessionZoneForBpm(max, zones).color },
    ...visibleCutoffs.toReversed().flatMap((zone) => [
      { y: y(zone.minBpm), color: zone.color },
      { y: y(zone.minBpm), color: zones[zones.indexOf(zone) - 1].color },
    ]),
    { y: BOTTOM, color: cardioSessionZoneForBpm(min, zones).color },
  ] : []

  return (
    <section aria-label="Session heart rate" className="space-y-4">
      <div className="flex min-h-16 items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Average heart rate</p>
          <p className="mt-1 font-heading text-5xl leading-none font-semibold tabular-nums tracking-tight">
            {averageBpm}
            <span className="ml-1.5 text-sm font-medium tracking-normal text-muted-foreground">bpm</span>
          </p>
        </div>
        {selected && currentZone ? (
          <p className="text-right text-xs tabular-nums text-muted-foreground" aria-live="polite">
            <span className="block font-semibold" style={{ color: currentZone.color }}>
              {selected.v} bpm · {currentZone.label}
            </span>
            {formatAmount((selected.t - start) / 60_000)} min into workout
          </p>
        ) : null}
      </div>

      {points.length > 0 ? (
        <>
          <div>
            <ChartScrubHit handlers={handlers} className="cursor-crosshair">
              <svg
                viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                preserveAspectRatio="none"
                className="pointer-events-none h-40 w-full"
                role="img"
                aria-label="Heart rate over elapsed workout time, colored by zone"
              >
                <defs>
                  <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={TOP} y2={BOTTOM}>
                    {gradientStops.map((stop, index) => (
                      <stop key={index} offset={(stop.y - TOP) / (BOTTOM - TOP)} stopColor={stop.color} />
                    ))}
                  </linearGradient>
                </defs>
                {[max, (max + min) / 2, min].map((tick) => (
                  <g key={tick}>
                    <text x={LEFT - 5} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[10px] tabular-nums">
                      {tick}
                    </text>
                    <line x1={LEFT} x2={RIGHT} y1={y(tick)} y2={y(tick)} className="stroke-white/10" />
                  </g>
                ))}
                <path d={line} stroke={`url(#${gradientId})`} strokeWidth="2.5" fill="none" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                {points.map((point, index) => {
                  const before = points[index - 1]
                  const after = points[index + 1]
                  if ((before && point.t - before.t <= CARDIO_HR_BUCKET_MS) ||
                      (after && after.t - point.t <= CARDIO_HR_BUCKET_MS)) return null
                  return <circle key={point.t} cx={x(point.t)} cy={y(point.v)} r={2.5} fill={cardioSessionZoneForBpm(point.v, zones).color} />
                })}
                {selected && currentZone ? (
                  <g>
                    <line x1={x(selected.t)} x2={x(selected.t)} y1={TOP} y2={BOTTOM} className="stroke-white/40" />
                    <circle cx={x(selected.t)} cy={y(selected.v)} r={4} fill={currentZone.color} />
                  </g>
                ) : null}
              </svg>
            </ChartScrubHit>
            <div className="ml-[7.5%] mr-[1.5%] mt-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
              <span>0 min</span>
              <span>{formatAmount(elapsed / 2)} min</span>
              <span>{formatAmount(elapsed)} min</span>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold">Time in each zone</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Estimated from 5-minute HR averages · {formatAmount(measuredMinutes)} min covered
            </p>
            <ul className="mt-3 space-y-3">
              {zones.map((zone, index) => {
                const next = zones[index + 1]
                const range = next ? (index === 0 ? `<${next.minBpm}` : `${zone.minBpm}–${next.minBpm - 1}`) : `${zone.minBpm}+`
                return (
                  <li key={zone.key} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium">{zone.label}</span>
                      <span className="mr-auto tabular-nums text-muted-foreground">{range} bpm</span>
                      <span className="shrink-0 tabular-nums">{formatAmount(zone.minutes)} min</span>
                      <span className="min-w-[3.4rem] shrink-0 text-right tabular-nums text-muted-foreground">{formatAmount(zone.percent)}%</span>
                    </div>
                    <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full" style={{ width: `${zone.percent}%`, backgroundColor: zone.color }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      ) : null}
    </section>
  )
}
