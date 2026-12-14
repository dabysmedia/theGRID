/**
 * The night drawn the standard way (Apple Health's and Whoop's), on one time
 * axis from going to bed to waking:
 *
 * - The hypnogram: a row per stage, Awake at the top down to Deep at the foot,
 *   each stretch of the night a bar on its stage's row, joined to the next by
 *   a thin line. Each stage's time and share of the night is written under it.
 *   A night synced without stages has just Awake and Asleep.
 * - Heart rate asleep: every sample as a line over the same hours, with the
 *   day's resting rate dashed across it.
 *
 * Drag across either to read a moment (the time and the stage, or the time
 * and the bpm). The finger's line, the picked point and the readout all move
 * on the UI thread (~/ui/scrub), so they keep up with the finger.
 */
import { useMemo, useState } from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useDerivedValue } from "react-native-reanimated"
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg"

import { EASE_OUT, useEntry } from "~/features/hub/areas/sleep/motion"
import { formatHm, type NightSpan, type NightStage } from "~/features/hub/areas/sleep/night"
import type { SleepHeartRateSample } from "~/features/hub/areas/sleep/stages"
import { hourLabel } from "~/features/hub/feed/marks"
import { alpha, colors, mutedFg, px, sp, white } from "~/theme"
import { DashedLine } from "~/ui/DashedLine"
import { HideWhileScrubbing, ScrubLine, ScrubReadout, useScrub, useScrubTicks } from "~/ui/scrub"
import { T } from "~/ui/Text"

/** The stages' colours, the usual way round: a warm awake, then lighter to deeper blues as sleep deepens. */
export const STAGE: Record<NightStage, { label: string; color: string }> = {
  AWAKE: { label: "Awake", color: "#fdba74" },
  REM: { label: "REM", color: "#7dd3fc" },
  LIGHT: { label: "Light", color: "#818cf8" },
  ASLEEP: { label: "Asleep", color: "#818cf8" },
  DEEP: { label: "Deep", color: "#5b4fe0" },
}

/** Rose: the heart's colour, softened to sit in the sleep area. */
export const HEART = "#fb7185"

/** The left gutter both charts share (stage names, the bpm scale), so their hours line up. */
const GUTTER = sp(11)
const ROW = sp(8)
/** A stage bar's height, as a part of its row. */
const BAR = 0.55
const READOUT = sp(5)
/** Room for the longest readout ("12:44a  ·  104 bpm"). */
const READOUT_WIDTH = sp(36)
const HEART_PLOT = sp(26)
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
/** Samples further apart than this are not joined by the line. */
const HEART_GAP_MS = 20 * MINUTE_MS
const AXIS_LABEL = sp(9)
const DOT = sp(2.5)
/** A bpm label's box, centred on its line. */
const TICK = sp(4)

/** "2:14a" for a minute of the day (may run past midnight). */
function clockText(minuteOfDay: number): string {
  "worklet"
  const minute = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440
  const hour = Math.floor(minute / 60)
  const rest = minute % 60
  const twelve = hour % 12 === 0 ? 12 : hour % 12
  return `${twelve}:${rest < 10 ? "0" : ""}${rest}${hour < 12 ? "a" : "p"}`
}

