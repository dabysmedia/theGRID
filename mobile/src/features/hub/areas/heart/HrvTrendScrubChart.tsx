/**
 * Nightly HRV over the last 14 days with resting heart rate dashed behind it;
 * drag across it to read a night. Port of
 * src/components/vitals/HrvTrendScrubChart.tsx.
 */
import { format } from "date-fns"
import { memo, useId, useMemo, useState } from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, Ellipse, Line, LinearGradient, Path, Stop } from "react-native-svg"

import { nearestDefinedIndex } from "@/lib/chart-scrub"

import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { T } from "~/ui/Text"

import type { LoadStatus, VitalsTrendDay } from "./data"
import { DashedLine, HEART_COLOR, lh } from "./parts"
import { useChartScrub } from "./useChartScrub"

const HRV_COLOR = "#d8e84c"
const RHR_COLOR = HEART_COLOR
/** The web's `oklch(0.84 0.14 112 / 28%)`. */
const HRV_AVERAGE_RULE = "rgba(205, 211, 95, 0.28)"
const SCRUB_DOT_RIM = "#11150a"

// The web chart's 1000 × 200 drawing box; the plot stretches it to its own size.
const VIEW_WIDTH = 1000
const VIEW_HEIGHT = 200
const PLOT_LEFT = 8
const PLOT_RIGHT = 992
const PLOT_TOP = 18
const PLOT_BOTTOM = 178
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP
const HEIGHT = sp(52)
const SCALE_Y = HEIGHT / VIEW_HEIGHT
const SCRUB_DOT = sp(2.5)
const SCALE_LINE = lh(px(9))

function yFor(value: number, min: number, max: number): number {
  const span = Math.max(1, max - min)
  return (PLOT_BOTTOM - ((value - min) / span) * PLOT_HEIGHT) * SCALE_Y
}

function domain(values: number[], pad: number): [number, number] {
  if (values.length === 0) return [0, 1]
  return [Math.min(...values) - pad, Math.max(...values) + pad]
}

/** The value a gridline at `stop` (0 = top of the plot, 1 = bottom) stands for. */
function valueAtStop(stop: number, min: number, max: number): number {
  return Math.round(max - stop * (max - min))
}

/** Where the gridlines sit, top to bottom; each is labelled on both sides. */
const GRID_STOPS = [0.2, 0.5, 0.8]
const stopY = (stop: number) => (PLOT_TOP + PLOT_HEIGHT * stop) * SCALE_Y

function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`
}

/** x of a day in the 1000-wide drawing box. */
function xAtIndex(index: number, count: number): number {
  if (count <= 1) return PLOT_LEFT
  return PLOT_LEFT + (index / (count - 1)) * PLOT_WIDTH
}

type Geometry = {
  hrvMin: number
  hrvMax: number
  rhrMin: number
  rhrMax: number
  hrvAvg: number | null
}

/** The drawing itself. Memoised, so scrubbing only repaints the readout and the marker over it. */
const TrendPlot = memo(function TrendPlot({
  days,
  width,
  geometry,
}: {
  days: VitalsTrendDay[]
  width: number
  geometry: Geometry
}) {
  const gradientId = "hrvtrend" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const scaleX = width / VIEW_WIDTH
  const { hrvMin, hrvMax, rhrMin, rhrMax, hrvAvg } = geometry
  const x = (index: number) => xAtIndex(index, days.length) * scaleX
  const pathThrough = (pick: (day: VitalsTrendDay) => number | null, min: number, max: number) => {
    const parts: string[] = []
    days.forEach((day, index) => {
      const value = pick(day)
      if (value == null || !Number.isFinite(value)) return
      parts.push(`${parts.length === 0 ? "M" : "L"}${x(index).toFixed(1)},${yFor(value, min, max).toFixed(1)}`)
    })
    return parts.join(" ")
  }
  const hrvPath = pathThrough((day) => day.hrvMs, hrvMin, hrvMax)
  const rhrPath = pathThrough((day) => day.restingHeartRate, rhrMin, rhrMax)
  const left = PLOT_LEFT * scaleX
  const right = PLOT_RIGHT * scaleX
  const bottom = PLOT_BOTTOM * SCALE_Y

  return (
    <Svg width={width} height={HEIGHT}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={HRV_COLOR} stopOpacity={0.18} />
          <Stop offset="1" stopColor={HRV_COLOR} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {GRID_STOPS.map((stop) => (
        <Line key={stop} x1={left} x2={right} y1={stopY(stop)} y2={stopY(stop)} stroke={white(0.05)} strokeWidth={1} />
      ))}
      {hrvAvg != null && (
        <Line
          x1={left}
          x2={right}
          y1={yFor(hrvAvg, hrvMin, hrvMax)}
          y2={yFor(hrvAvg, hrvMin, hrvMax)}
          stroke={HRV_AVERAGE_RULE}
          strokeWidth={1}
          strokeDasharray="3 5"
        />
      )}
      {hrvPath ? <Path d={`${hrvPath} L ${right},${bottom} L ${left},${bottom} Z`} fill={`url(#${gradientId})`} /> : null}
      {rhrPath ? (
        <Path
          d={rhrPath}
          fill="none"
          stroke={RHR_COLOR}
          strokeOpacity={0.65}
          strokeWidth={1.6}
          strokeDasharray="5 4"
          strokeLinejoin="round"
        />
      ) : null}
      {hrvPath ? (
        <Path d={hrvPath} fill="none" stroke={HRV_COLOR} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      ) : null}
      {days.map((day, index) =>
        day.hrvMs == null ? null : (
          <Ellipse
            key={day.date}
            cx={x(index)}
            cy={yFor(day.hrvMs, hrvMin, hrvMax)}
            rx={2.2 * scaleX}
            ry={2.2 * SCALE_Y}
            fill={HRV_COLOR}
          />
        ),
      )}
    </Svg>
  )
})

