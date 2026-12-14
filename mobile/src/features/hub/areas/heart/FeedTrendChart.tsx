/**
 * The full-size version of a mini trend graph, grown in place under the tile
 * that was tapped. Everything is labelled: what it is and over how long, a
 * value scale, every day along the bottom, the person's usual, and the day
 * under the finger. Port of src/components/hub/FeedTrendChart.tsx.
 *
 * Drag across the plot (or rest a finger on it, then drag) and the marker
 * follows the finger while the heading reads the day under it, with a tick at
 * each new day; a tap picks a day too. The last day read stays picked. A drag
 * that starts up or down is left to the feed (useChartScrub).
 */
import { X } from "lucide-react-native"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Path } from "react-native-svg"

import { parseDayKey } from "~/state/ActiveDate"
import { colors, mutedFg, px, rem, sp, wash, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

import { accentHairline, CornerWash, DashedLine, lh } from "./parts"
import { useChartScrub } from "./useChartScrub"

export type TrendPoint = {
  /** yyyy-MM-dd */
  date: string
  value: number | null
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const PLOT_HEIGHT = sp(40)
const TICK_LINE = lh(px(9))
/** Room around the line so its round caps are not cut at the plot's edges. */
const LINE_PAD = 3
/** The web's `transition-[left] duration-200` on the day marker; the picked bar and dot ease with it. */
const PICK = { duration: 200, easing: Easing.bezier(0.4, 0, 0.2, 1) }

function dayName(ymd: string): string {
  const day = parseDayKey(ymd)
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

/** 0 → 1 as a day becomes the picked one, eased with the marker; lands at once when motion is reduced. */
function usePicked(on: boolean) {
  const reduced = useMotionReduced()
  const lit = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    lit.value = reduced ? (on ? 1 : 0) : withTiming(on ? 1 : 0, PICK)
  }, [on, reduced, lit])
  return lit
}

/**
 * A bar that grows up from the baseline when the chart opens, one after
 * another. The picked day's bar brightens to full colour and glows.
 */
function TrendBar({ index, height, color, on }: { index: number; height: number; color: string; on: boolean }) {
  const reduced = useMotionReduced()
  const grown = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    grown.value = withDelay(
      index * 24 + 140,
      withTiming(1, { duration: 560, easing: Easing.bezier(0.22, 1, 0.36, 1) }),
    )
  }, [grown, index])
  const lit = usePicked(on)
  const dim = wash(color, 38)
  const animated = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lit.value, [0, 1], [dim, color]),
    transform: [{ scaleY: Math.max(0.001, grown.value) }],
  }))
  const halo = useAnimatedStyle(() => ({ opacity: lit.value }))
  return (
    <Animated.View style={[styles.bar, { height }, animated]}>
      <Animated.View pointerEvents="none" style={[styles.barGlow, { boxShadow: `0 0 10px ${wash(color, 55)}` }, halo]} />
    </Animated.View>
  )
}

/** A reading on the line: the picked one grows from 6 to 10 points and fills in. */
function TrendDot({ left, top, color, on }: { left: number; top: number; color: string; on: boolean }) {
  const lit = usePicked(on)
  const background = colors.background
  const animated = useAnimatedStyle(() => {
    const size = 6 + 4 * lit.value
    return {
      width: size,
      height: size,
      marginLeft: -size / 2,
      marginTop: -size / 2,
      backgroundColor: interpolateColor(lit.value, [0, 1], [background, color]),
    }
  })
  const halo = useAnimatedStyle(() => ({ opacity: lit.value }))
  return (
    <Animated.View pointerEvents="none" style={[styles.dot, { left, top, borderColor: color }, animated]}>
      <Animated.View style={[styles.dotGlow, { boxShadow: `0 0 10px ${color}` }, halo]} />
    </Animated.View>
  )
}

/** Draws its children in from the left when the chart opens. */
function OpeningWipe({ width, children }: { width: number; children: ReactNode }) {
  const reduced = useMotionReduced()
  const shown = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    shown.value = withDelay(140, withTiming(1, { duration: 760, easing: Easing.bezier(0.33, 1, 0.68, 1) }))
  }, [shown])
  const clip = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - shown.value) * (width + LINE_PAD * 2) }] }))
  const hold = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - shown.value) * (width + LINE_PAD * 2) }] }))
  return (
    <Animated.View style={[styles.wipe, clip]} pointerEvents="none">
      <Animated.View style={[absoluteFill, hold]}>{children}</Animated.View>
    </Animated.View>
  )
}

