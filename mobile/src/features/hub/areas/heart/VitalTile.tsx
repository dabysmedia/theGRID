/**
 * A recovery signal as its own tile: the value, how far it sits from the
 * person's usual, and the last two weeks drawn so that usual is visible.
 * `line` runs through the shaded usual band, `bars` stand against the dashed
 * usual line. With `zoom` the tile is a button that grows the full-size chart
 * in place. Port of `VitalTile` and `UsualDelta` in HubFeedDetails.tsx.
 */
import type { LucideIcon } from "lucide-react-native"
import { ArrowDown, ArrowUp, Maximize2, Minimize2, Minus } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated"
import Svg, { Path } from "react-native-svg"

import type { UsualComparison, UsualVerdict } from "@/lib/hub-body-feed"

import { barSheen, inset } from "~/features/hub/glass"
import { Fade, GrowY, Rise } from "~/features/hub/feed/marks"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, rem, sp, wash, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

import { accentHairline, CornerWash, DashedLine, lh, WipeX } from "./parts"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const PLOT_HEIGHT = sp(9)
/** Room around the line so its round caps are not cut at the plot's edges. */
const LINE_PAD = 3
const END_DOT = sp(2.5)
/** The pair of tiles arrives one after the other. */
const TILE_STAGGER = { step: 0.12, span: 0.12 }
const BAR_STAGGER = { step: 0.03, span: 0.4 }

/** The web's `transition-[border-color,box-shadow] duration-200` on an opened tile. */
const OPEN_FADE = { duration: 200, easing: Easing.bezier(0.4, 0, 0.2, 1) }
/** The corner wash's strength shut and open. */
const WASH_SHUT = 0.16
const WASH_OPEN = 0.24

const EMERALD_200 = "#a7f3d0"
const EMERALD_300 = "#6ee7b7"
const AMBER_200 = "#fde68a"
const AMBER_300 = "#fcd34d"

const VERDICT_TONE: Record<UsualVerdict, { border: string; fill: string; text: string }> = {
  better: { border: alpha(EMERALD_300, 0.25), fill: alpha(EMERALD_300, 0.1), text: EMERALD_200 },
  usual: { border: white(0.1), fill: white(0.04), text: colors.mutedForeground },
  worse: { border: alpha(AMBER_300, 0.25), fill: alpha(AMBER_300, 0.1), text: AMBER_200 },
}

/** The gap to the person's usual: an arrow for the direction, coloured by whether that is good. */
export function UsualDelta({ comparison }: { comparison: UsualComparison }) {
  const Arrow = comparison.delta > 0 ? ArrowUp : comparison.delta < 0 ? ArrowDown : Minus
  const tone = VERDICT_TONE[comparison.verdict]
  return (
    <View style={[styles.delta, { borderColor: tone.border, backgroundColor: tone.fill }]}>
      <Arrow size={sp(2.5)} color={tone.text} strokeWidth={2.4} />
      <T size={px(10)} w="semibold" c={tone.text} tabular style={styles.deltaText}>
        {comparison.delta === 0 ? "usual" : Math.abs(comparison.delta)}
      </T>
    </View>
  )
}

/** "Nov 27" from yyyy-MM-dd. */
function shortDay(ymd: string): string {
  const day = parseDayKey(ymd)
  return `${MONTHS[day.getMonth()]} ${day.getDate()}`
}

