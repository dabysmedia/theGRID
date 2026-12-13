/**
 * The full view's trend chart: the smoothed line over its weigh-ins, the
 * dashed projection, the goal and all-time-low markers, and a readout that
 * follows the finger. Port of the hero `WeightTrendPanel`
 * (src/components/stats/WeightTrendPanel.tsx), which the web draws with
 * Recharts; the scales, ticks and curve are reproduced here by hand.
 *
 * Scrubbing is a horizontal pan: it only claims the touch once the finger has
 * moved sideways, so dragging up or down still scrolls the feed.
 *
 * Motion: the chart wipes in once as it first appears (the web's
 * `hub-weight-chart-reveal`). Phone-only, where the web redraws in place: a
 * new range, projection or weigh-in crossfades the drawing, the change in
 * view settles in and the legend's markers fade in and out.
 */
import { LinearGradient } from "expo-linear-gradient"
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { StyleSheet, View } from "react-native"
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
  type PanGestureConfig,
  type TapGestureConfig,
} from "react-native-gesture-handler"
import Animated, {
  Easing,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg"

import { addDaysToYmd } from "@/lib/steps-day"
import { daysBetweenYmd, type ProjectionPoint } from "@/lib/weight-projection"
import { sliceTrendRange, type WeightTrendInsight, type WeightTrendPoint } from "@/lib/weight-trend"

import { Settle } from "~/features/hub/areas/water/motion"
import { WEIGHT_CHART_COLOR } from "~/features/hub/areas/weight/data"
import { formatYmd, signedLb } from "~/features/hub/areas/weight/format"
import { alpha, colors, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { DashedLine } from "~/ui/DashedLine"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"
import { enter, exit, useMotionReduced } from "~/ui/motion"

/** A weigh-in dot (`oklch(0.82 0.03 190)`). */
const RAW_DOT_COLOR = "#afcbc8"
/** The goal marker (`oklch(0.84 0.15 92)`). */
const GOAL_COLOR = "#eec743"
/** Date ticks (`oklch(0.68 0.012 250)`). */
const AXIS_COLOR = "#9399a0"
const DOT_RING = "#041614"

/** The chart's box, as Recharts lays the web one out. Its type is set in fixed px there, so it is here. */
const CHART_HEIGHT = rem(22.5)
const MARGIN_TOP = 8
const MARGIN_RIGHT = 8
const Y_AXIS_WIDTH = 40
const X_AXIS_HEIGHT = 30
const X_PAD_LEFT = 4
const X_PAD_RIGHT = 18
const TICK_FONT = 11
const Y_TICK_COUNT = 6
const MIN_TICK_GAP = 48
const TOOLTIP_MIN_WIDTH = rem(9)

/**
 * Browser build only: leave vertical panning to the page over the chart. The
 * library clears the detector's own `touchAction` whenever a gesture's config
 * is refreshed, so it has to ride along with each gesture. iOS ignores it.
 */
function pageScrollable<Config extends object>(config: Config): Config {
  return Object.assign({ touchAction: "pan-y", userSelect: "none" }, config)
}

type ChartRow = {
  date: string
  raw: number | null
  average: number | null
  projected: number | null
}

type XY = { x: number; y: number }

/**
 * How many future days to draw. Kept to about a third of the history so the
 * dashed tail reads as a continuation, not the whole chart.
 */
function futureDayBudget(historyDays: number): number {
  return Math.max(4, Math.min(84, Math.round(historyDays * 0.32)))
}

/** Weekly anchors expanded to one point per day so the x-axis stays in real time. */
function projectDaily(anchors: ProjectionPoint[], maxDays: number): { date: string; projected: number }[] {
  if (anchors.length === 0 || maxDays <= 0) return []
  const start = anchors[0]
  const last = anchors[anchors.length - 1]
  const rows: { date: string; projected: number }[] = []
  let cursor = 0
  for (let offset = 0; offset <= maxDays; offset++) {
    const date = addDaysToYmd(start.date, offset)
    if (date > last.date) break
    while (cursor + 1 < anchors.length && anchors[cursor + 1].date < date) cursor += 1
    const a = anchors[cursor]
    const b = anchors[cursor + 1]
    let projected = a.projected
    if (b && b.date > a.date) {
      const span = daysBetweenYmd(a.date, b.date)
      const t = span === 0 ? 0 : daysBetweenYmd(a.date, date) / span
      projected = a.projected + (b.projected - a.projected) * Math.min(1, Math.max(0, t))
    }
    rows.push({ date, projected: Math.round(projected * 10) / 10 })
  }
  return rows
}

/** The history in view plus as much of the projection as reads as its continuation. */
function buildRows(visible: WeightTrendPoint[], projection: ProjectionPoint[] | null): ChartRow[] {
  const rows: ChartRow[] = visible.map((p) => ({ date: p.date, raw: p.raw, average: p.average, projected: null }))
  if (!projection || projection.length === 0 || rows.length === 0) return rows

  const histVals = visible.flatMap((p) => (p.raw != null ? [p.average, p.raw] : [p.average]))
  const histMin = Math.min(...histVals)
  const histMax = Math.max(...histVals)
  // A floor keeps a nearly flat week from letting a steep forecast own the axis.
  const span = Math.max(histMax - histMin, 2)
  const lo = histMin - span * 0.7
  const hi = histMax + span * 0.7
  const daily = projectDaily(projection, futureDayBudget(visible.length))
  const minKeep = Math.min(daily.length, visible.length <= 14 ? 4 : 10)
  let cut = daily.length
  for (let i = 0; i < daily.length; i++) {
    const value = daily[i].projected
    if (i >= minKeep && (value < lo || value > hi)) {
      cut = i
      break
    }
  }
  for (const point of daily.slice(0, Math.max(cut, 1))) {
    const existing = rows.find((row) => row.date === point.date)
    if (existing) existing.projected = point.projected
    else rows.push({ date: point.date, raw: null, average: null, projected: point.projected })
  }
  return rows
}

function axisDomainOf(rows: ChartRow[]): [number, number] {
  const vals: number[] = []
  for (const row of rows) {
    if (row.average != null) vals.push(row.average)
    if (row.raw != null) vals.push(row.raw)
    if (row.projected != null) vals.push(row.projected)
  }
  if (vals.length === 0) return [0, 1]
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = max - min
  // Small pad so a half-pound move still fills the plot. A distant all-time
  // low stays off this scale: it has its own readout.
  const pad = span > 0 ? Math.max(span * 0.18, 0.35) : 0.6
  return [Math.round((min - pad) * 10) / 10, Math.round((max + pad) * 10) / 10]
}

/** Evenly stepped values across a fixed domain, ending on its top: how Recharts ticks a numeric axis. */
function yTicks([min, max]: [number, number], count: number): number[] {
  if (!(max > min)) return [min]
  const rough = (max - min) / (count - 1)
  const digits = Math.floor(Math.log10(rough)) + 1
  const magnitude = Math.pow(10, digits)
  const scale = digits !== 1 ? 0.05 : 0.1
  const step = Math.ceil(Number((rough / magnitude / scale).toFixed(8))) * scale * magnitude
  const ticks: number[] = []
  // A step that would land almost on the top is left out, so the two labels never collide.
  for (let i = 0; min + i * step < max - step * 0.3; i++) ticks.push(Number((min + i * step).toFixed(6)))
  ticks.push(max)
  return ticks
}

/** A smooth line that never overshoots its points (d3's `curveMonotoneX`, Recharts' "monotone"). */
function monotonePath(points: XY[]): string {
  const n = points.length
  if (n === 0) return ""
  const start = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`
  if (n === 1) return start
  if (n === 2) return `${start} L${points[1].x.toFixed(2)},${points[1].y.toFixed(2)}`

  const slopes: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x
    slopes.push(dx === 0 ? 0 : (points[i + 1].y - points[i].y) / dx)
  }
  const tangents: number[] = new Array<number>(n).fill(0)
  for (let i = 1; i < n - 1; i++) {
    const h0 = points[i].x - points[i - 1].x
    const h1 = points[i + 1].x - points[i].x
    const s0 = slopes[i - 1]
    const s1 = slopes[i]
    const p = h0 + h1 === 0 ? 0 : (s0 * h1 + s1 * h0) / (h0 + h1)
    tangents[i] = (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0
  }
  tangents[0] = (3 * slopes[0] - tangents[1]) / 2
  tangents[n - 1] = (3 * slopes[n - 2] - tangents[n - 2]) / 2

  let d = start
  for (let i = 0; i < n - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const third = (b.x - a.x) / 3
    d += ` C${(a.x + third).toFixed(2)},${(a.y + third * tangents[i]).toFixed(2)} ${(b.x - third).toFixed(2)},${(b.y - third * tangents[i + 1]).toFixed(2)} ${b.x.toFixed(2)},${b.y.toFixed(2)}`
  }
  return d
}

/** Which date ticks fit: both ends always, the rest left to right while they keep their distance. */
function visibleDateTicks(xs: number[], labels: string[], startBound: number, endBound: number): number[] {
  const n = xs.length
  if (n === 0) return []
  // A label's width, near enough: Geist's digits and lowercase average a little over half an em.
  const size = (index: number) => labels[index].length * TICK_FONT * 0.53
  const shown: number[] = []
  let start = startBound
  let end = endBound
  const last = n - 1
  const lastSize = size(last)
  const lastOverflow = xs[last] + lastSize / 2 - end
  const lastCoord = lastOverflow > 0 ? xs[last] - lastOverflow : xs[last]
  const lastFits = lastCoord - lastSize / 2 >= start && lastCoord + lastSize / 2 <= end
  if (lastFits) end = lastCoord - lastSize / 2 - MIN_TICK_GAP
  for (let i = 0; i < last; i++) {
    const tickSize = size(i)
    let coord = xs[i]
    if (i === 0) {
      const gap = coord - tickSize / 2 - start
      if (gap < 0) coord -= gap
    }
    if (coord - tickSize / 2 >= start && coord + tickSize / 2 <= end) {
      shown.push(i)
      start = coord + tickSize / 2 + MIN_TICK_GAP
    }
  }
  if (lastFits) shown.push(last)
  return shown
}

type Geometry = {
  rows: ChartRow[]
  xs: number[]
  top: number
  bottom: number
  left: number
  right: number
  domain: [number, number]
  y: (value: number) => number
  ticks: number[]
  dateTicks: number[]
  dateLabels: string[]
  lastVisibleIndex: number
  hasProjection: boolean
  showLowLine: boolean
  showGoalLine: boolean
}

function layout(
  rows: ChartRow[],
  width: number,
  lastVisibleDate: string,
  recordLow: number | null,
  goalTarget: number | null,
): Geometry {
  const top = MARGIN_TOP
  const bottom = CHART_HEIGHT - X_AXIS_HEIGHT
  const left = Y_AXIS_WIDTH
  const right = width - MARGIN_RIGHT
  const x0 = left + X_PAD_LEFT
  const x1 = right - X_PAD_RIGHT
  const xs = rows.map((_, index) => (rows.length === 1 ? (x0 + x1) / 2 : x0 + (index / (rows.length - 1)) * (x1 - x0)))
  const domain = axisDomainOf(rows)
  const y = (value: number) => bottom - ((value - domain[0]) / (domain[1] - domain[0])) * (bottom - top)
  const spansYears = rows.length > 1 && rows[0].date.slice(0, 4) !== rows[rows.length - 1].date.slice(0, 4)
  const dateLabels = rows.map((row) => formatYmd(row.date, spansYears ? "MMM d ''yy" : "MMM d"))
  return {
    rows,
    xs,
    top,
    bottom,
    left,
    right,
    domain,
    y,
    ticks: yTicks(domain, Y_TICK_COUNT),
    dateTicks: visibleDateTicks(xs, dateLabels, 0, right),
    dateLabels,
    lastVisibleIndex: rows.findIndex((row) => row.date === lastVisibleDate),
    hasProjection: rows.some((row) => row.projected != null && row.average == null),
    showLowLine: recordLow != null && recordLow >= domain[0] && recordLow <= domain[1],
    showGoalLine: goalTarget != null && goalTarget >= domain[0] && goalTarget <= domain[1],
  }
}

/** Everything that does not move with the finger. Memoised, so scrubbing never redraws it. */
const Plot = memo(function Plot({
  geometry,
  width,
  recordLow,
  goalTarget,
}: {
  geometry: Geometry
  width: number
  recordLow: number | null
  goalTarget: number | null
}) {
  const gradientId = "weightTrend" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const { rows, xs, y, top, bottom, left, right, ticks, domain, lastVisibleIndex } = geometry
  const domainSpan = domain[1] - domain[0]

  const average: XY[] = []
  const projected: XY[] = []
  rows.forEach((row, index) => {
    if (row.average != null) average.push({ x: xs[index], y: y(row.average) })
    if (row.projected != null) projected.push({ x: xs[index], y: y(row.projected) })
  })
  const line = monotonePath(average)
  const area = average.length
    ? `${line} L${average[average.length - 1].x.toFixed(2)},${bottom} L${average[0].x.toFixed(2)},${bottom} Z`
    : ""
  const lastRow = lastVisibleIndex >= 0 ? rows[lastVisibleIndex] : null

  return (
    <>
      <Svg width={width} height={CHART_HEIGHT} style={absoluteFill}>
        <Defs>
          <SvgGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={WEIGHT_CHART_COLOR} stopOpacity={0.32} />
            <Stop offset="1" stopColor={WEIGHT_CHART_COLOR} stopOpacity={0} />
          </SvgGradient>
        </Defs>
        {ticks.map((tick) => (
          <Line key={tick} x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke={white(0.07)} strokeDasharray="3 6" />
        ))}
        {geometry.showLowLine && recordLow != null && (
          <Line
            x1={left}
            x2={right}
            y1={y(recordLow)}
            y2={y(recordLow)}
            stroke={WEIGHT_CHART_COLOR}
            strokeOpacity={0.45}
            strokeDasharray="4 5"
          />
        )}
        {geometry.showGoalLine && goalTarget != null && (
          <Line
            x1={left}
            x2={right}
            y1={y(goalTarget)}
            y2={y(goalTarget)}
            stroke={GOAL_COLOR}
            strokeOpacity={0.85}
            strokeDasharray="2 4"
          />
        )}
        {geometry.hasProjection && lastVisibleIndex >= 0 && (
          <Line
            x1={xs[lastVisibleIndex]}
            x2={xs[lastVisibleIndex]}
            y1={top}
            y2={bottom}
            stroke={white(0.22)}
            strokeDasharray="2 4"
          />
        )}
        {area ? <Path d={area} fill={`url(#${gradientId})`} /> : null}
        <Path d={line} fill="none" stroke={WEIGHT_CHART_COLOR} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        {projected.length > 1 && (
          <Path
            d={monotonePath(projected)}
            fill="none"
            stroke={WEIGHT_CHART_COLOR}
            strokeOpacity={0.7}
            strokeWidth={2}
            strokeDasharray="5 5"
          />
        )}
        {rows.map((row, index) =>
          row.raw == null ? null : (
            <Circle key={row.date} cx={xs[index]} cy={y(row.raw)} r={3.2} fill={RAW_DOT_COLOR} fillOpacity={0.9} />
          ),
        )}
        {lastRow?.average != null && (
          <>
            <Circle cx={xs[lastVisibleIndex]} cy={y(lastRow.average)} r={9} fill={WEIGHT_CHART_COLOR} fillOpacity={0.18} />
            <Circle
              cx={xs[lastVisibleIndex]}
              cy={y(lastRow.average)}
              r={4}
              fill={WEIGHT_CHART_COLOR}
              stroke={DOT_RING}
              strokeWidth={1.5}
            />
          </>
        )}
      </Svg>

      {ticks.map((tick) => (
        <T key={tick} size={TICK_FONT} c={WEIGHT_CHART_COLOR} tabular numberOfLines={1} style={[styles.yTick, { top: y(tick) - 8 }]}>
          {domainSpan >= 14 ? Math.round(tick).toString() : tick.toFixed(1)}
        </T>
      ))}
      {geometry.dateTicks.map((index) => (
        <T
          key={rows[index].date}
          size={TICK_FONT}
          c={AXIS_COLOR}
          numberOfLines={1}
          style={[styles.xTick, { left: xs[index] - X_TICK_WIDTH / 2, top: bottom + 10 }]}
        >
          {geometry.dateLabels[index]}
        </T>
      ))}
    </>
  )
})

type Scrub = { index: number; touchY: number }

function TooltipRow({ color, opacity = 1, value, note, noteColor }: { color: string; opacity?: number; value: string; note: string; noteColor?: string }) {
  return (
    <View style={styles.tooltipRow}>
      <View style={[styles.tooltipDot, { backgroundColor: color, opacity }]} />
      <T size={px(12)} w="semibold" tabular numberOfLines={1}>
        {value}
        <T size={px(12)} c={noteColor ?? mutedFg(0.7)}>
          {" · "}
          {note}
        </T>
      </T>
    </View>
  )
}

/** The cursor line, the enlarged dots under it and the readout card. */
function ScrubReadout({
  scrub,
  geometry,
  width,
  unit,
  recordLow,
}: {
  scrub: Scrub
  geometry: Geometry
  width: number
  unit: string
  recordLow: number | null
}) {
  const [size, setSize] = useState({ width: TOOLTIP_MIN_WIDTH, height: 0 })
  const row = geometry.rows[scrub.index]
  if (!row) return null
  const x = geometry.xs[scrub.index]
  const isLow = row.raw != null && recordLow != null && Math.abs(row.raw - recordLow) < 0.05

  // Beside the finger, flipped to the other side where it would leave the chart.
  const left = x + 10 + size.width > width ? Math.max(0, x - 10 - size.width) : x + 10
  const below = scrub.touchY + 10
  const top = below + size.height > geometry.bottom ? Math.max(0, scrub.touchY - 10 - size.height) : below

  return (
    <View style={absoluteFill} pointerEvents="none">
      <Svg width={width} height={CHART_HEIGHT} style={absoluteFill}>
        <Line x1={x} x2={x} y1={geometry.top} y2={geometry.bottom} stroke={white(0.18)} strokeWidth={1} />
        {row.average != null && (
          <Circle cx={x} cy={geometry.y(row.average)} r={5} fill={WEIGHT_CHART_COLOR} stroke={DOT_RING} strokeWidth={1.5} />
        )}
        {row.raw != null && <Circle cx={x} cy={geometry.y(row.raw)} r={5.5} fill={RAW_DOT_COLOR} />}
      </Svg>
      <View
        style={[styles.tooltip, { left, top }]}
        onLayout={(event) => {
          const next = event.nativeEvent.layout
          if (Math.abs(next.width - size.width) > 0.5 || Math.abs(next.height - size.height) > 0.5) {
            setSize({ width: next.width, height: next.height })
          }
        }}
      >
        <LinearGradient colors={["rgba(22, 27, 33, 0.94)", "rgba(5, 8, 11, 0.92)"]} style={styles.tooltipFill} />
        <T size={px(11)} c={mutedFg(0.8)} style={styles.tooltipDate}>
          {formatYmd(row.date, "EEE, MMM d")}
        </T>
        {row.average == null && row.projected != null && (
          <TooltipRow color={WEIGHT_CHART_COLOR} opacity={0.55} value={`${row.projected} ${unit}`} note="projected" />
        )}
        {row.average != null && <TooltipRow color={WEIGHT_CHART_COLOR} value={`${row.average} ${unit}`} note="trend" />}
        {row.raw != null && (
          <TooltipRow
            color={RAW_DOT_COLOR}
            value={`${row.raw} ${unit}`}
            note={isLow ? "all-time low" : "weigh-in"}
            noteColor={isLow ? WEIGHT_CHART_COLOR : undefined}
          />
        )}
      </View>
    </View>
  )
}

function LegendSwatch({ kind, label }: { kind: "line" | "dot" | "dashed" | "goal" | "low"; label: string }) {
  return (
    <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.swatch}>
      {kind === "line" && <View style={styles.swatchLine} />}
      {kind === "dot" && <View style={styles.swatchDot} />}
      {kind === "dashed" && <DashedLine color={WEIGHT_CHART_COLOR} thickness={1.5} dash={3} gap={2} style={styles.swatchDash} />}
      {kind === "goal" && <DashedLine color={GOAL_COLOR} dash={3} gap={2} style={styles.swatchDash} />}
      {kind === "low" && <DashedLine color={alpha(WEIGHT_CHART_COLOR, 0.7)} dash={3} gap={2} style={styles.swatchDash} />}
      <T size={px(11)} c={mutedFg(0.75)}>
        {label}
      </T>
    </Animated.View>
  )
}