export function HrvTrendScrubChart({ days, status }: { days: VitalsTrendDay[]; status: LoadStatus }) {
  const [width, setWidth] = useState(0)
  const scaleX = width / VIEW_WIDTH

  const hrvValues = days.map((day) => day.hrvMs)
  const rhrValues = days.map((day) => day.restingHeartRate)
  const hrvKnown = hrvValues.filter((v): v is number => v != null && Number.isFinite(v))
  const rhrKnown = rhrValues.filter((v): v is number => v != null && Number.isFinite(v))
  const hasTrend = hrvKnown.length + rhrKnown.length > 0
  const [hrvMin, hrvMax] = domain(hrvKnown, 4)
  const [rhrMin, rhrMax] = domain(rhrKnown, 3)
  const hrvAvg = hrvKnown.length > 0 ? hrvKnown.reduce((sum, value) => sum + value, 0) / hrvKnown.length : null
  const geometry = useMemo(
    () => ({ hrvMin, hrvMax, rhrMin, rhrMax, hrvAvg }),
    [hrvMin, hrvMax, rhrMin, rhrMax, hrvAvg],
  )

  const latestIndex = useMemo(() => {
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i]?.hrvMs != null || days[i]?.restingHeartRate != null) return i
    }
    return Math.max(0, days.length - 1)
  }, [days])

  // The nights a finger can land on: those with an HRV reading (no blending between nights).
  const nights = useMemo(() => {
    const known = days.flatMap((day, index) => (day.hrvMs != null && Number.isFinite(day.hrvMs) ? [index] : []))
    return known.length ? known : [latestIndex]
  }, [days, latestIndex])
  const nightXs = useMemo(
    () => nights.map((index) => xAtIndex(index, days.length) * scaleX),
    [nights, days.length, scaleX],
  )
  const scrub = useChartScrub(nightXs, PLOT_LEFT * scaleX, PLOT_RIGHT * scaleX)
  const isScrubbing = scrub.index != null

  const sampleIndex =
    scrub.index != null
      ? (nights[scrub.index] ?? latestIndex)
      : (nearestDefinedIndex(hrvValues, latestIndex) ?? latestIndex)
  const rhrIndex = nearestDefinedIndex(rhrValues, sampleIndex)
  const activeDay = days[sampleIndex] ?? days[latestIndex]
  const actualHrv = activeDay?.hrvMs ?? null
  const actualRhr = activeDay?.restingHeartRate ?? (rhrIndex != null ? rhrValues[rhrIndex] : null)
  const vsAvg = actualHrv != null && hrvAvg != null ? Math.round(actualHrv - hrvAvg) : null

  const hairline = useAnimatedStyle(() => ({
    opacity: scrub.shown.value,
    transform: [{ translateX: scrub.x.value }],
  }))

  const firstDay = days[0]
  const lastDay = days[days.length - 1]

  return (
    <View style={styles.section}>
      <View>
        <T v="hudSubsection" size={ui(10)} accessibilityRole="header">
          HRV
        </T>
        <T v="hudCaption" size={ui(10)} style={styles.caption}>
          Nightly variability · last 14 days
        </T>
      </View>

      <View style={styles.readout} accessibilityLiveRegion="polite">
        <View style={styles.readoutMain}>
          <T v="hudMicro" size={ui(9)}>
            {isScrubbing && activeDay?.date ? format(parseDayKey(activeDay.date), "EEE, MMM d") : "Latest"}
          </T>
          <View style={styles.value}>
            <T v="3xl" tabular style={styles.valueNumber}>
              {actualHrv != null ? Math.round(actualHrv) : "—"}
            </T>
            <T size={px(11)} w="medium" c={mutedFg(0.5)} style={styles.valueUnit}>
              ms
            </T>
          </View>
        </View>
        <View style={styles.readoutSide}>
          {hrvAvg != null ? <T v="hudCaption" size={ui(10)}>14d avg {Math.round(hrvAvg)} ms</T> : null}
          {vsAvg != null ? (
            <T v="hudCaption" size={ui(10)} tabular style={styles.sideLine}>
              {signed(vsAvg)} vs avg
            </T>
          ) : null}
          {actualRhr != null ? (
            <T v="hudCaption" size={ui(10)} tabular style={styles.sideLine}>
              RHR {Math.round(actualRhr)} bpm
            </T>
          ) : null}
        </View>
      </View>

      {status === "loading" ? (
        <T v="hudCaption" size={ui(10)}>Loading recovery trend…</T>
      ) : status === "error" ? (
        <T v="hudCaption" size={ui(10)}>Couldn’t load HRV history.</T>
      ) : !hasTrend ? (
        <T v="hudCaption" size={ui(10)}>A few nights of Google Health data will fill in this recovery trend.</T>
      ) : (
        <View>
          <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
            <View
              style={styles.plot}
              onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`HRV recovery trend for the last 14 days${
                hrvAvg != null ? `, averaging ${Math.round(hrvAvg)} milliseconds` : ""
              }. Drag horizontally to inspect a day.`}
            >
              {width > 0 && <TrendPlot days={days} width={width} geometry={geometry} />}

              {/* The scales: HRV (ms) on the left, resting HR (bpm) on the right, each in its line's colour. */}
              <View style={styles.overlay} pointerEvents="none">
                {GRID_STOPS.map((stop) => (
                  <View key={stop} style={[styles.scaleRow, { top: stopY(stop) - SCALE_LINE / 2 }]}>
                    {hrvKnown.length > 0 ? (
                      <View style={styles.scaleTag}>
                        <T size={px(9)} w="semibold" c={HRV_COLOR} tabular style={styles.scaleText}>
                          {valueAtStop(stop, hrvMin, hrvMax)}
                        </T>
                      </View>
                    ) : (
                      <View />
                    )}
                    {rhrKnown.length > 0 && (
                      <View style={styles.scaleTag}>
                        <T size={px(9)} w="semibold" c={RHR_COLOR} tabular style={styles.scaleText}>
                          {valueAtStop(stop, rhrMin, rhrMax)}
                        </T>
                      </View>
                    )}
                  </View>
                ))}
                {hrvKnown.length > 0 && (
                  <T size={px(8)} w="semibold" c={HRV_COLOR} style={[styles.unit, styles.unitLeft]}>
                    MS
                  </T>
                )}
                {rhrKnown.length > 0 && (
                  <T size={px(8)} w="semibold" c={RHR_COLOR} style={[styles.unit, styles.unitRight]}>
                    BPM
                  </T>
                )}
              </View>

              <Animated.View style={[styles.hairline, hairline]} pointerEvents="none" />
              {isScrubbing && actualHrv != null && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.scrubDot,
                    {
                      left: xAtIndex(sampleIndex, days.length) * scaleX - SCRUB_DOT / 2,
                      top: yFor(actualHrv, hrvMin, hrvMax) - SCRUB_DOT / 2,
                    },
                  ]}
                />
              )}
            </View>
          </GestureDetector>

          <View style={styles.footer}>
            <T v="hudMicro" size={ui(9)}>{firstDay ? format(parseDayKey(firstDay.date), "MMM d") : ""}</T>
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={styles.legendLine} />
                <T v="hudMicro" size={ui(9)} style={styles.legendText}>
                  HRV ms
                </T>
              </View>
              <View style={styles.legendItem}>
                <DashedLine color={alpha(RHR_COLOR, 0.7)} style={styles.legendDash} />
                <T v="hudMicro" size={ui(9)} style={styles.legendText}>
                  RHR bpm
                </T>
              </View>
            </View>
            <T v="hudMicro" size={ui(9)}>{lastDay ? format(parseDayKey(lastDay.date), "MMM d") : ""}</T>
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: sp(3) },
  caption: { marginTop: sp(1) },
  readout: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(4) },
  readoutMain: { minWidth: 0 },
  value: { flexDirection: "row", alignItems: "baseline", marginTop: sp(1) },
  valueNumber: { lineHeight: rem(1.875), letterSpacing: rem(1.875) * -0.025 },
  valueUnit: { marginLeft: sp(1) },
  readoutSide: { alignItems: "flex-end" },
  sideLine: { marginTop: sp(0.5) },
  plot: { height: HEIGHT },
  overlay: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  scaleRow: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between" },
  scaleTag: { borderRadius: rem(0.25), backgroundColor: alpha(colors.background, 0.75), paddingHorizontal: sp(1) },
  scaleText: { lineHeight: SCALE_LINE },
  unit: { position: "absolute", top: 0, paddingHorizontal: sp(1), lineHeight: lh(px(8)), letterSpacing: px(8) * 0.12 },
  unitLeft: { left: 0 },
  unitRight: { right: 0 },
  hairline: {
    position: "absolute",
    left: 0,
    top: "8%",
    bottom: "10%",
    width: 1,
    backgroundColor: white(0.5),
  },
  scrubDot: {
    position: "absolute",
    width: SCRUB_DOT,
    height: SCRUB_DOT,
    borderRadius: 9999,
    borderWidth: 2,
    borderColor: SCRUB_DOT_RIM,
    backgroundColor: HRV_COLOR,
  },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: sp(1.5) },
  legend: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  legendLine: { width: sp(3.5), height: sp(0.5), borderRadius: 9999, backgroundColor: HRV_COLOR },
  legendDash: { width: sp(3.5) },
  legendText: { textTransform: "none", letterSpacing: 0 },
})
