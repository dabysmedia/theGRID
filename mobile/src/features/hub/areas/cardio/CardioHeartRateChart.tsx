/**
 * One session's heart rate: its average, the trace over the workout coloured
 * by zone (drag across it to read a moment), and the time spent in each zone.
 * Port of src/components/cardio/CardioHeartRateChart.tsx.
 */
import { useId, useState } from "react"
import { StyleSheet, View, type GestureResponderEvent } from "react-native"
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg"

import {
  CARDIO_HR_BUCKET_MS,
  cardioSessionZoneForBpm,
  type CardioSessionHeartRate,
} from "@/lib/cardio-session-heart-rate"
import { nearestSeriesPoint, plotRatioFromView, ratioToTime } from "@/lib/chart-scrub"

import { colors, px, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

// The web chart's viewBox; it is stretched to the plot's real size here.
const WIDTH = 400
const HEIGHT = 150
const LEFT = 30
const RIGHT = 394
const TOP = 10
const BOTTOM = 140
const PLOT_HEIGHT = sp(40)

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
  const gradientId = "sessionHr" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [width, setWidth] = useState(0)
  const [scrubRatio, setScrubRatio] = useState<number | null>(null)
  const { averageBpm, zones, measuredMinutes } = heartRate
  const points = Array.isArray(heartRate.points) ? heartRate.points : []
  const start = Date.parse(startTime)
  const end = Date.parse(endTime)
  const elapsed = (end - start) / 60_000
  const values = points.map(({ v }) => v)
  const min = points.length ? Math.floor((Math.min(...values) - 5) / 10) * 10 : 0
  const max = points.length ? Math.ceil((Math.max(...values) + 5) / 10) * 10 : 1
  const sx = width / WIDTH
  const sy = PLOT_HEIGHT / HEIGHT
  const x = (t: number) => (LEFT + ((t - start) / (end - start)) * (RIGHT - LEFT)) * sx
  const y = (v: number) => (BOTTOM - ((v - min) / (max - min)) * (BOTTOM - TOP)) * sy
  const line = points
    .map((point, index) => {
      const previous = points[index - 1]
      const command = previous && point.t - previous.t <= CARDIO_HR_BUCKET_MS ? "L" : "M"
      return `${command}${x(point.t).toFixed(2)},${y(point.v).toFixed(2)}`
    })
    .join(" ")
  const selected =
    scrubRatio == null
      ? null
      : nearestSeriesPoint(points, ratioToTime(start, end, plotRatioFromView(scrubRatio, LEFT, RIGHT, WIDTH)))
  const currentZone = selected && zones.length ? cardioSessionZoneForBpm(selected.v, zones) : null
  const zoneColor = (bpm: number) => (zones.length ? cardioSessionZoneForBpm(bpm, zones).color : colors.foreground)
  const visibleCutoffs = zones.filter((zone) => zone.minBpm > min && zone.minBpm <= max)
  // Hard colour steps where the trace crosses from one zone into the next.
  const gradientStops =
    points.length && zones.length
      ? [
          { y: y(max), color: zoneColor(max) },
          ...[...visibleCutoffs].reverse().flatMap((zone) => [
            { y: y(zone.minBpm), color: zone.color },
            { y: y(zone.minBpm), color: zones[zones.indexOf(zone) - 1]?.color ?? zone.color },
          ]),
          { y: y(min), color: zoneColor(min) },
        ]
      : []

  const scrub = (event: GestureResponderEvent) => {
    if (width <= 0) return
    const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / width))
    setScrubRatio(ratio)
  }

  return (
    <View style={styles.section} accessibilityLabel="Session heart rate">
      <View style={styles.head}>
        <View>
          <T v="xs" w="medium" c={colors.mutedForeground}>
            Average heart rate
          </T>
          <T size={rem(3)} w="semibold" tabular style={styles.average}>
            {averageBpm}
            <T v="sm" w="medium" c={colors.mutedForeground} style={{ letterSpacing: 0 }}>
              {"  "}bpm
            </T>
          </T>
        </View>
        {selected && currentZone ? (
          <View style={styles.reading} accessibilityLiveRegion="polite">
            <T v="xs" w="semibold" c={currentZone.color} tabular style={styles.right}>
              {selected.v} bpm · {currentZone.label}
            </T>
            <T v="xs" c={colors.mutedForeground} tabular style={styles.right}>
              {formatAmount((selected.t - start) / 60_000)} min into workout
            </T>
          </View>
        ) : null}
      </View>

      {points.length > 0 ? (
        <>
          <View>
            <View
              style={styles.plot}
              onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Heart rate over elapsed workout time, colored by zone: from ${Math.min(...values)} to ${Math.max(...values)} beats per minute, averaging ${averageBpm}`}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(event) => {
                haptic("select")
                scrub(event)
              }}
              onResponderMove={scrub}
              onResponderRelease={() => setScrubRatio(null)}
              onResponderTerminate={() => setScrubRatio(null)}
            >
              {width > 0 && (
                <>
                  <Svg width={width} height={PLOT_HEIGHT} pointerEvents="none" style={styles.chart}>
                    <Defs>
                      <LinearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y(max)} y2={y(min)}>
                        {gradientStops.map((stop, index) => (
                          <Stop key={index} offset={(stop.y - y(max)) / (y(min) - y(max))} stopColor={stop.color} />
                        ))}
                      </LinearGradient>
                    </Defs>
                    {[max, (max + min) / 2, min].map((tick) => (
                      <Line key={tick} x1={LEFT * sx} x2={RIGHT * sx} y1={y(tick)} y2={y(tick)} stroke={white(0.1)} strokeWidth={1} />
                    ))}
                    <Path
                      d={line}
                      stroke={gradientStops.length ? `url(#${gradientId})` : colors.foreground}
                      strokeWidth={2.5}
                      fill="none"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {points.map((point, index) => {
                      const before = points[index - 1]
                      const after = points[index + 1]
                      // Only a sample with no neighbour to join needs a dot of its own.
                      if (
                        (before && point.t - before.t <= CARDIO_HR_BUCKET_MS) ||
                        (after && after.t - point.t <= CARDIO_HR_BUCKET_MS)
                      )
                        return null
                      return (
                        <Circle
                          key={point.t}
                          cx={x(point.t)}
                          cy={y(point.v)}
                          r={2.5}
                          fill={zoneColor(point.v)}
                        />
                      )
                    })}
                    {selected && currentZone ? (
                      <>
                        <Line x1={x(selected.t)} x2={x(selected.t)} y1={y(max)} y2={y(min)} stroke={white(0.4)} strokeWidth={1} />
                        <Circle cx={x(selected.t)} cy={y(selected.v)} r={4} fill={currentZone.color} />
                      </>
                    ) : null}
                  </Svg>
                  <View style={styles.ticks} pointerEvents="none">
                    {[max, (max + min) / 2, min].map((tick) => (
                      <T
                        key={tick}
                        size={px(10)}
                        c={colors.mutedForeground}
                        tabular
                        style={[styles.tick, { top: y(tick) - px(7), width: (LEFT - 5) * sx }]}
                      >
                        {tick}
                      </T>
                    ))}
                  </View>
                </>
              )}
            </View>
            <View style={styles.axis}>
              <T size={px(11)} c={colors.mutedForeground} tabular>
                0 min
              </T>
              <T size={px(11)} c={colors.mutedForeground} tabular>
                {formatAmount(elapsed / 2)} min
              </T>
              <T size={px(11)} c={colors.mutedForeground} tabular>
                {formatAmount(elapsed)} min
              </T>
            </View>
          </View>

          <View>
            <T v="sm" w="semibold" accessibilityRole="header">
              Time in each zone
            </T>
            <T v="xs" c={colors.mutedForeground} style={styles.zoneNote}>
              Estimated from 5-minute HR averages · {formatAmount(measuredMinutes)} min covered
            </T>
            <View style={styles.zones}>
              {zones.map((zone, index) => {
                const next = zones[index + 1]
                const range = next
                  ? index === 0
                    ? `<${next.minBpm}`
                    : `${zone.minBpm}–${next.minBpm - 1}`
                  : `${zone.minBpm}+`
                return (
                  <View
                    key={zone.key}
                    style={styles.zone}
                    accessible
                    accessibilityLabel={`${zone.label}, ${range} bpm: ${formatAmount(zone.minutes)} minutes, ${formatAmount(zone.percent)} percent`}
                  >
                    <View style={styles.zoneLine}>
                      <T v="xs" w="medium">
                        {zone.label}
                      </T>
                      <T v="xs" c={colors.mutedForeground} tabular style={styles.zoneRange}>
                        {range} bpm
                      </T>
                      <T v="xs" tabular>
                        {formatAmount(zone.minutes)} min
                      </T>
                      <T v="xs" c={colors.mutedForeground} tabular style={styles.zonePercent}>
                        {formatAmount(zone.percent)}%
                      </T>
                    </View>
                    <View style={styles.zoneTrack}>
                      <View style={[styles.zoneFill, { width: `${Math.min(100, Math.max(0, zone.percent))}%`, backgroundColor: zone.color }]} />
                    </View>
                  </View>
                )
              })}
            </View>
          </View>
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: sp(4) },
  head: { minHeight: sp(16), flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(3) },
  average: { marginTop: sp(1), lineHeight: rem(3), letterSpacing: rem(3) * -0.025 },
  reading: { flexShrink: 1 },
  right: { textAlign: "right" },
  plot: { height: PLOT_HEIGHT },
  chart: { position: "absolute", left: 0, top: 0 },
  ticks: { ...absoluteFill },
  tick: { position: "absolute", left: 0, textAlign: "right" },
  axis: { flexDirection: "row", justifyContent: "space-between", marginLeft: "7.5%", marginRight: "1.5%", marginTop: sp(1) },
  zoneNote: { marginTop: sp(0.5) },
  zones: { marginTop: sp(3), gap: sp(3) },
  zone: { gap: sp(1.5) },
  zoneLine: { flexDirection: "row", alignItems: "baseline", gap: sp(2) },
  zoneRange: { flex: 1 },
  zonePercent: { minWidth: rem(3.4), textAlign: "right" },
  zoneTrack: { height: sp(1.5), borderRadius: 9999, backgroundColor: white(0.1), overflow: "hidden" },
  zoneFill: { height: "100%", borderRadius: 9999 },
})
