/**
 * Every heart-rate sample of the tracking day over the training-zone bands;
 * drag across it to read a moment's bpm and zone. Port of
 * src/components/vitals/HeartRateDayChart.tsx.
 */
import { format } from "date-fns"
import { memo, useId, useMemo, useState } from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg"

import { ratioToTime, type ScrubPoint } from "@/lib/chart-scrub"
import {
  plottableZoneBands,
  zoneForBpm,
  zoneLegend,
  type HeartRateZoneInfo,
  type HeartRateZoneThreshold,
} from "@/lib/heart-rate-zones"

import { alpha, colors, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { T } from "~/ui/Text"

import type { LoadStatus } from "./data"
import { DashedLine, HEART_COLOR, lh } from "./parts"
import { useChartScrub } from "./useChartScrub"

const HR_COLOR = HEART_COLOR
const SCRUB_DOT_RIM = "#14080c"

// The web chart's 1000 × 200 drawing box; the plot stretches it to its own size.
const VIEW_WIDTH = 1000
const VIEW_HEIGHT = 200
const PLOT_LEFT = 6
const PLOT_RIGHT = 994
const PLOT_TOP = 16
const PLOT_BOTTOM = 176
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP
const HEIGHT = sp(56)
const SCALE_Y = HEIGHT / VIEW_HEIGHT
const SCRUB_DOT = sp(2.5)
const LATEST_DOT = sp(1.5)
const SCALE_LINE = lh(px(9))

function yFor(value: number, min: number, max: number): number {
  const span = Math.max(1, max - min)
  return (PLOT_BOTTOM - ((value - min) / span) * PLOT_HEIGHT) * SCALE_Y
}

/** x of a moment in the 1000-wide drawing box. */
function xFor(t: number, start: number, end: number): number {
  const span = Math.max(1, end - start)
  return PLOT_LEFT + ((t - start) / span) * PLOT_WIDTH
}

/** Round bpm levels for the scale: three or four of them inside [min, max]. */
function bpmTicks(min: number, max: number): number[] {
  const step = [10, 20, 25, 40, 50].find((candidate) => (max - min) / candidate <= 4) ?? 50
  const ticks: number[] = []
  for (let tick = Math.ceil(min / step) * step; tick <= max; tick += step) ticks.push(tick)
  return ticks
}

function signed(value: number): string {
  return value > 0 ? `+${Math.round(value)}` : `${Math.round(value)}`
}

/** The drawing itself. Memoised, so scrubbing only repaints the readout and the marker over it. */
const DayPlot = memo(function DayPlot({
  points,
  width,
  yMin,
  yMax,
  bands,
  restingHeartRate,
}: {
  points: ScrubPoint[]
  width: number
  yMin: number
  yMax: number
  bands: Array<HeartRateZoneInfo & { from: number; to: number }>
  restingHeartRate: number | null
}) {
  const gradientId = "hrday" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const scaleX = width / VIEW_WIDTH
  const start = points[0]?.t ?? 0
  const end = points[points.length - 1]?.t ?? 0
  const left = PLOT_LEFT * scaleX
  const right = PLOT_RIGHT * scaleX
  const bottom = PLOT_BOTTOM * SCALE_Y
  const line = points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${(xFor(point.t, start, end) * scaleX).toFixed(1)},${yFor(point.v, yMin, yMax).toFixed(1)}`,
    )
    .join(" ")
  const area = line ? `${line} L ${right.toFixed(1)},${bottom} L ${left.toFixed(1)},${bottom} Z` : ""

  return (
    <Svg width={width} height={HEIGHT}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={HR_COLOR} stopOpacity={0.22} />
          <Stop offset="1" stopColor={HR_COLOR} stopOpacity={0} />
        </LinearGradient>
      </Defs>

      {bands.map((band) => (
        <Rect
          key={band.key}
          x={left}
          y={yFor(band.to, yMin, yMax)}
          width={right - left}
          height={Math.max(SCALE_Y, yFor(band.from, yMin, yMax) - yFor(band.to, yMin, yMax))}
          fill={band.color}
          opacity={0.08}
        />
      ))}

      {bpmTicks(yMin, yMax).map((tick) => (
        <Line
          key={tick}
          x1={left}
          x2={right}
          y1={yFor(tick, yMin, yMax)}
          y2={yFor(tick, yMin, yMax)}
          stroke={white(0.05)}
          strokeWidth={1}
        />
      ))}

      {restingHeartRate != null ? (
        <Line
          x1={left}
          x2={right}
          y1={yFor(restingHeartRate, yMin, yMax)}
          y2={yFor(restingHeartRate, yMin, yMax)}
          stroke={white(0.28)}
          strokeWidth={1}
          strokeDasharray="4 5"
        />
      ) : null}

      {area ? <Path d={area} fill={`url(#${gradientId})`} /> : null}
      {line ? (
        <Path d={line} fill="none" stroke={HR_COLOR} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
      ) : null}
    </Svg>
  )
})

export function HeartRateDayChart({
  samples,
  restingHeartRate,
  hrAvg,
  hrMin,
  hrMax,
  thresholds,
  status,
}: {
  samples: Array<{ time: string; bpm: number }>
  restingHeartRate: number | null
  hrAvg: number | null
  hrMin: number | null
  hrMax: number | null
  thresholds?: HeartRateZoneThreshold[] | null
  status: LoadStatus
}) {
  const [width, setWidth] = useState(0)
  const scaleX = width / VIEW_WIDTH

  const points = useMemo<ScrubPoint[]>(
    () =>
      samples
        .map((sample) => ({ t: new Date(sample.time).getTime(), v: sample.bpm }))
        .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v))
        .sort((a, b) => a.t - b.t),
    [samples],
  )

  const start = points[0]?.t ?? 0
  const end = points[points.length - 1]?.t ?? 0
  const values = points.map((point) => point.v)
  const min = hrMin ?? (values.length ? Math.min(...values) : 50)
  const max = hrMax ?? (values.length ? Math.max(...values) : 120)
  const yMin = Math.max(30, Math.floor((min - 8) / 5) * 5)
  const yMax = Math.ceil((max + 8) / 5) * 5
  const average = hrAvg ?? (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null)
  const latest = points[points.length - 1] ?? null
  const bands = useMemo(
    () => plottableZoneBands(thresholds, restingHeartRate, yMin, yMax),
    [thresholds, restingHeartRate, yMin, yMax],
  )
  const legend = useMemo(() => zoneLegend(thresholds, restingHeartRate), [restingHeartRate, thresholds])

  // The displayed bpm stays on recorded samples: the finger picks the nearest one.
  const sampleXs = useMemo(
    () => points.map((point) => xFor(point.t, start, end) * scaleX),
    [points, start, end, scaleX],
  )
  const scrub = useChartScrub(sampleXs, PLOT_LEFT * scaleX, PLOT_RIGHT * scaleX)
  const isScrubbing = scrub.index != null
  const sample = (scrub.index != null ? points[scrub.index] : null) ?? latest
  const zone = sample ? zoneForBpm(sample.v, thresholds, restingHeartRate) : null
  const vsRest = sample && restingHeartRate != null ? sample.v - restingHeartRate : null
  const vsAvg = sample && average != null ? sample.v - average : null

  const ticks = useMemo(() => {
    if (points.length < 2) return []
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const t = ratioToTime(start, end, ratio)
      return { t, label: format(new Date(t), "h a").toLowerCase() }
    })
  }, [end, points.length, start])

  const hairline = useAnimatedStyle(() => ({
    opacity: scrub.shown.value,
    transform: [{ translateX: scrub.x.value }],
  }))

  return (
    <View style={styles.section}>
      <View>
        <T v="hudSubsection" size={ui(10)} accessibilityRole="header">
          Heart rate
        </T>
        <T v="hudCaption" size={ui(10)} style={styles.caption}>
          Tracking day · zones from your profile
        </T>
      </View>

      <View style={styles.readout} accessibilityLiveRegion="polite">
        <View style={styles.readoutMain}>
          <T v="hudMicro" size={ui(9)}>{isScrubbing && sample ? format(new Date(sample.t), "h:mm a") : "Latest"}</T>
          <View style={styles.value}>
            <T v="3xl" tabular style={styles.valueNumber}>
              {sample ? Math.round(sample.v) : "—"}
            </T>
            <T size={px(11)} w="medium" c={mutedFg(0.5)} style={styles.valueUnit}>
              bpm
            </T>
          </View>
        </View>
        <View style={styles.readoutSide}>
          {zone ? (
            <T v="hudCaption" size={ui(10)} w="semibold" c={zone.color} style={styles.zone}>
              {zone.label}
            </T>
          ) : null}
          {vsRest != null ? (
            <T v="hudCaption" size={ui(10)} tabular style={styles.sideLine}>
              {signed(vsRest)} vs rest
            </T>
          ) : (
            <T v="hudCaption" size={ui(10)} tabular style={styles.sideLine}>
              {Math.round(min)}–{Math.round(max)}
            </T>
          )}
          {vsAvg != null ? (
            <T v="hudCaption" size={ui(10)} c={mutedFg(0.5)} tabular style={styles.sideLine}>
              {signed(vsAvg)} vs avg
            </T>
          ) : null}
        </View>
      </View>

      {status === "loading" ? (
        <T v="hudCaption" size={ui(10)}>Loading heart-rate samples…</T>
      ) : status === "error" ? (
        <T v="hudCaption" size={ui(10)}>Couldn’t load today’s heart rate.</T>
      ) : points.length < 2 ? (
        <T v="hudCaption" size={ui(10)}>Heart-rate samples will appear here after Google Health imports the day.</T>
      ) : (
        <View>
          <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
            <View
              style={styles.plot}
              onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Heart rate across the tracking day, from ${Math.round(min)} to ${Math.round(max)} beats per minute${
                average != null ? `, averaging ${Math.round(average)}` : ""
              }. Drag horizontally to inspect time, bpm, and zone.`}
            >
              {width > 0 && (
                <DayPlot
                  points={points}
                  width={width}
                  yMin={yMin}
                  yMax={yMax}
                  bands={bands}
                  restingHeartRate={restingHeartRate}
                />
              )}

              {/* The bpm scale, at the gridlines. */}
              <View style={styles.overlay} pointerEvents="none">
                {bpmTicks(yMin, yMax).map((tick) => (
                  <View key={tick} style={[styles.scaleTag, { top: yFor(tick, yMin, yMax) - SCALE_LINE / 2 }]}>
                    <T size={px(9)} w="semibold" c={mutedFg(0.75)} tabular style={styles.scaleText}>
                      {tick}
                    </T>
                  </View>
                ))}
                <T size={px(8)} w="semibold" c={mutedFg(0.75)} style={styles.unit}>
                  BPM
                </T>
              </View>

              <Animated.View style={[styles.hairline, hairline]} pointerEvents="none" />
              {width > 0 && isScrubbing && sample ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.scrubDot,
                    {
                      left: xFor(sample.t, start, end) * scaleX - SCRUB_DOT / 2,
                      top: yFor(sample.v, yMin, yMax) - SCRUB_DOT / 2,
                      backgroundColor: zone?.color ?? HR_COLOR,
                    },
                  ]}
                />
              ) : width > 0 && latest ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.latestDot,
                    {
                      left: xFor(latest.t, start, end) * scaleX - LATEST_DOT / 2,
                      top: yFor(latest.v, yMin, yMax) - LATEST_DOT / 2,
                    },
                  ]}
                />
              ) : null}
            </View>
          </GestureDetector>

          <View style={styles.hours} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {ticks.map((tick) => (
              <T key={tick.t} v="hudMicro" size={ui(9)}>
                {tick.label}
              </T>
            ))}
          </View>
          <View style={styles.legend}>
            {legend.map((band) => (
              <View key={band.label} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: band.color }]} />
                <T v="hudMicro" size={ui(9)} style={styles.legendText}>
                  {band.label}
                </T>
              </View>
            ))}
            {restingHeartRate != null ? (
              <View style={styles.legendItem}>
                <DashedLine color={white(0.4)} style={styles.legendDash} />
                <T v="hudMicro" size={ui(9)} style={styles.legendText}>
                  Rest {Math.round(restingHeartRate)}
                </T>
              </View>
            ) : null}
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
  zone: { letterSpacing: px(10) * 0.12 },
  sideLine: { marginTop: sp(0.5) },
  plot: { height: HEIGHT },
  overlay: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  scaleTag: {
    position: "absolute",
    left: 0,
    borderRadius: rem(0.25),
    backgroundColor: alpha(colors.background, 0.75),
    paddingHorizontal: sp(1),
  },
  scaleText: { lineHeight: SCALE_LINE },
  unit: {
    position: "absolute",
    left: 0,
    top: 0,
    paddingHorizontal: sp(1),
    lineHeight: lh(px(8)),
    letterSpacing: px(8) * 0.12,
  },
  hairline: {
    position: "absolute",
    left: 0,
    top: "8%",
    bottom: "12%",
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
  },
  latestDot: {
    position: "absolute",
    width: LATEST_DOT,
    height: LATEST_DOT,
    borderRadius: 9999,
    backgroundColor: HR_COLOR,
  },
  hours: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: sp(1.5) },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: sp(3), rowGap: sp(1), marginTop: sp(1.5) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  legendDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999 },
  legendDash: { width: sp(3.5) },
  legendText: { textTransform: "none", letterSpacing: 0 },
})