/** Minute of the day a moment falls on, in local time. */
function minuteOfDay(time: number): number {
  const date = new Date(time)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

/** Where a moment of the night falls across a plot whose right edge is `right`. */
function nightX(time: number, bed: number, wake: number, right: number): number {
  return GUTTER + ((time - bed) / Math.max(1, wake - bed)) * (right - GUTTER)
}

/** How high a beat sits in the heart plot, between the scale's floor and ceiling. */
function heartY(bpm: number, floor: number, ceiling: number): number {
  return HEART_PLOT - ((bpm - floor) / Math.max(1, ceiling - floor)) * HEART_PLOT
}

const STAGED_ROWS: NightStage[] = ["AWAKE", "REM", "LIGHT", "DEEP"]
const CLASSIC_ROWS: NightStage[] = ["AWAKE", "ASLEEP"]

/** A stage's row: on a night with stages, plain "asleep" is drawn as light sleep. */
function rowIndex(rows: NightStage[], stage: NightStage): number {
  return rows === STAGED_ROWS && stage === "ASLEEP" ? 2 : rows.indexOf(stage)
}

/* ── Hypnogram ──────────────────────────────────────────────────────────── */

export function Hypnogram({
  spans,
  bed,
  wake,
  totals,
}: {
  spans: NightSpan[]
  bed: number
  wake: number
  totals: Record<NightStage, number>
}) {
  const staged = spans.some((span) => span.stage === "DEEP" || span.stage === "LIGHT" || span.stage === "REM")
  const rows = staged ? STAGED_ROWS : CLASSIC_ROWS
  const height = rows.length * ROW
  const middle = (row: number) => row * ROW + ROW / 2
  const [width, setWidth] = useState(0)
  const right = Math.max(GUTTER, width)
  const length = Math.max(1, wake - bed)
  const xAt = (time: number) => nightX(time, bed, wake, right)
  const scrub = useScrub(GUTTER, right)
  const grow = useEntry({ delay: 220, duration: 1100, easing: EASE_OUT })

  // The night as plain numbers, for the UI thread.
  const night = useMemo(
    () => ({
      starts: spans.map((span) => span.start),
      ends: spans.map((span) => span.end),
      rows: spans.map((span) => rowIndex(rows, span.stage)),
      labels: rows.map((row) => STAGE[row].label),
      colors: rows.map((row) => STAGE[row].color),
      bedMinute: minuteOfDay(bed),
    }),
    [spans, rows, bed],
  )
  const { x } = scrub
  const rowAt = useDerivedValue(() => {
    const t = bed + ((x.value - GUTTER) / Math.max(1, right - GUTTER)) * length
    for (let i = 0; i < night.starts.length; i++) {
      if (t >= night.starts[i] && t < night.ends[i]) return night.rows[i]
    }
    return -1
  })
  const readout = useDerivedValue(() => {
    const t = bed + ((x.value - GUTTER) / Math.max(1, right - GUTTER)) * length
    const clock = clockText(night.bedMinute + (t - bed) / MINUTE_MS)
    const row = rowAt.value
    return row < 0 ? clock : `${clock}  ·  ${night.labels[row]}`
  })
  const readoutColor = useDerivedValue(() => (rowAt.value < 0 ? colors.foreground : night.colors[rowAt.value]))
  useScrubTicks(scrub, rowAt)
  const reveal = useAnimatedStyle(() => ({ width: GUTTER + (right - GUTTER) * grow.value }))

  const shownRows = rows.map((row) => ({
    row,
    minutes: row === "LIGHT" ? totals.LIGHT + totals.ASLEEP : totals[row],
  }))
  const whole = shownRows.reduce((sum, entry) => sum + entry.minutes, 0)

  return (
    <View>
      <View style={styles.readoutRow}>
        <HideWhileScrubbing scrub={scrub} style={styles.readoutLayer}>
          <T size={px(10)} c={mutedFg(0.5)}>
            Drag across the night to read a moment
          </T>
        </HideWhileScrubbing>
        <ScrubReadout scrub={scrub} text={readout} color={readoutColor} width={READOUT_WIDTH} right={right} style={styles.readoutText} />
      </View>

      <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
        <View
          style={{ height }}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`The night's stages: ${shownRows
            .filter((entry) => entry.minutes >= 1)
            .map((entry) => `${STAGE[entry.row].label} ${formatHm(entry.minutes)}`)
            .join(", ")}. Drag across to read the stage at a moment.`}
        >
          {rows.map((row, index) => (
            <View key={row} style={[styles.rowLabel, { top: index * ROW }]} pointerEvents="none">
              <T size={px(10)} w="semibold" c={alpha(STAGE[row].color, 0.9)} numberOfLines={1}>
                {STAGE[row].label}
              </T>
            </View>
          ))}
          {width > 0 && (
            <Animated.View style={[styles.reveal, { height }, reveal]} pointerEvents="none">
              <Svg width={width} height={height}>
                <Defs>
                  {/* Down the rows, each at its stage's colour: a joining line shows where it goes from and to. */}
                  <LinearGradient id="hypnoRows" gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={0} y2={height}>
                    {rows.map((row, index) => (
                      <Stop key={row} offset={(index + 0.5) / rows.length} stopColor={STAGE[row].color} />
                    ))}
                  </LinearGradient>
                </Defs>
                {rows.map((row, index) => (
                  <Line key={row} x1={GUTTER} x2={width} y1={middle(index)} y2={middle(index)} stroke={white(0.05)} strokeWidth={1} />
                ))}
                {spans.map((span, index) => {
                  const next = spans[index + 1]
                  if (!next || next.start - span.end > 2 * MINUTE_MS) return null
                  const joinX = xAt(next.start)
                  return (
                    <Line
                      key={`join${span.start}`}
                      x1={joinX}
                      x2={joinX}
                      y1={middle(rowIndex(rows, span.stage))}
                      y2={middle(rowIndex(rows, next.stage))}
                      stroke="url(#hypnoRows)"
                      strokeWidth={1.5}
                      strokeOpacity={0.55}
                    />
                  )
                })}
                {spans.map((span) => {
                  const left = xAt(span.start)
                  const barWidth = Math.max(2, xAt(span.end) - left)
                  const barHeight = ROW * BAR
                  return (
                    <Rect
                      key={`bar${span.start}`}
                      x={left}
                      y={middle(rowIndex(rows, span.stage)) - barHeight / 2}
                      width={barWidth}
                      height={barHeight}
                      rx={Math.min(4, barWidth / 2)}
                      fill={STAGE[span.stage].color}
                    />
                  )
                })}
              </Svg>
            </Animated.View>
          )}
          <ScrubLine scrub={scrub} color={white(0.55)} />
        </View>
      </GestureDetector>

      <NightAxis bed={bed} wake={wake} width={width} />

      {/* Each stage's time and share of the night, under its row's colour. */}
      <View style={styles.values}>
        {shownRows.map((entry) => (
          <View
            key={entry.row}
            style={styles.value}
            accessible
            accessibilityLabel={`${STAGE[entry.row].label}: ${formatHm(entry.minutes)}, ${whole > 0 ? Math.round((entry.minutes / whole) * 100) : 0} percent`}
          >
            <View style={[styles.valueBar, { backgroundColor: STAGE[entry.row].color }]} />
            <T size={px(10)} w="semibold" c={alpha(STAGE[entry.row].color, 0.95)} numberOfLines={1}>
              {STAGE[entry.row].label}
            </T>
            <T v="sm" w="semibold" tabular numberOfLines={1}>
              {formatHm(entry.minutes)}
            </T>
            <T size={px(10)} c={mutedFg(0.65)} tabular>
              {whole > 0 ? `${Math.round((entry.minutes / whole) * 100)}%` : "—"}
            </T>
          </View>
        ))}
      </View>
    </View>
  )
}