export function VitalTile({
  label,
  icon: Icon,
  color,
  value,
  unit,
  comparison,
  series,
  dates,
  chart,
  index,
  zoom,
}: {
  label: string
  icon: LucideIcon
  color: string
  value: number | null
  unit: string
  comparison: UsualComparison | null
  /** Oldest first, ending on the viewed day; null where there was no reading. */
  series: Array<number | null>
  /** yyyy-MM-dd for each point of `series`, to label the graph's span. */
  dates?: string[]
  chart: "line" | "bars"
  index: number
  /** Tapping the tile opens its full-size chart. */
  zoom?: { open: boolean; onToggle: () => void }
}) {
  const [width, setWidth] = useState(0)
  const points = series
    .map((reading, position) => ({ position, reading }))
    .filter((point): point is { position: number; reading: number } => point.reading != null && point.reading > 0)
  const readings = points.map((point) => point.reading)
  const low = Math.min(...readings, comparison?.low ?? Infinity)
  const high = Math.max(...readings, comparison?.high ?? -Infinity)
  const spread = Math.max(high - low, 1)
  // Bars need a floor well under the lowest reading, or the lowest night would have no height.
  const floor = low - spread * (chart === "bars" ? 0.6 : 0.2)
  const ceiling = high + spread * 0.2
  /** Share of the plot's height from its top, 0–1. */
  const y = (reading: number) => 1 - (reading - floor) / (ceiling - floor)
  /** Share of the plot's width from its left, 0–1. */
  const x = (position: number) => (series.length > 1 ? position / (series.length - 1) : 0.5)
  const end = points[points.length - 1]
  const hasGraph = points.length >= 3
  const stagger = { index, ...TILE_STAGGER }

  let plot: ReactNode = null
  let legend: ReactNode = null
  if (hasGraph && chart === "line") {
    const path = points
      .map(
        (point, at) =>
          `${at ? "L" : "M"}${(LINE_PAD + x(point.position) * width).toFixed(2)},${(LINE_PAD + y(point.reading) * PLOT_HEIGHT).toFixed(2)}`,
      )
      .join(" ")
    plot = (
      <View style={styles.plot} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {comparison && (
          <Fade
            {...stagger}
            style={[
              styles.usualBand,
              {
                top: y(comparison.high) * PLOT_HEIGHT,
                height: Math.max(y(comparison.low) - y(comparison.high), 0.08) * PLOT_HEIGHT,
                backgroundColor: wash(color, 20),
              },
            ]}
          />
        )}
        {width > 0 && (
          <>
            <WipeX {...stagger} width={width}>
              <Svg width={width + LINE_PAD * 2} height={PLOT_HEIGHT + LINE_PAD * 2} style={styles.lineSvg}>
                <Path d={path} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </WipeX>
            <Fade
              {...stagger}
              style={[
                styles.endDot,
                {
                  left: x(end.position) * width - END_DOT / 2,
                  top: y(end.reading) * PLOT_HEIGHT - END_DOT / 2,
                  backgroundColor: color,
                  boxShadow: `0 0 8px ${color}`,
                },
              ]}
            />
          </>
        )}
      </View>
    )
    if (comparison) {
      legend = (
        <View style={styles.legend}>
          <View style={[styles.legendBand, { backgroundColor: wash(color, 34) }]} />
          <T size={px(10)} c={mutedFg(0.8)} tabular numberOfLines={1} style={styles.legendText}>
            usual {comparison.low}–{comparison.high}
          </T>
        </View>
      )
    }
  } else if (hasGraph) {
    plot = (
      <View style={styles.plot}>
        <View style={styles.bars}>
          {series.map((reading, position) => (
            <GrowY
              key={position}
              index={position}
              {...BAR_STAGGER}
              style={[
                styles.bar,
                {
                  height: reading != null && reading > 0 ? Math.max(1 - y(reading), 0.08) * PLOT_HEIGHT : 0,
                  backgroundColor: position === end.position ? color : wash(color, 34),
                },
                position === end.position && { boxShadow: `0 0 8px ${wash(color, 60)}` },
              ]}
            />
          ))}
        </View>
        {comparison && (
          <Fade {...stagger} style={[styles.usualLine, { top: y(comparison.usual) * PLOT_HEIGHT }]}>
            <DashedLine color={white(0.6)} />
          </Fade>
        )}
      </View>
    )
    if (comparison) {
      legend = (
        <View style={styles.legend}>
          <DashedLine color={white(0.6)} style={styles.legendDash} />
          <T size={px(10)} c={mutedFg(0.8)} tabular numberOfLines={1} style={styles.legendText}>
            usual {comparison.usual}
          </T>
        </View>
      )
    }
  }
  // What the graph spans, under it: its first day and its last.
  const axis =
    hasGraph && dates && dates.length === series.length ? (
      <View style={styles.axis}>
        <T size={px(9)} c={mutedFg(0.55)} tabular numberOfLines={1} style={styles.axisText}>
          {shortDay(dates[0])}
        </T>
        <T size={px(9)} c={mutedFg(0.55)} tabular numberOfLines={1} style={styles.axisText}>
          {shortDay(dates[dates.length - 1])}
        </T>
      </View>
    ) : null

  const description =
    value == null
      ? `${label}: no reading yet`
      : comparison
        ? `${label}: ${value} ${unit}, ${
            comparison.delta === 0 ? "at" : `${Math.abs(comparison.delta)} ${comparison.delta > 0 ? "above" : "below"}`
          } the usual ${comparison.usual}; usual range ${comparison.low} to ${comparison.high}`
        : `${label}: ${value} ${unit}`
  const open = zoom?.open ?? false
  const shown = useOpenFade(open)
  const ring = useAnimatedStyle(() => ({ opacity: shown.value }))
  const body = (
    <>
      <OpenWash color={color} shown={shown} />
      <View style={styles.head}>
        <View style={[styles.iconBubble, { backgroundColor: wash(color, 20) }]}>
          <Icon size={sp(3)} color={color} strokeWidth={2} />
        </View>
        <T v="hudMicro" size={9.5} c="#a0abb7" numberOfLines={1} adjustsFontSizeToFit style={styles.label}>
          {label}
        </T>
        {zoom && hasGraph && <ZoomGlyph shown={shown} />}
      </View>
      <View style={styles.valueRow}>
        <View style={styles.value}>
          <T v="2xl" w="semibold" tabular style={styles.valueText}>
            {value ?? "—"}
          </T>
          {value != null && (
            <T size={px(11)} c={colors.mutedForeground}>
              {unit}
            </T>
          )}
        </View>
        {comparison && <UsualDelta comparison={comparison} />}
      </View>
      {plot}
      {axis}
      {legend}
    </>
  )
  const frame = [styles.frame, { borderColor: accentHairline(color, 24) }]

  return (
    <Rise {...stagger} style={styles.cell}>
      {zoom && hasGraph ? (
        <Press
          onPress={zoom.onToggle}
          accessibilityLabel={`${description}. ${open ? "Hide" : "Show"} the full ${label} chart`}
          accessibilityState={{ expanded: open }}
          pressedScale={0.985}
          style={styles.zoomTile}
        >
          <View style={frame}>{body}</View>
          {/* The open tile's brighter border and glow, outside the frame's clip, easing in and out. */}
          <Animated.View
            pointerEvents="none"
            style={[styles.openRing, { borderColor: wash(color, 70), boxShadow: `0 0 14px ${wash(color, 28)}` }, ring]}
          />
        </Press>
      ) : (
        <View style={frame} accessible accessibilityRole="image" accessibilityLabel={description}>
          {body}
        </View>
      )}
    </Rise>
  )
}

