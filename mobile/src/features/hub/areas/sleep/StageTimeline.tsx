/**
 * The night's hypnogram: a stepped trace through awake / REM / light / deep,
 * with a scrub readout. Port of `StageTimeline` in the web app's
 * SleepStageViews.tsx.
 */
import { format } from "date-fns"
import { useCallback, useId, useMemo, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg"

import { ScrubLayer, useEntry } from "~/features/hub/areas/sleep/motion"
import { Caption } from "~/features/hub/areas/sleep/parts"
import {
  STAGE_ORDER,
  STAGE_STYLE,
  asStageKey,
  formatSleepMinutes,
  type SleepStageKey,
  type SleepStageSegment,
} from "~/features/hub/areas/sleep/stages"
import { useScrub } from "~/features/hub/areas/sleep/useScrub"
import { alpha, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

/** The web chart's box: a 121-unit-tall drawing shown 190px tall. */
const PLOT_HEIGHT = 190
const VIEW_HEIGHT = 121
const SCALE_Y = PLOT_HEIGHT / VIEW_HEIGHT
const STAGE_Y: Record<SleepStageKey, number> = { AWAKE: 17, REM: 46, LIGHT: 75, DEEP: 104 }
const TRACE = "#7dd3fc"
const INDIGO_200 = "#c7d2fe"

type Stage = { key: SleepStageKey; start: number; end: number }

export function StageTimeline({ stages }: { stages: SleepStageSegment[] }) {
  const gradientId = "sleepstages" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [width, setWidth] = useState(0)
  const [scrub, setScrub] = useState<{ ratio: number; index: number } | null>(null)

  const normalized = useMemo(
    () =>
      stages
        .map((stage) => ({
          key: asStageKey(stage.type),
          start: new Date(stage.startTime).getTime(),
          end: new Date(stage.endTime).getTime(),
        }))
        .filter(
          (stage): stage is Stage =>
            stage.key != null && Number.isFinite(stage.start) && Number.isFinite(stage.end) && stage.end > stage.start,
        )
        .sort((a, b) => a.start - b.start),
    [stages],
  )

  const start = normalized[0]?.start ?? 0
  const end = normalized[normalized.length - 1]?.end ?? 0
  const total = end - start

  const clearScrub = useCallback(() => setScrub(null), [])
  const applyScrub = useCallback(
    (ratio: number) => {
      if (!Number.isFinite(total) || total <= 0 || normalized.length === 0) return
      const time = start + ratio * total
      const index = normalized.findIndex((stage) => time >= stage.start && time <= stage.end)
      // Between two segments the last stage read stays up, as on the web.
      setScrub((previous) => (index >= 0 ? { ratio, index } : previous ? { ratio, index: previous.index } : null))
    },
    [normalized, start, total],
  )
  const { hit } = useScrub({ onScrub: applyScrub, onClear: clearScrub })

  // The whole trace sweeps in from the left edge.
  const draw = useEntry({ delay: 220, duration: 1700 })
  const drawStyle = useAnimatedStyle(() => ({
    opacity: draw.value,
    transform: [{ scaleX: Math.max(0.001, draw.value) }],
  }))

  if (normalized.length === 0) return null
  if (!Number.isFinite(total) || total <= 0) return null

  const xFor = (time: number) => ((time - start) / total) * width
  const yFor = (key: SleepStageKey) => STAGE_Y[key] * SCALE_Y
  let trace = `M ${xFor(normalized[0].start)} ${yFor(normalized[0].key)}`
  normalized.forEach((stage, index) => {
    if (index > 0) trace += ` H ${xFor(stage.start)} V ${yFor(stage.key)}`
    trace += ` H ${xFor(stage.end)}`
  })
  const area = `${trace} V ${PLOT_HEIGHT} H 0 Z`
  const activeStage = scrub ? normalized[scrub.index] : null
  const bandHeight = 12 * SCALE_Y

  const onPlotLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width
    if (Math.abs(next - width) > 0.5) setWidth(next)
  }

  const minutesIn = (key: SleepStageKey) =>
    Math.round(
      normalized.filter((stage) => stage.key === key).reduce((sum, stage) => sum + (stage.end - stage.start), 0) /
        60000,
    )

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <T v="hudSubsection" accessibilityRole="header">
            Sleep architecture
          </T>
          <Caption>Stage depth across the night</Caption>
        </View>
        <T v="hudMicro" c={alpha(INDIGO_200, 0.65)}>
          Layered timeline
        </T>
      </View>

      <View style={styles.grid}>
        <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {STAGE_ORDER.map((key) => (
            <T key={key} size={px(9)} w="semibold" c={mutedFg(0.55)} style={[styles.axisLabel, { top: yFor(key) }]}>
              {STAGE_STYLE[key].label}
            </T>
          ))}
        </View>

        <View style={styles.plotColumn}>
          <View
            style={styles.plot}
            onLayout={onPlotLayout}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Layered sleep stages from bedtime to wake time, ${format(new Date(start), "h:mm a")} to ${format(
              new Date(end),
              "h:mm a",
            )}: ${STAGE_ORDER.map((key) => `${STAGE_STYLE[key].label} ${formatSleepMinutes(minutesIn(key))}`).join(", ")}`}
          >
            {width > 0 && (
              <>
                <Svg width={width} height={PLOT_HEIGHT} style={styles.layer}>
                  {STAGE_ORDER.map((key) => (
                    <Line
                      key={key}
                      x1={0}
                      x2={width}
                      y1={yFor(key)}
                      y2={yFor(key)}
                      stroke={white(0.055)}
                      strokeWidth={1}
                    />
                  ))}
                </Svg>

                <Animated.View style={[styles.layer, styles.draw, drawStyle]}>
                  <Svg width={width} height={PLOT_HEIGHT}>
                    <Defs>
                      <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#67e8f9" stopOpacity={0.24} />
                        <Stop offset="0.55" stopColor="#60a5fa" stopOpacity={0.14} />
                        <Stop offset="1" stopColor="#4f46e5" stopOpacity={0.04} />
                      </LinearGradient>
                    </Defs>
                    <Path d={area} fill={`url(#${gradientId})`} />
                    {/* A soft wide stroke under the trace stands in for the web's blur glow. */}
                    <Path d={trace} fill="none" stroke={alpha(TRACE, 0.14)} strokeWidth={6} strokeLinejoin="round" />
                    <Path d={trace} fill="none" stroke={TRACE} strokeWidth={2} strokeLinejoin="round" />
                    {normalized.map((stage, index) => {
                      const x = xFor(stage.start)
                      return (
                        <Rect
                          key={`${stage.start}-${index}`}
                          x={x}
                          y={yFor(stage.key) - bandHeight / 2}
                          width={Math.max(2, xFor(stage.end) - x)}
                          height={bandHeight}
                          rx={1.5}
                          ry={4}
                          fill={STAGE_STYLE[stage.key].color}
                          opacity={0.86}
                        />
                      )
                    })}
                  </Svg>
                </Animated.View>

                {activeStage && scrub ? (
                  <ScrubLayer>
                    <Svg width={width} height={PLOT_HEIGHT} style={styles.layer}>
                      <Line
                        x1={scrub.ratio * width}
                        x2={scrub.ratio * width}
                        y1={0}
                        y2={PLOT_HEIGHT}
                        stroke={white(0.55)}
                        strokeWidth={1}
                        strokeDasharray="3 3"
                      />
                    </Svg>
                    <View
                      style={[styles.readout, { left: `${Math.max(13, Math.min(87, scrub.ratio * 100))}%` }]}
                      pointerEvents="none"
                    >
                      <T v="hudMicro" c={STAGE_STYLE[activeStage.key].color}>
                        {STAGE_STYLE[activeStage.key].label}
                      </T>
                      <T size={px(11)} w="semibold" c={fg(0.9)} tabular style={styles.readoutRange}>
                        {format(new Date(activeStage.start), "h:mm a")} – {format(new Date(activeStage.end), "h:mm a")}
                      </T>
                      <T size={px(9)} c={mutedFg(0.5)} style={styles.readoutLength}>
                        {formatSleepMinutes((activeStage.end - activeStage.start) / 60000)}
                      </T>
                    </View>
                  </ScrubLayer>
                ) : null}
              </>
            )}
            <View style={styles.layer} {...hit} />
          </View>

          <View style={styles.footer}>
            {[start, start + total / 2, end].map((time) => (
              <T key={time} size={px(10)} w="semibold" c={mutedFg(0.55)} style={styles.footerText}>
                {format(new Date(time), "h:mm a")}
              </T>
            ))}
          </View>
        </View>
      </View>
    </View>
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
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    marginBottom: sp(3),
  },
  headerText: { flexShrink: 1, minWidth: 0 },
  grid: { flexDirection: "row", gap: sp(2.5) },
  axis: { width: rem(3.25), height: PLOT_HEIGHT },
  axisLabel: {
    position: "absolute",
    right: 0,
    transform: [{ translateY: "-50%" }],
    textTransform: "uppercase",
    letterSpacing: px(9) * 0.14,
  },
  plotColumn: { flex: 1, minWidth: 0 },
  plot: { height: PLOT_HEIGHT },
  layer: { ...absoluteFill },
  draw: { transformOrigin: "left" },
  readout: {
    position: "absolute",
    top: sp(1),
    zIndex: 30,
    minWidth: rem(7.5),
    transform: [{ translateX: "-50%" }],
    alignItems: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: "rgba(16, 21, 29, 0.95)",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.35)",
  },
  readoutRange: { marginTop: sp(1) },
  readoutLength: { marginTop: sp(0.5) },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: sp(1.5) },
  footerText: { textTransform: "uppercase", letterSpacing: px(10) * 0.12 },
})
