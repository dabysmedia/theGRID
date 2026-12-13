/**
 * The Weight area's full view, grown in place by More: the trend chart over a
 * chosen range, the trend / latest / low readouts, the projection switch and
 * goal weight, where the weight is heading, and the log button. Port of
 * `HubWeightExpand` in src/components/hub/HubExpandPanels.tsx.
 *
 * Motion: the range tabs and the projection switch fade between states
 * (`transition-colors`), the active tab's underline fading with them.
 * Phone-only, where the web swaps: loading gives way to the chart in place
 * and a readout settles in when a weigh-in changes it.
 */
import { Pencil, Plus, TrendingDown } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { interpolateColor, useAnimatedStyle } from "react-native-reanimated"

import { WEIGHT_CHART_COLOR, useWeightFeed } from "~/features/hub/areas/weight/data"
import { formatYmd } from "~/features/hub/areas/weight/format"
import { AnimatedT, colorFade, Crossfade, Settle, useToggle } from "~/features/hub/areas/water/motion"
import { GoalWeightSheet } from "~/features/hub/areas/weight/LogWeightSheet"
import { WeightTrajectory } from "~/features/hub/areas/weight/WeightTrajectory"
import { WeightTrendChart } from "~/features/hub/areas/weight/WeightTrendChart"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const TEAL_100 = "#ccfbf1"
// Off colours for the fades below, worked out here: a worklet cannot call mutedFg().
const TAB_OFF = mutedFg(0.45)
const SWITCH_OFF = mutedFg(0.55)
const TEAL_300 = "#5eead4"

const RANGE_OPTIONS: { label: string; name: string; days: number | null }[] = [
  { label: "7D", name: "7 days", days: 7 },
  { label: "30D", name: "30 days", days: 30 },
  { label: "90D", name: "90 days", days: 90 },
  { label: "6M", name: "6 months", days: 180 },
  { label: "1Y", name: "1 year", days: 365 },
  { label: "All", name: "All time", days: null },
]