/** 0 shut → 1 open, eased like the web's border and glow; lands at once when motion is reduced. */
function useOpenFade(open: boolean) {
  const reduced = useMotionReduced()
  const shown = useSharedValue(open ? 1 : 0)
  useEffect(() => {
    shown.value = reduced ? (open ? 1 : 0) : withTiming(open ? 1 : 0, OPEN_FADE)
  }, [open, reduced, shown])
  return shown
}

/** The corner wash, a touch stronger while the tile is open (16% → 24%). */
function OpenWash({ color, shown }: { color: string; shown: SharedValue<number> }) {
  // One wash at the open strength, dimmed to the shut strength as a layer, so the two meet exactly.
  const animated = useAnimatedStyle(() => ({ opacity: (WASH_SHUT + (WASH_OPEN - WASH_SHUT) * shown.value) / WASH_OPEN }))
  return (
    <Animated.View pointerEvents="none" style={[styles.wash, animated]}>
      <CornerWash color={color} opacity={WASH_OPEN} rx={1.3} ry={1} fade={0.72} />
    </Animated.View>
  )
}

/** Grow / shrink glyph: the two icons cross-fade as the tile opens and closes. */
function ZoomGlyph({ shown }: { shown: SharedValue<number> }) {
  const grow = useAnimatedStyle(() => ({ opacity: 1 - shown.value }))
  const shrink = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <View style={styles.glyph}>
      <Animated.View style={[styles.glyphIcon, grow]}>
        <Maximize2 size={sp(3.5)} color={mutedFg(0.7)} strokeWidth={2} />
      </Animated.View>
      <Animated.View style={[styles.glyphIcon, shrink]}>
        <Minimize2 size={sp(3.5)} color={mutedFg(0.7)} strokeWidth={2} />
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  cell: { flex: 1, minWidth: 0 },
  zoomTile: { flexGrow: 1 },
  openRing: { ...absoluteFill, borderRadius: rem(0.75), borderWidth: 1 },
  wash: { ...absoluteFill },
  glyph: { width: sp(3.5), height: sp(3.5) },
  glyphIcon: { ...absoluteFill },
  frame: {
    flexGrow: 1,
    overflow: "hidden",
    borderRadius: rem(0.75),
    borderWidth: 1,
    ...inset,
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  head: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  iconBubble: { width: sp(5), height: sp(5), borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  label: { flex: 1, minWidth: 0, letterSpacing: 0.7 },
  valueRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "space-between",
    columnGap: sp(1.5),
    rowGap: sp(1),
    marginTop: sp(2),
  },
  value: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  valueText: { lineHeight: rem(1.5) },
  delta: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(0.5),
    borderRadius: 9999,
    borderWidth: 1,
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
  },
  deltaText: { lineHeight: lh(px(10)) },
  plot: { height: PLOT_HEIGHT, marginTop: sp(3) },
  usualBand: { position: "absolute", left: 0, right: 0, borderRadius: rem(0.25) },
  lineSvg: { position: "absolute", left: -LINE_PAD, top: -LINE_PAD },
  endDot: {
    position: "absolute",
    width: END_DOT,
    height: END_DOT,
    borderRadius: 9999,
    borderWidth: 2,
    borderColor: colors.background,
  },
  bars: { ...absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  bar: { ...barSheen, flex: 1, borderRadius: 2 },
  usualLine: { position: "absolute", left: 0, right: 0 },
  axis: { flexDirection: "row", justifyContent: "space-between", gap: sp(1), marginTop: sp(1) },
  axisText: { lineHeight: lh(px(9)) },
  legend: { flexDirection: "row", alignItems: "center", gap: sp(1.5), marginTop: sp(1.5) },
  legendBand: { width: sp(3), height: sp(2), borderRadius: rem(0.125) },
  legendDash: { width: sp(3) },
  legendText: { lineHeight: lh(px(10)) },
})
