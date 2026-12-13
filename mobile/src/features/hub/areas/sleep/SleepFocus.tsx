/**
 * The Sleep area's full view, grown in place by its More toggle: last night's
 * window, heart rate, the stage timeline and balance, quality and metric
 * tiles, and the week with the Log sleep action. Port of the web app's
 * src/components/sleep/HubSleepFocus.tsx.
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { Activity, Bed, Gauge, Moon, Plus, Sparkles, TimerReset } from "lucide-react-native"
import { useMemo, useState } from "react"
import { StyleSheet, View, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Line } from "react-native-svg"

import { displaySleepScore, storedSleepScore } from "@/lib/sleep-score"
import { dailySleepDurationHours } from "@/lib/sleepDuration"

import { Pulse, Reveal, useEntry } from "~/features/hub/areas/sleep/motion"
import { Caption, MetricCard, SectionHeading } from "~/features/hub/areas/sleep/parts"
import { SleepHeartRateChart } from "~/features/hub/areas/sleep/SleepHeartRateChart"
import { StageMinuteBars } from "~/features/hub/areas/sleep/StageMinuteBars"
import { StageTimeline } from "~/features/hub/areas/sleep/StageTimeline"
import {
  formatSleepMinutes,
  parseStages,
  type SleepStageKey,
  type SleepTypicalRanges,
} from "~/features/hub/areas/sleep/stages"
import { useSleepNight, type SleepEntryRow } from "~/features/hub/areas/sleep/useSleepNight"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { alpha, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { enter } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const INDIGO_100 = "#e0e7ff"
const INDIGO_200 = "#c7d2fe"
const INDIGO_300 = "#a5b4fc"
const INDIGO_400 = "#818cf8"
const CYAN_300 = "#67e8f9"
const SKY_300 = "#7dd3fc"
const MOON = "#6366f1"
const GRID_GAP = sp(3)

function percentile(values: number[], ratio: number): number | null {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const index = (sorted.length - 1) * ratio
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

/** The middle 50% of a series: the reader's own typical range. */
function personalRange(values: number[]): [number, number] | null {
  if (values.length < 2) return null
  const low = percentile(values, 0.25)
  const high = percentile(values, 0.75)
  return low == null || high == null ? null : [low, high]
}

function stageShares(entry: SleepEntryRow): Record<SleepStageKey, number> | null {
  const values: Record<SleepStageKey, number> = {
    AWAKE: entry.awakeMinutes ?? 0,
    REM: entry.remMinutes ?? 0,
    LIGHT: entry.lightMinutes ?? 0,
    DEEP: entry.deepMinutes ?? 0,
  }
  const total = Object.values(values).reduce((sum, value) => sum + value, 0)
  if (total <= 0) return null
  return {
    AWAKE: (values.AWAKE / total) * 100,
    REM: (values.REM / total) * 100,
    LIGHT: (values.LIGHT / total) * 100,
    DEEP: (values.DEEP / total) * 100,
  }
}

function resolvedMinutesAsleep(entry: SleepEntryRow): number | null {
  if (entry.minutesAsleep != null) return entry.minutesAsleep
  const stageTotal = (entry.remMinutes ?? 0) + (entry.lightMinutes ?? 0) + (entry.deepMinutes ?? 0)
  return stageTotal > 0 ? stageTotal : null
}

function formatRange(range: [number, number] | null, suffix = ""): string {
  return range ? `${Math.round(range[0])}–${Math.round(range[1])}${suffix}` : "Building range"
}

function formatMinuteRange(range: [number, number] | null): string {
  return range ? `${formatSleepMinutes(range[0])}–${formatSleepMinutes(range[1])}` : "Personal range forming"
}

const present = (value: number | null): value is number => value != null