export function WeightTrendChart({
  points,
  insight,
  unit = "lbs",
  rangeDays = null,
  endDate,
  projection = null,
  goalTarget = null,
}: {
  points: WeightTrendPoint[]
  insight: WeightTrendInsight
  unit?: string
  /** Visible window in days; null = full series. */
  rangeDays?: number | null
  endDate?: string
  /** Forward trajectory drawn as a dashed continuation; null hides it. */
  projection?: ProjectionPoint[] | null
  /** Goal weight drawn as a horizontal marker when it falls inside the scale. */
  goalTarget?: number | null
}) {
  const [width, setWidth] = useState(0)
  const [scrub, setScrub] = useState<Scrub | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scrubbedIndex = useRef(-1)
  const reduced = useMotionReduced()

  const lastDate = points[points.length - 1]?.date ?? ""
  const seriesEnd = endDate && points.some((point) => point.date <= endDate) ? endDate : lastDate
  const visible = useMemo(() => sliceTrendRange(points, rangeDays, seriesEnd), [points, rangeDays, seriesEnd])
  const rows = useMemo(() => buildRows(visible, projection), [visible, projection])
  const lastVisibleDate = visible[visible.length - 1]?.date ?? ""
  const geometry = useMemo(
    () => (width > 0 ? layout(rows, width, lastVisibleDate, insight.recordLow, goalTarget) : null),
    [rows, width, lastVisibleDate, insight.recordLow, goalTarget],
  )

  // The chart wipes in from the left once, as it first appears (the web's `hub-weight-chart-reveal`).
  const reveal = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    reveal.value = withDelay(160, withTiming(1, { duration: 920, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }))
  }, [reveal])
  const revealStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [{ translateY: (1 - reveal.value) * 14 }, { scale: 0.985 + reveal.value * 0.015 }],
  }))
  const wipeStyle = useAnimatedStyle(() => ({ width: `${28 + reveal.value * 72}%` }))

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    },
    [],
  )

  // A different range is a different set of rows: drop a readout left from the last one.
  const rowsKey = `${rows.length}:${rows[0]?.date ?? ""}`
  const [scrubKey, setScrubKey] = useState(rowsKey)
  if (scrubKey !== rowsKey) {
    setScrubKey(rowsKey)
    setScrub(null)
  }

  const xs = geometry?.xs
  const scrubTo = useCallback(
    (touchX: number, touchY: number) => {
      if (!xs || xs.length === 0) return
      if (hideTimer.current) clearTimeout(hideTimer.current)
      const step = xs.length > 1 ? xs[1] - xs[0] : 1
      const index = Math.max(0, Math.min(xs.length - 1, Math.round((touchX - xs[0]) / step)))
      // One tick per day crossed, like a picker.
      if (scrubbedIndex.current !== index) {
        scrubbedIndex.current = index
        haptic("select")
      }
      setScrub((current) =>
        current?.index === index && Math.abs(current.touchY - touchY) < 4 ? current : { index, touchY },
      )
    },
    [xs],
  )
  const release = useCallback((delay: number) => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => {
      scrubbedIndex.current = -1
      setScrub(null)
    }, delay)
  }, [])

  const panConfig: PanGestureConfig = {
    runOnJS: true,
    // Sideways claims the touch; up or down hands it back to the feed's scroll.
    activeOffsetX: [-8, 8],
    failOffsetY: [-12, 12],
    onActivate: (event) => scrubTo(event.x, event.y),
    onUpdate: (event) => scrubTo(event.x, event.y),
    onFinalize: () => release(900),
  }
  const tapConfig: TapGestureConfig = {
    runOnJS: true,
    onActivate: (event) => {
      scrubTo(event.x, event.y)
      release(2600)
    },
  }
  const pan = usePanGesture(pageScrollable(panConfig))
  const tap = useTapGesture(pageScrollable(tapConfig))
  const gesture = useExclusiveGestures(pan, tap)

  const windowDelta = useMemo(() => {
    if (visible.length < 2) return null
    return Math.round((visible[visible.length - 1].average - visible[0].average) * 10) / 10
  }, [visible])

  const hasSeries = visible.some((p) => Number.isFinite(p.average))
  if (!hasSeries) {
    if (points.length === 0 || rangeDays == null) return null
    return (
      <T v="hudCaption" c={mutedFg(0.7)}>
        No weigh-ins in this range. Switch to a longer view to see the trend.
      </T>
    )
  }

  const deltaColor =
    windowDelta == null || Math.abs(windowDelta) < 0.05
      ? colors.mutedForeground
      : windowDelta < 0
        ? colors.positive
        : colors.negative
  const weighIns = visible.filter((p) => p.raw != null).length
  // A different drawing (range, projection, goal, a new weigh-in) crossfades in.
  const lastRow = rows[rows.length - 1]
  const plotKey = [
    rowsKey,
    lastRow?.date,
    visible[visible.length - 1]?.average,
    visible[visible.length - 1]?.raw,
    projection?.length ?? 0,
    goalTarget,
    insight.recordLow,
    width,
  ].join("|")

  return (
    <View style={styles.panel}>
      <Animated.View style={revealStyle}>
        <GestureDetector gesture={gesture} touchAction="pan-y" userSelect="none">
          <View
            style={styles.chart}
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityRole="image"
            accessibilityLabel={
              `Weight trend from ${formatYmd(visible[0].date, "MMM d")} to ${formatYmd(lastVisibleDate, "MMM d")}: ` +
              `${visible[0].average} to ${visible[visible.length - 1].average} ${unit} across ${weighIns} weigh-ins` +
              (windowDelta != null ? `, ${signedLb(windowDelta)} ${unit} in this view.` : ".")
            }
            accessibilityHint="Drag sideways to read a day"
          >
            {geometry && (
              <>
                <Animated.View style={[styles.wipe, wipeStyle]}>
                  <View style={[styles.wipeInner, { width }]}>
                    <LayoutAnimationConfig skipEntering>
                      <Animated.View key={plotKey} entering={enter.fade} exiting={exit.fade} style={absoluteFill}>
                        <Plot geometry={geometry} width={width} recordLow={insight.recordLow} goalTarget={goalTarget} />
                      </Animated.View>
                    </LayoutAnimationConfig>
                  </View>
                </Animated.View>
                {scrub && (
                  <ScrubReadout scrub={scrub} geometry={geometry} width={width} unit={unit} recordLow={insight.recordLow} />
                )}
              </>
            )}
          </View>
        </GestureDetector>
      </Animated.View>

      <View style={styles.summary}>
        <Settle value={windowDelta ?? "none"} rise={3}>
          <T size={px(12)} c={mutedFg(0.8)} tabular>
            {windowDelta != null ? (
              <>
                <T size={px(12)} w="semibold" c={deltaColor} tabular>
                  {signedLb(windowDelta)}
                </T>{" "}
                {unit} in this view
              </>
            ) : (
              "Not enough weigh-ins in this view"
            )}
          </T>
        </Settle>
        <View style={styles.legend}>
          <LayoutAnimationConfig skipEntering>
            <LegendSwatch kind="line" label="Trend" />
            <LegendSwatch kind="dot" label="Weigh-in" />
            {geometry?.hasProjection && <LegendSwatch kind="dashed" label="Projection" />}
            {geometry?.showGoalLine && <LegendSwatch kind="goal" label="Goal" />}
            {geometry?.showLowLine && <LegendSwatch kind="low" label="Low" />}
          </LayoutAnimationConfig>
        </View>
      </View>
    </View>
  )
}