/* ── Heart rate asleep ──────────────────────────────────────────────────── */

export function HeartAsleep({
  samples,
  bed,
  wake,
  resting,
}: {
  samples: SleepHeartRateSample[]
  bed: number
  wake: number
  resting: number | null
}) {
  const points = useMemo(
    () =>
      samples
        .map((sample) => ({ t: Date.parse(sample.time), bpm: sample.bpm }))
        .filter((point) => point.t >= bed && point.t <= wake && point.bpm > 0)
        .sort((a, b) => a.t - b.t),
    [samples, bed, wake],
  )
  const [width, setWidth] = useState(0)
  const right = Math.max(GUTTER, width)
  const scrub = useScrub(GUTTER, right)
  const grow = useEntry({ delay: 320, duration: 1100, easing: EASE_OUT })

  const values = points.map((point) => point.bpm)
  const low = values.length ? Math.min(...values) : 0
  const high = values.length ? Math.max(...values) : 0
  const floor = Math.floor((Math.min(low, resting ?? low) - 4) / 5) * 5
  const ceiling = Math.ceil((high + 4) / 5) * 5
  const yAt = (bpm: number) => heartY(bpm, floor, ceiling)

  // The line and the soft fill under it, broken where the samples stop for a while.
  const paths = useMemo(() => {
    if (right <= GUTTER || points.length < 2) return { line: "", fill: "" }
    let line = ""
    let fill = ""
    let run: { x: number; y: number }[] = []
    const flush = () => {
      if (run.length > 1) {
        line += run.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ") + " "
        fill +=
          `M${run[0].x.toFixed(1)} ${HEART_PLOT} ` +
          run.map((point) => `L${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ") +
          ` L${run[run.length - 1].x.toFixed(1)} ${HEART_PLOT} Z `
      }
      run = []
    }
    points.forEach((point, index) => {
      if (index > 0 && point.t - points[index - 1].t > HEART_GAP_MS) flush()
      run.push({ x: nightX(point.t, bed, wake, right), y: heartY(point.bpm, floor, ceiling) })
    })
    flush()
    return { line, fill }
  }, [points, right, bed, wake, floor, ceiling])

  // The samples as plain numbers, for the UI thread.
  const plot = useMemo(
    () => ({
      xs: points.map((point) => nightX(point.t, bed, wake, right)),
      ys: points.map((point) => heartY(point.bpm, floor, ceiling)),
      bpms: points.map((point) => Math.round(point.bpm)),
      minutes: points.map((point) => minuteOfDay(point.t)),
      hours: points.map((point) => Math.floor((point.t - bed) / HOUR_MS)),
    }),
    [points, right, bed, wake, floor, ceiling],
  )
  const { x, shown } = scrub
  const picked = useDerivedValue(() => {
    const { xs } = plot
    if (xs.length === 0) return -1
    // The samples run left to right: find the nearest by halving.
    let lo = 0
    let hi = xs.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (xs[mid] < x.value) lo = mid
      else hi = mid
    }
    return Math.abs(xs[lo] - x.value) <= Math.abs(xs[hi] - x.value) ? lo : hi
  })
  const hour = useDerivedValue(() => (picked.value < 0 ? -1 : plot.hours[picked.value]))
  useScrubTicks(scrub, hour)
  const readout = useDerivedValue(() => {
    const index = picked.value
    if (index < 0) return ""
    return `${clockText(plot.minutes[index])}  ·  ${plot.bpms[index]} bpm`
  })
  const dot = useAnimatedStyle(() => {
    const index = picked.value
    if (index < 0) return { opacity: 0 }
    return {
      opacity: shown.value,
      transform: [{ translateX: plot.xs[index] - DOT / 2 }, { translateY: plot.ys[index] - DOT / 2 }],
    }
  })
  const reveal = useAnimatedStyle(() => ({ width: GUTTER + (right - GUTTER) * grow.value }))

  if (points.length < 2) return null
  const ticks = [floor, Math.round((floor + ceiling) / 2 / 5) * 5, ceiling].filter(
    (tick, index, list) => list.indexOf(tick) === index,
  )

  return (
    <View>
      <View style={styles.readoutRow}>
        <HideWhileScrubbing scrub={scrub} style={styles.readoutLayer}>
          <T size={px(10)} c={mutedFg(0.5)}>
            Drag across to read the bpm at a moment
          </T>
        </HideWhileScrubbing>
        <ScrubReadout scrub={scrub} text={readout} width={READOUT_WIDTH} right={right} style={[styles.readoutText, { color: HEART }]} />
      </View>

      <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
        <View
          style={{ height: HEART_PLOT }}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Heart rate asleep, from ${Math.round(low)} to ${Math.round(high)} beats per minute${
            resting != null ? `; resting ${resting}` : ""
          }. Drag across to read the bpm at a moment.`}
        >
          {/* The bpm scale in the gutter. */}
          {ticks.map((tick) => (
            <View key={tick} style={[styles.scaleTick, { top: yAt(tick) - TICK / 2 }]} pointerEvents="none">
              <T size={px(9)} w="semibold" c={mutedFg(0.6)} tabular>
                {tick}
              </T>
            </View>
          ))}
          {resting != null && resting > floor && resting < ceiling ? (
            <View style={[styles.resting, { top: yAt(resting) }]} pointerEvents="none">
              <DashedLine color={alpha(HEART, 0.4)} thickness={1} dash={3} />
              <T size={px(8)} w="semibold" c={alpha(HEART, 0.8)} style={styles.restingLabel}>
                {`RESTING ${resting}`}
              </T>
            </View>
          ) : null}
          {width > 0 && (
            <Animated.View style={[styles.reveal, { height: HEART_PLOT }, reveal]} pointerEvents="none">
              <Svg width={width} height={HEART_PLOT}>
                <Defs>
                  <LinearGradient id="heartAsleepFill" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={HEART} stopOpacity={0.22} />
                    <Stop offset="1" stopColor={HEART} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Path d={paths.fill} fill="url(#heartAsleepFill)" />
                <Path d={paths.line} fill="none" stroke={HEART} strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
              </Svg>
            </Animated.View>
          )}
          <ScrubLine scrub={scrub} color={alpha(HEART, 0.6)} />
          <Animated.View pointerEvents="none" style={[styles.dot, dot]} />
        </View>
      </GestureDetector>

      <NightAxis bed={bed} wake={wake} width={width} />
    </View>
  )
}

/* ── The hours along the bottom ─────────────────────────────────────────── */

function NightAxis({ bed, wake, width }: { bed: number; wake: number; width: number }) {
  if (width <= 0) return <View style={styles.axis} />
  const length = Math.max(1, wake - bed)
  const xAt = (time: number) => GUTTER + ((time - bed) / length) * (width - GUTTER)
  const every = length > 9 * HOUR_MS ? 2 : 1
  const first = new Date(bed)
  first.setMinutes(0, 0, 0)
  const hours: number[] = []
  for (let time = first.getTime() + HOUR_MS; time < wake; time += HOUR_MS) hours.push(time)
  return (
    <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {hours
        .filter((time) => new Date(time).getHours() % every === 0)
        .map((time) => {
          // Centred on its hour; the gutter is empty along the axis, so a label may reach into it.
          const left = Math.max(0, Math.min(width - AXIS_LABEL, xAt(time) - AXIS_LABEL / 2))
          return (
            <T key={time} size={px(10)} c={mutedFg(0.7)} numberOfLines={1} style={[styles.axisLabel, { left }]}>
              {hourLabel(new Date(time).getHours())}
            </T>
          )
        })}
    </View>
  )
}

const styles = StyleSheet.create({
  readoutRow: { height: READOUT, justifyContent: "center", marginBottom: sp(1) },
  readoutLayer: { position: "absolute", left: GUTTER, right: 0, top: 0, bottom: 0, justifyContent: "center" },
  readoutText: { fontSize: px(12) },
  rowLabel: { position: "absolute", left: 0, width: GUTTER - sp(1), height: ROW, justifyContent: "center" },
  reveal: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
  axis: { height: sp(5), marginTop: sp(1.5) },
  axisLabel: { position: "absolute", top: 0, width: AXIS_LABEL, textAlign: "center" },
  values: { flexDirection: "row", gap: sp(2), marginTop: sp(2) },
  value: { flex: 1, minWidth: 0, gap: sp(0.5) },
  valueBar: { height: 3, borderRadius: 2, marginBottom: sp(1) },
  scaleTick: { position: "absolute", left: 0, width: GUTTER - sp(2), height: TICK, alignItems: "flex-end", justifyContent: "center" },
  resting: { position: "absolute", left: GUTTER, right: 0, height: 1 },
  restingLabel: { position: "absolute", right: 0, bottom: sp(0.5), letterSpacing: px(8) * 0.12 },
  dot: {
    position: "absolute",
    left: 0,
    top: 0,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: HEART,
    borderWidth: 1.5,
    borderColor: "#14080c",
  },
})