export function SleepFocus({
  hours,
  goal,
  last7,
  dayLabels,
}: {
  /** The dashboard's hours for the viewed night, used until the entry itself is in. */
  hours: number
  goal: number
  last7: number[]
  dayLabels: string[]
}) {
  const { status, night, retry } = useSleepNight()
  const { entry, history, heartSamples, restingHeartRate } = night
  const [gridWidth, setGridWidth] = useState(0)

  const stages = useMemo(() => (entry ? parseStages(entry.stagesJson) : []), [entry])
  const ranges = useMemo(() => {
    const shares = history.map(stageShares).filter((value): value is Record<SleepStageKey, number> => value != null)
    const stage: SleepTypicalRanges = {}
    for (const key of ["AWAKE", "REM", "LIGHT", "DEEP"] as const) {
      const range = personalRange(shares.map((share) => share[key]))
      if (range) stage[key] = range
    }
    return {
      stage,
      duration: personalRange(history.map((row) => dailySleepDurationHours([row]))),
      efficiency: personalRange(history.map((row) => row.efficiency ?? 0).filter((value) => value > 0)),
      soundSleep: personalRange(history.map(resolvedMinutesAsleep).filter(present)),
      latency: personalRange(history.map((row) => row.minutesToFallAsleep).filter(present)),
      restlessness: personalRange(history.map((row) => row.restlessMinutes).filter(present)),
      interruptions: personalRange(history.map((row) => row.interruptionCount).filter(present)),
    }
  }, [history])

  const sleepHeartSamples = useMemo(() => {
    if (!entry) return []
    const start = new Date(entry.bedtime).getTime()
    const end = new Date(entry.wakeTime).getTime()
    return heartSamples.filter((sample) => {
      const time = new Date(sample.time).getTime()
      return time >= start && time <= end
    })
  }, [entry, heartSamples])

  if (status === "loading") {
    return (
      <View style={styles.skeleton} accessibilityLabel="Loading sleep details">
        <Pulse style={[styles.placeholder, { height: sp(24) }]} />
        <Pulse style={[styles.placeholder, { height: sp(52) }]} />
        <Pulse style={[styles.placeholder, { height: sp(44) }]} />
      </View>
    )
  }

  const duration = entry ? dailySleepDurationHours([entry]) : hours
  const score = storedSleepScore(entry)
  const efficiency = entry?.efficiency ?? null
  const hasStageMinutes =
    entry != null &&
    (entry.remMinutes ?? 0) + (entry.lightMinutes ?? 0) + (entry.deepMinutes ?? 0) + (entry.awakeMinutes ?? 0) > 0
  const wakeEvents = stages.filter((stage, index) => {
    if (stage.type.toUpperCase() !== "AWAKE") return false
    return index === 0 || stages[index - 1]?.type.toUpperCase() !== "AWAKE"
  }).length
  const wakeEventsPerHour = duration > 0 ? wakeEvents / duration : 0
  const firstSoundSleep = stages.find((stage) => {
    const type = stage.type.toUpperCase()
    return type !== "AWAKE" && type !== "RESTLESS" && type !== "OUT_OF_BED"
  })
  const derivedLatency =
    entry && firstSoundSleep
      ? Math.max(
          0,
          Math.round((new Date(firstSoundSleep.startTime).getTime() - new Date(entry.bedtime).getTime()) / 60000),
        )
      : null
  const timeToSoundSleep = entry?.minutesToFallAsleep ?? derivedLatency
  const soundSleepMinutes = entry ? resolvedMinutesAsleep(entry) : null
  const restlessnessMinutes = entry?.restlessMinutes ?? null
  const interruptions = entry?.interruptionCount ?? (stages.length > 0 ? wakeEvents : null)
  const sleepBpms = sleepHeartSamples.map((sample) => sample.bpm)
  const averageSleepHeartRate = sleepBpms.length
    ? Math.round(sleepBpms.reduce((sum, bpm) => sum + bpm, 0) / sleepBpms.length)
    : null

  // The web tile is 1.15 : 1 unless its text needs more room.
  const tileMinHeight = gridWidth > 0 ? (gridWidth - GRID_GAP) / 2 / 1.15 : undefined
  const onGridLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width
    if (Math.abs(next - gridWidth) > 0.5) setGridWidth(next)
  }

  return (
    <View style={styles.view}>
      {status === "error" ? (
        // Fades in rather than popping when a load fails.
        <Animated.View entering={enter.fade}>
          <Press onPress={retry} style={styles.error} accessibilityLabel="Could not load sleep details. Try again">
            <T size={px(12)} c={mutedFg(0.8)}>
              Could not load sleep details.
            </T>
            <T size={px(12)} w="semibold" c={INDIGO_200}>
              Try again
            </T>
          </Press>
        </Animated.View>
      ) : null}

      <Reveal style={styles.lastSleep}>
        <LinearGradient
          colors={[alpha(INDIGO_400, 0.055), white(0.02), alpha(CYAN_300, 0.025)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.lastSleepRow}>
          <View style={styles.lastSleepText}>
            <View style={styles.lastSleepLabel}>
              <Moon size={sp(4)} color={INDIGO_300} strokeWidth={2} />
              <T v="hudSubsection" accessibilityRole="header">
                Last sleep
              </T>
            </View>
            <T v="xl" w="semibold" c={fg(0.9)} style={styles.window}>
              {entry
                ? `${format(new Date(entry.bedtime), "h:mm a")} – ${format(new Date(entry.wakeTime), "h:mm a")}`
                : "No sleep logged"}
            </T>
            <Caption top={sp(1)}>
              {duration > 0 ? `${duration.toFixed(1)} hours · ${goal}h goal` : `${goal}h goal`}
            </Caption>
          </View>
          <View style={styles.lastSleepStats}>
            <View style={styles.stat}>
              <T v="hudMicro">Duration</T>
              <T v="lg" w="semibold" c={alpha(INDIGO_100, 0.9)} tabular style={styles.statValue}>
                {duration > 0 ? `${duration.toFixed(1)}h` : "—"}
              </T>
              <T size={px(9)} c={mutedFg(0.4)} style={styles.statNote}>
                {ranges.duration ? `Typical ${formatRange(ranges.duration, "h")}` : "Personal range forming"}
              </T>
            </View>
            <View style={styles.stat}>
              <T v="hudMicro">Score</T>
              <T v="lg" w="semibold" c={alpha(INDIGO_100, 0.9)} tabular style={styles.statValue}>
                {score != null ? displaySleepScore(score) : "—"}
              </T>
              <T size={px(9)} c={mutedFg(0.4)} style={styles.statNote}>
                {entry?.source === "google-health" ? "Google-derived" : "Logged score"}
              </T>
            </View>
          </View>
        </View>
      </Reveal>

      {entry && sleepHeartSamples.length > 1 ? (
        <SleepHeartRateChart samples={sleepHeartSamples} bedtime={entry.bedtime} wakeTime={entry.wakeTime} />
      ) : (
        <Reveal delay={120} style={styles.noHeartRate}>
          <View style={styles.noteTitle}>
            <Activity size={sp(4)} color={alpha(SKY_300, 0.7)} strokeWidth={2} />
            <T v="hudSubsection">Heart rate during sleep</T>
          </View>
          <T size={px(12)} c={mutedFg(0.5)} style={styles.noteBody}>
            No Google heart-rate samples landed inside this sleep window.
          </T>
        </Reveal>
      )}

      {stages.length > 0 ? (
        <Reveal delay={200}>
          <StageTimeline stages={stages} />
        </Reveal>
      ) : null}

      {entry && hasStageMinutes ? (
        <View style={styles.section}>
          <SectionHeading
            title="Stage balance"
            caption="Dashed bands show your personal middle 50% across the last 30 nights"
            note="Your typical range"
            noteColor={alpha(INDIGO_200, 0.6)}
            noteWidth={sp(24)}
            delay={240}
          />
          <StageMinuteBars entry={entry} typicalRanges={ranges.stage} />
        </View>
      ) : stages.length === 0 ? (
        <Reveal delay={220} style={styles.noStages}>
          <View style={styles.noteTitle}>
            <Moon size={sp(4)} color={MOON} strokeWidth={2} />
            <T v="hudCaption" c={mutedFg(0.8)} style={styles.noStagesTitle}>
              No stage breakdown for this night yet.
            </T>
          </View>
          <T size={px(12)} c={mutedFg(0.55)} style={[styles.noteBody, styles.relaxed]}>
            Sync Fitbit / Google Health for deep, light, REM, and awake timelines.
          </T>
        </Reveal>
      ) : null}

      <View style={styles.section}>
        <SectionHeading
          title="Sleep quality"
          caption="Google summary values when available"
          note="Your 30-night range"
          delay={500}
        />
        <View style={styles.tiles} onLayout={onGridLayout}>
          <View style={styles.tileRow}>
            <MetricCard
              label="Time to sound sleep"
              value={timeToSoundSleep?.toString() ?? "—"}
              unit={timeToSoundSleep != null ? "min" : undefined}
              detail={
                timeToSoundSleep != null
                  ? `${entry?.minutesToFallAsleep != null ? "Google" : "From first sleep stage"} · ${formatMinuteRange(ranges.latency)}`
                  : "Not reported for this night"
              }
              icon={TimerReset}
              delay={560}
              accent={INDIGO_300}
              minHeight={tileMinHeight}
            />
            <MetricCard
              label="Sound sleep"
              value={soundSleepMinutes != null ? formatSleepMinutes(soundSleepMinutes) : "—"}
              detail={
                soundSleepMinutes != null
                  ? `${entry?.minutesAsleep != null ? "Google minutes asleep" : "Light + REM + deep"} · ${formatMinuteRange(ranges.soundSleep)}`
                  : "Not reported for this night"
              }
              icon={Bed}
              delay={640}
              accent={INDIGO_400}
              minHeight={tileMinHeight}
            />
          </View>
          <View style={styles.tileRow}>
            <MetricCard
              label="Restlessness"
              value={restlessnessMinutes?.toString() ?? "—"}
              unit={restlessnessMinutes != null ? "min" : undefined}
              detail={
                restlessnessMinutes != null
                  ? `Google classic sleep · ${formatMinuteRange(ranges.restlessness)}`
                  : "Google reports this for classic sleep"
              }
              icon={Sparkles}
              delay={720}
              accent={CYAN_300}
              minHeight={tileMinHeight}
            />
            <MetricCard
              label="Interruptions"
              value={interruptions?.toString() ?? "—"}
              detail={
                interruptions != null
                  ? `${entry?.interruptionCount != null ? "Google awake segments" : "From awake transitions"}${
                      ranges.interruptions ? ` · typical ${formatRange(ranges.interruptions)}` : ""
                    }`
                  : "No stage summary"
              }
              icon={Activity}
              delay={800}
              accent="#e2e8f0"
              minHeight={tileMinHeight}
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Sleep metrics" note="vs. personal range" delay={860} />
        <View style={styles.tiles}>
          <View style={styles.tileRow}>
            <MetricCard
              label="Efficiency"
              value={efficiency != null ? Math.round(efficiency).toString() : "—"}
              unit={efficiency != null ? "%" : undefined}
              detail={
                ranges.efficiency ? `Your typical ${formatRange(ranges.efficiency, "%")}` : "Time asleep ÷ time in bed"
              }
              icon={Gauge}
              delay={920}
              accent={INDIGO_300}
              minHeight={tileMinHeight}
            />
            <MetricCard
              label="Wake events"
              value={stages.length > 0 ? wakeEventsPerHour.toFixed(1) : "—"}
              unit={stages.length > 0 ? "/ hr" : undefined}
              detail={stages.length > 0 ? `${wakeEvents} transitions awake` : "Needs stage timeline"}
              icon={Sparkles}
              delay={1000}
              accent="#e2e8f0"
              minHeight={tileMinHeight}
            />
          </View>
          <View style={styles.tileRow}>
            <MetricCard
              label="Sleep HR"
              value={averageSleepHeartRate?.toString() ?? "—"}
              unit={averageSleepHeartRate != null ? "bpm" : undefined}
              detail={
                sleepBpms.length > 0
                  ? `${Math.min(...sleepBpms)}–${Math.max(...sleepBpms)} bpm overnight`
                  : "No samples in window"
              }
              icon={Activity}
              delay={1080}
              accent={SKY_300}
              minHeight={tileMinHeight}
            />
            <MetricCard
              label="Resting HR"
              value={restingHeartRate?.toString() ?? "—"}
              unit={restingHeartRate != null ? "bpm" : undefined}
              detail="Daily resting value"
              icon={Activity}
              delay={1160}
              accent={CYAN_300}
              minHeight={tileMinHeight}
            />
          </View>
        </View>
      </View>

      <WeekNights last7={last7} dayLabels={dayLabels} goal={goal} />
    </View>
  )
}