function Stat({ label, value, valueColor, note, noteColor }: { label: string; value: string; valueColor: string; note: string; noteColor: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}, ${note}`}>
      <T v="hudMicro" numberOfLines={1}>
        {label}
      </T>
      <Settle value={value} rise={3}>
        <T v="2xl" c={valueColor} tabular numberOfLines={1} style={styles.statValue}>
          {value}
        </T>
      </Settle>
      <T size={px(11)} c={noteColor} tabular numberOfLines={1} style={styles.statNote}>
        {note}
      </T>
    </View>
  )
}

/** One range tab: its text and underline fade between states (`transition-colors`). */
function RangeTab({ label, name, active, onPress }: { label: string; name: string; active: boolean; onPress: () => void }) {
  const shown = useToggle(active, colorFade)
  const textColor = useAnimatedStyle(() => ({
    color: interpolateColor(shown.value, [0, 1], [TAB_OFF, colors.foreground]),
  }))
  const mark = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Press
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={name}
      accessibilityState={{ selected: active }}
      hitSlop={{ top: 12, bottom: 12, left: 2, right: 2 }}
      pressedOpacity={0.6}
      style={styles.range}
    >
      <AnimatedT size={px(10)} w="semibold" style={[styles.rangeText, textColor]}>
        {label}
      </AnimatedT>
      <Animated.View style={[styles.rangeMark, mark]} />
    </Press>
  )
}

/** The projection switch: its icon and label fade between on and off (`transition-colors`). */
function ProjectionSwitch({ on, disabled, onPress }: { on: boolean; disabled: boolean; onPress: () => void }) {
  const shown = useToggle(on, colorFade)
  const textColor = useAnimatedStyle(() => ({
    color: interpolateColor(shown.value, [0, 1], [SWITCH_OFF, TEAL_100]),
  }))
  const onIcon = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel="Projection"
      accessibilityState={{ checked: on, disabled }}
      hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
      pressedOpacity={0.7}
      style={styles.control}
    >
      <View>
        <TrendingDown size={sp(3.5)} color={mutedFg(0.55)} strokeWidth={2} />
        <Animated.View style={[styles.iconOn, onIcon]}>
          <TrendingDown size={sp(3.5)} color={TEAL_100} strokeWidth={2} />
        </Animated.View>
      </View>
      <AnimatedT size={px(11)} w="semibold" style={[styles.projectionText, textColor]}>
        PROJECTION
      </AnimatedT>
      <T size={px(11)} w="medium" c={mutedFg(0.5)}>
        {on ? "on" : "off"}
      </T>
    </Press>
  )
}

export function WeightExpand({ onLog }: { onLog: () => void }) {
  const { activeDate } = useActiveDate()
  const { data, ready, error } = useWeightFeed()
  const [rangeDays, setRangeDays] = useState<number | null>(7)
  const [showProjection, setShowProjection] = useState(true)
  const [goalOpen, setGoalOpen] = useState(false)

  const points = data?.points ?? []
  const insight = data?.insight ?? null
  const analytics = data?.analytics ?? null
  const unit = data?.unit ?? "lbs"
  const goalId = data?.goalId ?? null

  const hasSeries = points.length > 0
  const latestRaw = [...points].reverse().find((point) => point.raw != null)

  const goalTarget = analytics?.goalTarget ?? null
  const projectionPoints = showProjection && analytics?.projection ? analytics.projection.points : null
  const primaryRate = analytics?.primaryRate ?? null
  const trendWeight = analytics?.trendWeight ?? insight?.currentAverage ?? null
  const rateColor =
    primaryRate == null || Math.abs(primaryRate.lbPerWeek) < 0.15
      ? colors.mutedForeground
      : primaryRate.lbPerWeek < 0
        ? colors.positive
        : colors.negative
  const rateLabel = primaryRate
    ? `${primaryRate.lbPerWeek > 0 ? "+" : primaryRate.lbPerWeek < 0 ? "−" : ""}${Math.abs(primaryRate.lbPerWeek)} ${unit}/week`
    : null
  const lowDateLabel = insight?.recordLowDate ? formatYmd(insight.recordLowDate, "MMM d, yyyy") : null
  const projectionOn = showProjection && analytics?.projection != null

  return (
    <View style={styles.panel}>
      <View style={styles.ranges} accessibilityRole="tablist" accessibilityLabel="Weight chart range">
        {RANGE_OPTIONS.map((option) => (
          <RangeTab
            key={option.label}
            label={option.label}
            name={option.name}
            active={option.days === rangeDays}
            onPress={() => setRangeDays(option.days)}
          />
        ))}
      </View>

      {/* Loading, a message and the chart give way to each other in place. */}
      <Crossfade swapKey={!ready ? "loading" : error ? "error" : !hasSeries || insight == null ? "empty" : "chart"}>
        {!ready ? (
          <T v="hudCaption">Loading trend…</T>
        ) : error ? (
          <T v="hudCaption">Couldn’t load the weight trend. Log a weigh-in, then reopen this panel.</T>
        ) : !hasSeries || insight == null ? (
          <T v="hudCaption">Log a few weigh-ins to unlock the trend, rate of change, and projection.</T>
        ) : (
          <View style={styles.panel}>
            <WeightTrendChart
              points={points}
              insight={insight}
              unit={unit}
              rangeDays={rangeDays}
              endDate={activeDate}
              projection={projectionPoints}
              goalTarget={goalTarget}
            />

            <View style={styles.stats}>
              <Stat
                label="Trend"
                value={trendWeight != null ? String(trendWeight) : "—"}
                valueColor={WEIGHT_CHART_COLOR}
                note={rateLabel ?? "No rate yet"}
                noteColor={rateColor}
              />
              <Stat
                label="Latest"
                value={latestRaw?.raw != null ? String(latestRaw.raw) : "—"}
                valueColor={colors.foreground}
                note={latestRaw ? formatYmd(latestRaw.date, "MMM d") : "No weigh-in"}
                noteColor={mutedFg(0.6)}
              />
              <Stat
                label={insight.recordLowIsLatest ? "New low" : "Low"}
                value={insight.recordLow != null ? String(insight.recordLow) : "—"}
                valueColor={WEIGHT_CHART_COLOR}
                note={lowDateLabel ?? "All-time"}
                noteColor={mutedFg(0.6)}
              />
            </View>

            <View style={styles.controls}>
              <ProjectionSwitch
                on={projectionOn}
                disabled={analytics?.projection == null}
                onPress={() => setShowProjection((on) => !on)}
              />

              <Press
                onPress={() => setGoalOpen(true)}
                disabled={goalId == null}
                accessibilityLabel={goalTarget != null ? `Goal ${goalTarget} ${unit}. Change goal weight` : "Set goal weight"}
                hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
                pressedOpacity={0.7}
                style={styles.control}
              >
                <Pencil size={sp(3)} color={mutedFg(0.55)} strokeWidth={2} />
                <T size={px(12)} c={fg(0.8)} tabular>
                  {goalTarget != null ? `Goal ${goalTarget} ${unit}` : "Set goal weight"}
                </T>
              </Press>
            </View>

            {analytics && <WeightTrajectory analytics={analytics} unit={unit} startValue={data?.startValue ?? null} />}
          </View>
        )}
      </Crossfade>

      <Press onPress={onLog} feedback="light" style={styles.logButton}>
        <Plus size={sp(3.5)} color={mutedFg(0.65)} strokeWidth={2} />
        <T v="hudMicro">Log weight</T>
      </Press>

      <GoalWeightSheet open={goalOpen} onClose={() => setGoalOpen(false)} goalId={goalId} target={goalTarget} unit={unit} />
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { gap: sp(4) },
  ranges: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  range: { paddingHorizontal: sp(1.5), paddingVertical: sp(1) },
  rangeText: { textTransform: "uppercase", letterSpacing: px(10) * 0.1 },
  rangeMark: {
    position: "absolute",
    left: sp(1.5),
    right: sp(1.5),
    bottom: -sp(0.5),
    height: 1,
    backgroundColor: alpha(TEAL_300, 0.8),
  },
  stats: { flexDirection: "row", columnGap: sp(4) },
  stat: { flex: 1, minWidth: 0 },
  statValue: { marginTop: sp(1), lineHeight: rem(1.5) },
  statNote: { marginTop: sp(1.5) },
  controls: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: sp(4),
    rowGap: sp(2),
  },
  control: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  projectionText: { letterSpacing: px(11) * 0.1 },
  iconOn: { position: "absolute", left: 0, top: 0 },
  logButton: {
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
})