export function FeedTrendChart({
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
  const [width, setWidth] = useState(0)
  const readings = points.flatMap((point, index) =>
    point.value != null && point.value > 0 ? [{ index, value: point.value }] : [],
  )
  const lastIndex = readings.length ? readings[readings.length - 1].index : points.length - 1
  const [picked, setPicked] = useState<number | null>(null)
  const selected = picked ?? lastIndex
  const selectedValue = points[selected]?.value ?? null
  /** Centre of a day's column as a share of the plot's width, 0–1. */
  const x = (index: number) => (index + 0.5) / Math.max(points.length, 1)

  // A finger on the plot reads the day under it; the last one read stays picked.
  const columns = Math.max(points.length, 1)
  const dayXs = useMemo(
    () => points.map((_, index) => ((index + 0.5) / columns) * width),
    [points, columns, width],
  )
  const scrub = useChartScrub(dayXs, 0, width, { onPick: setPicked, onTap: setPicked })
  const { x: fingerX, shown: fingerShown } = scrub

  // The marker glides to the picked day (and is simply placed the first time);
  // while a finger scrubs it rides under the finger instead.
  const markerTarget = x(selected) * width
  const reduced = useMotionReduced()
  const markerAt = useSharedValue(0)
  const markerPlaced = useRef(false)
  useEffect(() => {
    if (width <= 0) return
    markerAt.value = markerPlaced.current && !reduced ? withTiming(markerTarget, PICK) : markerTarget
    markerPlaced.current = true
  }, [markerAt, markerTarget, width, reduced])
  const marker = useAnimatedStyle(() => ({
    transform: [{ translateX: markerAt.value + (fingerX.value - markerAt.value) * fingerShown.value }],
  }))

  if (readings.length === 0) {
    return (
      <View style={styles.empty} accessibilityLabel={`${title}, ${span}`}>
        <T v="sm" w="semibold">
          {title}
        </T>
        <T size={px(12)} c={colors.mutedForeground} style={styles.emptyText}>
          No readings in this stretch yet.
        </T>
      </View>
    )
  }

  const values = readings.map((reading) => reading.value)
  const low = Math.min(...values, usual?.low ?? Infinity)
  const high = Math.max(...values, usual?.high ?? -Infinity)
  const ticks = trendTicks(low, high)
  const floor = ticks[0]
  const ceiling = ticks[ticks.length - 1]
  /** Distance from the top of the plot, in points. */
  const y = (value: number) => (1 - (value - floor) / Math.max(ceiling - floor, 1)) * PLOT_HEIGHT
  const best = readings.reduce((a, b) => (b.value > a.value ? b : a))
  const worst = readings.reduce((a, b) => (b.value < a.value ? b : a))

  // The line breaks over a missing night instead of bridging it.
  let path = ""
  readings.forEach((reading, at) => {
    const joined = at > 0 && readings[at - 1].index === reading.index - 1
    path += `${joined ? " L" : " M"}${(LINE_PAD + x(reading.index) * width).toFixed(2)},${(LINE_PAD + y(reading.value)).toFixed(2)}`
  })

  const selectedPoint = points[selected]
  const dayLabel = (point: TrendPoint) => (point.date === todayDate ? "Today" : dayName(point.date))
  const readingText = (point: TrendPoint) =>
    point.value != null && point.value > 0 ? `${Math.round(point.value)} ${unit}` : "no reading"

  return (
    <View style={[styles.card, { borderColor: accentHairline(color, 24) }]} accessibilityLabel={`${title}, ${span}`}>
      <CornerWash color={color} opacity={0.12} rx={1.2} ry={0.9} fade={0.7} />

      <View style={styles.header}>
        <View style={styles.titles}>
          <T v="sm" w="semibold" numberOfLines={1} accessibilityRole="header">
            {title}
          </T>
          <T size={px(11)} c={colors.mutedForeground} style={styles.span}>
            {span}
          </T>
        </View>
        <View style={styles.headerEnd}>
          <View style={styles.reading} accessibilityLiveRegion="polite">
            <View style={styles.readingValue}>
              <T v="xl" w="semibold" c={color} tabular style={styles.readingNumber}>
                {selectedValue != null && selectedValue > 0 ? Math.round(selectedValue) : "—"}
              </T>
              <T size={px(11)} c={colors.mutedForeground}>
                {unit}
              </T>
            </View>
            <T size={px(10)} c={colors.mutedForeground} style={styles.readingDay}>
              {selectedPoint ? dayLabel(selectedPoint) : ""}
            </T>
          </View>
          {onClose && (
            <Press
              onPress={onClose}
              accessibilityLabel={`Close the ${title.toLowerCase()} chart`}
              hitSlop={8}
              style={styles.close}
            >
              <X size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
            </Press>
          )}
        </View>
      </View>

      <View style={styles.chart}>
        {/* The value scale. */}
        <View style={styles.scale} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {ticks.map((tick) => (
            <T key={tick} size={px(9)} c={mutedFg(0.7)} tabular style={[styles.tick, { top: y(tick) - TICK_LINE / 2 }]}>
              {tick}
            </T>
          ))}
        </View>

        <View style={styles.plotColumn}>
          <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
            <View
              style={styles.plot}
              onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
              // The chart's taps pick days: a card around it that opens on a tap must not hear them too.
              onStartShouldSetResponder={() => true}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`${title}, one reading per night. Drag across to read a day.`}
              accessibilityValue={{ text: selectedPoint ? `${dayLabel(selectedPoint)}: ${readingText(selectedPoint)}` : "" }}
              accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
              onAccessibilityAction={(event) => {
                const step = event.nativeEvent.actionName === "increment" ? 1 : event.nativeEvent.actionName === "decrement" ? -1 : 0
                if (step) setPicked(Math.max(0, Math.min(points.length - 1, selected + step)))
              }}
            >
              {ticks.map((tick) => (
                <View key={tick} style={[styles.gridLine, { top: y(tick) }]} />
              ))}

              {/* Usual: a band behind the line, a dashed level across the bars. */}
              {usual && kind === "line" && (
                <View
                  style={[
                    styles.usualBand,
                    {
                      top: y(usual.high),
                      height: Math.max(y(usual.low) - y(usual.high), PLOT_HEIGHT * 0.015),
                      backgroundColor: wash(color, 16),
                    },
                  ]}
                />
              )}

              {/* The day under the finger. */}
              {width > 0 && <Animated.View style={[styles.marker, { backgroundColor: wash(color, 45) }, marker]} />}

              {kind === "bars" ? (
                <View style={styles.bars}>
                  {points.map((point, index) => (
                    <TrendBar
                      key={point.date}
                      index={index}
                      height={point.value != null && point.value > 0 ? Math.max(PLOT_HEIGHT - y(point.value), PLOT_HEIGHT * 0.02) : 0}
                      color={color}
                      on={index === selected}
                    />
                  ))}
                </View>
              ) : (
                width > 0 && (
                  <>
                    <OpeningWipe width={width}>
                      <Svg width={width + LINE_PAD * 2} height={PLOT_HEIGHT + LINE_PAD * 2}>
                        <Path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                      </Svg>
                    </OpeningWipe>
                    {readings.map((reading) => (
                      <TrendDot
                        key={reading.index}
                        left={x(reading.index) * width}
                        top={y(reading.value)}
                        color={color}
                        on={reading.index === selected}
                      />
                    ))}
                  </>
                )
              )}

              {usual && kind === "bars" && (
                <DashedLine color={white(0.55)} style={[styles.usualLine, { top: y(usual.usual) }]} />
              )}
            </View>
          </GestureDetector>

          {/* Every day along the bottom; the month where it starts or changes. */}
          <View style={styles.days} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {points.map((point, index) => {
              const day = parseDayKey(point.date)
              const month = index === 0 || parseDayKey(points[index - 1].date).getMonth() !== day.getMonth()
              const on = index === selected
              return (
                <View key={point.date} style={styles.day}>
                  <T
                    size={px(9)}
                    w={on ? "semibold" : "regular"}
                    c={on ? colors.foreground : mutedFg(0.65)}
                    tabular
                    style={styles.dayNumber}
                  >
                    {day.getDate()}
                  </T>
                  <View style={styles.month}>
                    {month && (
                      <T size={px(8)} c={mutedFg(0.5)} style={styles.monthText}>
                        {MONTHS[day.getMonth()].toUpperCase()}
                      </T>
                    )}
                  </View>
                </View>
              )
            })}
          </View>
        </View>
      </View>

      <View style={styles.legend}>
        {usual && (
          <View style={styles.legendItem}>
            {kind === "line" ? (
              <View style={[styles.legendBand, { backgroundColor: wash(color, 30) }]} />
            ) : (
              <DashedLine color={white(0.6)} style={styles.legendDash} />
            )}
            <T size={px(11)} c={colors.mutedForeground} tabular style={styles.legendText}>
              usual {kind === "line" ? `${usual.low}–${usual.high}` : usual.usual} {unit}
            </T>
          </View>
        )}
        <T size={px(11)} c={colors.mutedForeground} tabular style={styles.legendText}>
          high{" "}
          <T size={px(11)} w="semibold" tabular>
            {Math.round(best.value)}
          </T>{" "}
          <T size={px(11)} c={mutedFg(0.7)} tabular>
            {dayName(points[best.index].date).slice(5)}
          </T>
        </T>
        <T size={px(11)} c={colors.mutedForeground} tabular style={styles.legendText}>
          low{" "}
          <T size={px(11)} w="semibold" tabular>
            {Math.round(worst.value)}
          </T>{" "}
          <T size={px(11)} c={mutedFg(0.7)} tabular>
            {dayName(points[worst.index].date).slice(5)}
          </T>
        </T>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    borderRadius: rem(1),
    borderWidth: 1,
    backgroundColor: "rgba(0, 0, 0, 0.22)",
    padding: sp(3.5),
  },
  empty: {
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    padding: sp(3.5),
  },
  emptyText: { marginTop: sp(2), lineHeight: lh(px(12)) },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3) },
  titles: { flex: 1, minWidth: 0 },
  span: { marginTop: sp(0.5), lineHeight: lh(px(11)) },
  headerEnd: { flexDirection: "row", alignItems: "flex-start", gap: sp(2) },
  reading: { alignItems: "flex-end" },
  readingValue: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  readingNumber: { lineHeight: rem(1.25) },
  readingDay: { marginTop: sp(1), lineHeight: lh(px(10)) },
  close: {
    width: sp(7),
    height: sp(7),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
    alignItems: "center",
    justifyContent: "center",
  },
  chart: { flexDirection: "row", gap: sp(2), marginTop: sp(4) },
  scale: { width: sp(7), height: PLOT_HEIGHT },
  tick: { position: "absolute", right: 0, lineHeight: TICK_LINE },
  plotColumn: { flex: 1, minWidth: 0 },
  plot: { height: PLOT_HEIGHT },
  gridLine: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: white(0.06) },
  usualBand: { position: "absolute", left: 0, right: 0 },
  usualLine: { position: "absolute", left: 0, right: 0, zIndex: 10 },
  marker: { position: "absolute", left: 0, top: 0, bottom: 0, width: 1 },
  bars: { ...absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: 3 },
  bar: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3, transformOrigin: "bottom" },
  wipe: {
    position: "absolute",
    left: -LINE_PAD,
    right: -LINE_PAD,
    top: -LINE_PAD,
    bottom: -LINE_PAD,
    overflow: "hidden",
  },
  barGlow: { ...absoluteFill, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  dot: { position: "absolute", borderRadius: 9999, borderWidth: 2 },
  // Over the dot's border too, so the glow spreads from its full size.
  dotGlow: { position: "absolute", left: -2, right: -2, top: -2, bottom: -2, borderRadius: 9999 },
  days: { flexDirection: "row", marginTop: sp(1.5) },
  day: { flex: 1, minWidth: 0, alignItems: "center" },
  dayNumber: { lineHeight: px(9) * 1.25, textAlign: "center" },
  month: { height: sp(3), alignSelf: "stretch" },
  // Wider than its day, so a month name is never cut or wrapped.
  monthText: {
    position: "absolute",
    left: "50%",
    width: sp(12),
    marginLeft: -sp(6),
    textAlign: "center",
    lineHeight: px(8) * 1.25,
    letterSpacing: px(8) * 0.025,
  },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(4), rowGap: sp(1.5), marginTop: sp(3) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  legendBand: { width: sp(3.5), height: sp(2.5), borderRadius: rem(0.125) },
  legendDash: { width: sp(3.5) },
  legendText: { lineHeight: lh(px(11)) },
})
