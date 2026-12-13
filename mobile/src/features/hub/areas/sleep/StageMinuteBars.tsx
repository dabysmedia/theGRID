/**
 * One card per sleep stage: its share of the night, its minutes, and a dashed
 * band for the reader's own middle 50%. Port of `StageMinuteBars` in the web
 * app's SleepStageViews.tsx.
 */
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"

import { Reveal, useEntry } from "~/features/hub/areas/sleep/motion"
import {
  STAGE_STYLE,
  formatSleepMinutes,
  type SleepStageKey,
  type SleepStageMinutes,
  type SleepTypicalRanges,
} from "~/features/hub/areas/sleep/stages"
import { fg, mutedFg, px, radius, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

export function StageMinuteBars({
  entry,
  typicalRanges,
}: {
  entry: SleepStageMinutes
  typicalRanges?: SleepTypicalRanges
}) {
  const rows: Array<{ key: SleepStageKey; minutes: number }> = [
    { key: "AWAKE", minutes: entry.awakeMinutes ?? 0 },
    { key: "LIGHT", minutes: entry.lightMinutes ?? 0 },
    { key: "DEEP", minutes: entry.deepMinutes ?? 0 },
    { key: "REM", minutes: entry.remMinutes ?? 0 },
  ]
  const total = rows.reduce((sum, row) => sum + row.minutes, 0)
  if (total <= 0) return null

  return (
    <View style={styles.list}>
      {rows.map((row, index) => (
        <StageCard
          key={row.key}
          stage={row.key}
          minutes={row.minutes}
          pct={(row.minutes / total) * 100}
          typical={typicalRanges?.[row.key]}
          index={index}
        />
      ))}
    </View>
  )
}

function StageCard({
  stage,
  minutes,
  pct,
  typical,
  index,
}: {
  stage: SleepStageKey
  minutes: number
  pct: number
  typical?: [number, number]
  index: number
}) {
  const { label, color } = STAGE_STYLE[stage]
  const fill = useEntry({ delay: 380 + index * 90, duration: 1150 })
  const fillStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + fill.value * 0.45,
    transform: [{ scaleX: Math.max(0.001, fill.value) }],
  }))
  const typicalText = typical ? `${Math.round(typical[0])}–${Math.round(typical[1])}%` : null

  return (
    <Reveal delay={260 + index * 90} style={styles.card}>
      <View
        accessible
        accessibilityLabel={`${label}: ${Math.round(pct)} percent of the night, ${formatSleepMinutes(minutes)}. ${
          typicalText ? `Your typical range ${typicalText}` : "Building your personal range"
        }`}
      >
        <View style={styles.head}>
          <View style={styles.name}>
            <T size={px(12)} w="semibold" c={fg(0.85)} style={styles.label}>
              {label}
            </T>
            <T v="sm" w="semibold" c={color} tabular>
              {Math.round(pct)}%
            </T>
          </View>
          <T v="lg" w="semibold" c={fg(0.9)} tabular>
            {formatSleepMinutes(minutes)}
          </T>
        </View>

        <View style={styles.track}>
          <View style={[styles.fillBox, { width: `${Math.max(2, pct)}%` }]}>
            <Animated.View style={[styles.fill, { backgroundColor: color }, fillStyle]} />
          </View>
          {typical ? (
            <View
              style={[styles.typical, { left: `${typical[0]}%`, width: `${Math.max(2, typical[1] - typical[0])}%` }]}
            >
              <DashedEdge />
              <DashedEdge />
            </View>
          ) : null}
        </View>

        <T size={px(10)} w="medium" c={mutedFg(0.55)} style={styles.note}>
          {typicalText ? `Your typical range ${typicalText}` : "Building your personal range"}
        </T>
      </View>
    </Reveal>
  )
}

/** One dashed side of the typical band (a one-sided dashed border does not draw on iOS). */
function DashedEdge() {
  return (
    <View style={styles.edge}>
      <View style={styles.dash} />
      <View style={styles.dash} />
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: sp(3) },
  card: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.075),
    backgroundColor: white(0.03),
    padding: sp(4),
  },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  name: { flexDirection: "row", alignItems: "baseline", gap: sp(2), flexShrink: 1, minWidth: 0 },
  label: { textTransform: "uppercase", letterSpacing: px(12) * 0.12 },
  track: {
    height: sp(3),
    marginTop: sp(3),
    overflow: "hidden",
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.035),
    backgroundColor: white(0.065),
  },
  fillBox: { position: "absolute", left: 0, top: 0, bottom: 0 },
  fill: { ...absoluteFill, borderRadius: 9999, transformOrigin: "left" },
  typical: {
    position: "absolute",
    top: 0,
    bottom: 0,
    zIndex: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: white(0.13),
  },
  edge: { width: 2, justifyContent: "space-evenly" },
  dash: { height: 4, backgroundColor: white(0.7) },
  note: { marginTop: sp(2), textTransform: "uppercase", letterSpacing: px(10) * 0.12 },
})