const X_TICK_WIDTH = 96

const styles = StyleSheet.create({
  panel: { gap: sp(3) },
  chart: { height: CHART_HEIGHT },
  wipe: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  wipeInner: { position: "absolute", left: 0, top: 0, bottom: 0 },
  yTick: { position: "absolute", left: 0, width: Y_AXIS_WIDTH - 8, textAlign: "right", lineHeight: ui(16) },
  xTick: { position: "absolute", width: X_TICK_WIDTH, textAlign: "center", lineHeight: ui(16) },
  tooltip: {
    position: "absolute",
    minWidth: TOOLTIP_MIN_WIDTH,
    overflow: "hidden",
    gap: sp(1),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.14),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
    boxShadow: "0 12px 40px rgba(0, 0, 0, 0.45)",
  },
  tooltipFill: { ...absoluteFill },
  tooltipDate: { marginBottom: sp(1) },
  tooltipRow: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  tooltipDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999 },
  summary: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: sp(4),
    rowGap: sp(2),
  },
  legend: {
    flexShrink: 1,
    maxWidth: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: sp(3),
    rowGap: sp(1),
  },
  swatch: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  swatchLine: { width: sp(3.5), height: 2.5, borderRadius: 9999, backgroundColor: WEIGHT_CHART_COLOR },
  swatchDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999, backgroundColor: alpha(RAW_DOT_COLOR, 1) },
  swatchDash: { width: sp(3.5), alignSelf: "center" },
})