const WEEK_PLOT_HEIGHT = sp(24)
const WEEK_LABEL_BAND = sp(5)

/** The last seven nights as plain bars against the goal, with the Log sleep action. */
function WeekNights({ last7, dayLabels, goal }: { last7: number[]; dayLabels: string[]; goal: number }) {
  const { openQuickLog } = useQuickLog()
  const max = Math.max(...last7, goal, 1)
  const lastIndex = last7.length - 1

  return (
    <Reveal delay={700} style={styles.week}>
      <View style={styles.weekHeader}>
        <View style={styles.weekHeaderText}>
          <T v="hudSubsection" accessibilityRole="header">
            Last 7 nights
          </T>
          <Caption opacity={0.45}>Duration against your {goal}h goal</Caption>
        </View>
        <Press onPress={() => openQuickLog("sleep")} feedback="light" hitSlop={4} style={styles.logButton}>
          <Plus size={sp(3.5)} color={mutedFg(0.9)} strokeWidth={2} />
          <T v="hudMicro" c={mutedFg(0.9)}>
            Log sleep
          </T>
        </Press>
      </View>

      <View
        style={styles.weekPlot}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Hours slept on each of the last ${last7.length} nights against your ${goal} hour goal: ${last7
          .map((value) => (value > 0 ? value.toFixed(1) : "none"))
          .join(", ")}`}
      >
        <Svg height={1} width="100%" style={[styles.weekGoal, { bottom: 20 + (goal / max) * 76 }]}>
          <Line
            x1="0"
            x2="100%"
            y1={0.5}
            y2={0.5}
            stroke={alpha(INDIGO_300, 0.2)}
            strokeWidth={1}
            strokeDasharray="4 3"
          />
        </Svg>
        {last7.map((value, index) => (
          <View key={index} style={styles.weekColumn}>
            <NightBar
              height={Math.max(5, Math.round((value / max) * 70))}
              today={index === lastIndex}
              delay={760 + index * 70}
            />
            <T
              size={px(9)}
              w={index === lastIndex ? "semibold" : "regular"}
              c={index === lastIndex ? INDIGO_300 : mutedFg(0.4)}
              style={styles.weekLabel}
            >
              {dayLabels[index] ?? ""}
            </T>
          </View>
        ))}
      </View>
    </Reveal>
  )
}

function NightBar({ height, today, delay }: { height: number; today: boolean; delay: number }) {
  const grow = useEntry({ delay, duration: 1050 })
  const animated = useAnimatedStyle(() => ({
    opacity: grow.value,
    transform: [{ scaleY: Math.max(0.001, grow.value) }],
  }))
  return (
    <Animated.View style={[styles.nightBar, { height }, animated]}>
      <LinearGradient
        colors={today ? [INDIGO_400, "#4338ca"] : [alpha(MOON, 0.6), alpha("#312e81", 0.4)]}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  view: { gap: sp(4), paddingHorizontal: sp(0.5) },
  skeleton: { gap: sp(3), paddingHorizontal: sp(0.5) },
  placeholder: { borderRadius: radius["2xl"], borderWidth: 1, borderColor: white(0.06), backgroundColor: white(0.025) },
  error: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    minHeight: sp(11),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3.5),
  },
  lastSleep: {
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: alpha(INDIGO_300, 0.09),
    padding: sp(3),
  },
  lastSleepRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: sp(3),
  },
  lastSleepText: { minWidth: 0, flexShrink: 1 },
  lastSleepLabel: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  window: { marginTop: sp(2), letterSpacing: rem(1.25) * -0.025 },
  lastSleepStats: { flexDirection: "row", alignItems: "flex-end", gap: sp(5) },
  stat: { alignItems: "flex-end" },
  statValue: { marginTop: sp(1) },
  statNote: { marginTop: sp(0.5) },
  noHeartRate: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.02),
    paddingHorizontal: sp(4),
    paddingVertical: sp(5),
  },
  noStages: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.02),
    paddingHorizontal: sp(3),
    paddingVertical: sp(4),
  },
  noStagesTitle: { flexShrink: 1, letterSpacing: 0 },
  noteTitle: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  noteBody: { marginTop: sp(2) },
  relaxed: { lineHeight: px(12) * 1.625 },
  section: { gap: sp(2.5) },
  tiles: { gap: GRID_GAP },
  tileRow: { flexDirection: "row", gap: GRID_GAP },
  week: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.018),
    padding: sp(3),
  },
  weekHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    marginBottom: sp(3),
  },
  weekHeaderText: { flexShrink: 1, minWidth: 0 },
  logButton: {
    height: sp(9),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(3),
  },
  weekPlot: {
    height: WEEK_PLOT_HEIGHT,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
    paddingHorizontal: sp(1),
    paddingBottom: WEEK_LABEL_BAND,
  },
  weekGoal: { position: "absolute", left: 0, right: 0 },
  weekColumn: { flex: 1, minWidth: 0, height: "100%", alignItems: "center", justifyContent: "flex-end" },
  weekLabel: { position: "absolute", bottom: -sp(4), letterSpacing: px(9) * 0.05 },
  nightBar: {
    width: "62%",
    maxWidth: sp(8),
    overflow: "hidden",
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    transformOrigin: "bottom",
  },
})
