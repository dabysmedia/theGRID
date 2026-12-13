/**
 * Heart-rate trace clipped to the sleep interval, with a scrub readout. Port
 * of `SleepHeartRateChart` in the web app's SleepStageViews.tsx.
 */
import { format } from "date-fns"
import { useCallback, useId, useMemo, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg"

import { Reveal, ScrubLayer, useEntry } from "~/features/hub/areas/sleep/motion"
import { Caption } from "~/features/hub/areas/sleep/parts"
import type { SleepHeartRateSample } from "~/features/hub/areas/sleep/stages"
import { useScrub } from "~/features/hub/areas/sleep/useScrub"
import { alpha, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

/** The web chart's box: a 210-unit-tall drawing shown 230px tall. */
const PLOT_HEIGHT = 230
const VIEW_HEIGHT = 210
const SCALE_Y = PLOT_HEIGHT / VIEW_HEIGHT
const TRACE = "#93c5fd"
const SKY_100 = "#e0f2fe"
const SKY_200 = "#bae6fd"
const SKY_300 = "#7dd3fc"

export function SleepHeartRateChart({
  samples,
  bedtime,
  wakeTime,
}: {
  samples: SleepHeartRateSample[]
  bedtime: string
  wakeTime: string
}) {
  const gradientId = "sleephr" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [width, setWidth] = useState(0)
  const [scrubRatio, setScrubRatio] = useState<number | null>(null)
  const start = new Date(bedtime).getTime()
  const end = new Date(wakeTime).getTime()

  const points = useMemo(
    () =>
      samples
        .map((sample) => ({ time: new Date(sample.time).getTime(), bpm: Number(sample.bpm) }))
        .filter(
          (sample) =>
            Number.isFinite(sample.time) && Number.isFinite(sample.bpm) && sample.time >= start && sample.time <= end,
        )
        .sort((a, b) => a.time - b.time),
    [samples, start, end],
  )

  const clearScrub = useCallback(() => setScrubRatio(null), [])
  const { hit } = useScrub({ onScrub: setScrubRatio, onClear: clearScrub })

  // The trace draws left to right, then the fill rises in under it.
  const draw = useEntry({ delay: 280, duration: 1800 })
  const fill = useEntry({ delay: 450, duration: 1300 })
  const drawStyle = useAnimatedStyle(() => ({ width: `${draw.value * 100}%` }))
  const fillStyle = useAnimatedStyle(() => ({
    opacity: fill.value,
    transform: [{ translateY: (1 - fill.value) * 8 }],
  }))

  if (points.length < 2 || end <= start) return null

  const bpms = points.map((point) => point.bpm)
  const minBpm = Math.min(...bpms)
  const maxBpm = Math.max(...bpms)
  const low = Math.max(30, Math.floor(minBpm / 5) * 5 - 5)
  const high = Math.ceil(maxBpm / 5) * 5 + 5
  const span = Math.max(10, high - low)
  const xFor = (time: number) => ((time - start) / (end - start)) * width
  const yFor = (bpm: number) => (188 - ((bpm - low) / span) * 158) * SCALE_Y
  const line = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${xFor(point.time)} ${yFor(point.bpm)}`)
    .join(" ")
  const floor = 188 * SCALE_Y
  const area = `${line} L ${xFor(points[points.length - 1].time)} ${floor} L ${xFor(points[0].time)} ${floor} Z`
  const avg = Math.round(bpms.reduce((sum, value) => sum + value, 0) / bpms.length)
  const ticks = [high, low + span / 2, low]

  const activePoint = (() => {
    if (scrubRatio == null) return null
    const targetTime = start + scrubRatio * (end - start)
    if (targetTime <= points[0].time) return { time: targetTime, bpm: points[0].bpm }
    if (targetTime >= points[points.length - 1].time) return { time: targetTime, bpm: points[points.length - 1].bpm }
    const rightIndex = points.findIndex((point) => point.time >= targetTime)
    const left = points[Math.max(0, rightIndex - 1)]
    const right = points[Math.max(0, rightIndex)]
    const ratio = (targetTime - left.time) / Math.max(1, right.time - left.time)
    return { time: targetTime, bpm: left.bpm + (right.bpm - left.bpm) * ratio }
  })()

  const onPlotLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width
    if (Math.abs(next - width) > 0.5) setWidth(next)
  }

  return (
    <Reveal delay={120} style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <T v="hudSubsection">Heart rate during sleep</T>
          <Caption>Google Health · {points.length} samples</Caption>
        </View>
        <View style={styles.average}>
          <T v="2xl" w="semibold" c={alpha(SKY_100, 0.9)} tabular>
            {avg}
          </T>
          <T v="hudMicro" c={mutedFg(0.45)}>
            avg bpm
          </T>
        </View>
      </View>

      <View style={styles.grid}>
        <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {ticks.map((value) => (
            <T key={value} size={px(9)} w="semibold" c={mutedFg(0.55)} style={[styles.tick, { top: yFor(value) }]}>
              {Math.round(value)}
            </T>
          ))}
        </View>

        <View
          style={styles.plot}
          onLayout={onPlotLayout}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Sleep heart rate averaged ${avg} beats per minute, between ${minBpm} and ${maxBpm}`}
        >
          {width > 0 && (
            <>
              <Svg width={width} height={PLOT_HEIGHT} style={styles.layer}>
                {[low, low + span / 2, high].map((value) => (
                  <Line
                    key={value}
                    x1={0}
                    x2={width}
                    y1={yFor(value)}
                    y2={yFor(value)}
                    stroke={white(0.055)}
                    strokeWidth={1}
                  />
                ))}
                {[0.5, width - 0.5].map((x) => (
                  <Line
                    key={x}
                    x1={x}
                    x2={x}
                    y1={20 * SCALE_Y}
                    y2={194 * SCALE_Y}
                    stroke={white(0.28)}
                    strokeWidth={1}
                    strokeDasharray="5 5"
                  />
                ))}
              </Svg>

              <Animated.View style={[styles.layer, fillStyle]}>
                <Svg width={width} height={PLOT_HEIGHT}>
                  <Defs>
                    <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={SKY_300} stopOpacity={0.28} />
                      <Stop offset="1" stopColor={SKY_300} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Path d={area} fill={`url(#${gradientId})`} />
                </Svg>
              </Animated.View>

              <Animated.View style={[styles.clip, drawStyle]}>
                <Svg width={width} height={PLOT_HEIGHT}>
                  {/* A soft wide stroke under the trace stands in for the web's blur glow. */}
                  <Path
                    d={line}
                    fill="none"
                    stroke={alpha(TRACE, 0.14)}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Path
                    d={line}
                    fill="none"
                    stroke={TRACE}
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Animated.View>

              {activePoint && scrubRatio != null ? (
                <ScrubLayer>
                  <Svg width={width} height={PLOT_HEIGHT} style={styles.layer}>
                    <Line
                      x1={scrubRatio * width}
                      x2={scrubRatio * width}
                      y1={18 * SCALE_Y}
                      y2={194 * SCALE_Y}
                      stroke={white(0.55)}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    <Circle
                      cx={xFor(activePoint.time)}
                      cy={yFor(activePoint.bpm)}
                      r={4.5}
                      fill={SKY_200}
                      stroke="#0f172a"
                      strokeWidth={2}
                    />
                  </Svg>
                  <View
                    style={[styles.readout, { left: `${Math.max(12, Math.min(88, scrubRatio * 100))}%` }]}
                    pointerEvents="none"
                  >
                    <T v="lg" w="semibold" c={SKY_100} tabular style={styles.readoutValue}>
                      {Math.round(activePoint.bpm)}
                    </T>
                    <T v="hudMicro" c={alpha(SKY_200, 0.6)}>
                      bpm
                    </T>
                    <T size={px(9)} w="semibold" c={mutedFg(0.55)} style={styles.readoutTime}>
                      {format(new Date(activePoint.time), "h:mm a")}
                    </T>
                  </View>
                </ScrubLayer>
              ) : null}
            </>
          )}
          <View style={styles.layer} {...hit} />
        </View>
      </View>

      <View style={styles.footer}>
        <T size={px(10)} w="semibold" c={mutedFg(0.55)} style={styles.footerText}>
          {format(new Date(start), "h:mm a")}
        </T>
        <T size={px(10)} w="semibold" c={mutedFg(0.55)} style={styles.footerText}>
          {minBpm}–{maxBpm} bpm range
        </T>
        <T size={px(10)} w="semibold" c={mutedFg(0.55)} style={styles.footerText}>
          {format(new Date(end), "h:mm a")}
        </T>
      </View>
    </Reveal>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.1)",
    padding: sp(4),
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: sp(3),
    marginBottom: sp(2),
  },
  headerText: { flex: 1, minWidth: 0 },
  average: { alignItems: "flex-end" },
  grid: { flexDirection: "row", gap: sp(2.5) },
  axis: { width: rem(2.5), height: PLOT_HEIGHT },
  tick: { position: "absolute", right: 0, transform: [{ translateY: "-50%" }], letterSpacing: px(9) * 0.14 },
  plot: { flex: 1, minWidth: 0, height: PLOT_HEIGHT },
  layer: { ...absoluteFill },
  clip: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  readout: {
    position: "absolute",
    top: sp(1),
    zIndex: 30,
    minWidth: rem(6.5),
    transform: [{ translateX: "-50%" }],
    alignItems: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(SKY_200, 0.15),
    backgroundColor: "rgba(16, 21, 29, 0.95)",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.35)",
  },
  readoutValue: { lineHeight: rem(1.5) },
  readoutTime: { marginTop: sp(1), textTransform: "uppercase", letterSpacing: px(9) * 0.1 },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: sp(1.5) },
  footerText: { textTransform: "uppercase", letterSpacing: px(10) * 0.12 },
})
