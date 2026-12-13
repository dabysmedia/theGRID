/**
 * How much of the compound is still circulating: every past shot decayed at a
 * six-day half-life and stacked, with the whole cycle drawn as a curve from the
 * first shot to a few days ahead. Port of PeptideHalfLifeMeter.tsx (compact).
 */
import { format } from "date-fns"
import { useId, useMemo } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Stop } from "react-native-svg"

import {
  PEPTIDE_COLOR,
  RETA_HALF_LIFE_DAYS,
  daysElapsedSince,
  estimateCirculatingMg,
  formatEstimateMg,
  fullCycleCirculatingCurve,
} from "@/lib/peptides"

import { MeterBar, MeterValue, Micro, Section, SectionHeading } from "~/features/hub/areas/protocol/meterParts"
import { MARKER_INK } from "~/features/hub/areas/protocol/palette"
import { mutedFg, rem, sp, white } from "~/theme"
import { T } from "~/ui/Text"

const W = 320
const H = 92
const PAD_X = 4
const PAD_Y = 6

export function PeptideHalfLifeMeter({
  entries,
  lastDoseMg,
  lastInjectedAt,
}: {
  entries: Array<{ injectedAt: string; doseMg: number }>
  lastDoseMg: number | null
  lastInjectedAt: string | null
}) {
  const fillId = "cycle" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const model = useMemo(() => {
    if (entries.length === 0) return null
    const nowMs = Date.now()
    const circulating = estimateCirculatingMg(entries, nowMs)
    const latest = entries.reduce((a, b) => (new Date(a.injectedAt) > new Date(b.injectedAt) ? a : b))
    const daysSince = daysElapsedSince(lastInjectedAt ?? latest.injectedAt, nowMs)
    const lastMg = lastDoseMg ?? entries[0]?.doseMg ?? 0
    const scaleMg = Math.max(lastMg, circulating, 0.01)

    const cycle = fullCycleCirculatingCurve(entries, { nowMs, toDaysAhead: RETA_HALF_LIFE_DAYS, steps: 48 })
    if (!cycle || cycle.points.length === 0) return null

    const maxCurve = Math.max(...cycle.points.map((point) => point.mg), scaleMg, 0.01)
    const span = Math.max(0.001, cycle.spanDays)
    const xOf = (dayOffset: number) => PAD_X + (dayOffset / span) * (W - PAD_X * 2)
    const yOf = (mg: number) => H - PAD_Y - (mg / maxCurve) * (H - PAD_Y * 2)
    const first = cycle.points[0]
    const last = cycle.points[cycle.points.length - 1]

    const path = cycle.points
      .map((point, index) => `${index === 0 ? "M" : "L"}${xOf(point.dayOffset).toFixed(1)},${yOf(point.mg).toFixed(1)}`)
      .join(" ")
    // Soft fill under the path, closed along the baseline.
    const area =
      path +
      ` L${xOf(last.dayOffset).toFixed(1)},${(H - PAD_Y).toFixed(1)}` +
      ` L${xOf(first.dayOffset).toFixed(1)},${(H - PAD_Y).toFixed(1)} Z`

    return {
      circulating,
      daysSince,
      pctOfLast: lastMg > 0 ? (circulating / lastMg) * 100 : 0,
      fillPct: Math.min(100, (circulating / scaleMg) * 100),
      path,
      area,
      nowX: xOf(cycle.nowDayOffset),
      nowY: yOf(circulating),
      shotCount: entries.length,
      marks: cycle.injections.map((shot) => ({
        x: xOf(shot.dayOffset),
        y: yOf(estimateCirculatingMg(entries, shot.atMs)),
      })),
      startLabel: format(new Date(first.atMs), "MMM d"),
      endLabel: format(new Date(last.atMs), "MMM d"),
      spanDays: cycle.spanDays,
    }
  }, [entries, lastDoseMg, lastInjectedAt])

  if (!model) {
    return (
      <Section style={styles.empty}>
        <T v="hudCaption">Circulating estimate</T>
        <T v="hudCaption" c={mutedFg(0.55)}>
          Log a shot to estimate remaining Reta (6-day half-life).
        </T>
      </Section>
    )
  }

  const daysLabel =
    model.daysSince < 1
      ? `${Math.round(model.daysSince * 24)}h since last`
      : model.daysSince < 1.5
        ? "1d since last"
        : `${model.daysSince.toFixed(1).replace(/\.0$/, "")}d since last`

  return (
    <Section>
      <SectionHeading title="Circulating estimate">
        <Micro opacity={0.5}>τ½ {RETA_HALF_LIFE_DAYS}d · stacked</Micro>
      </SectionHeading>

      <View>
        <MeterValue value={formatEstimateMg(model.circulating)} unit="mg" />
        <Micro opacity={0.55} style={styles.sub}>
          {daysLabel}
          {lastDoseMg != null && lastDoseMg > 0 ? ` · ${Math.round(model.pctOfLast)}% of last ${lastDoseMg} mg` : ""}
        </Micro>
      </View>

      <MeterBar percent={model.fillPct} />

      <View style={styles.cycle}>
        <View style={styles.row}>
          <Micro opacity={0.55}>Full cycle</Micro>
          <Micro>
            {model.shotCount} shot{model.shotCount === 1 ? "" : "s"} · {model.spanDays < 1.5 ? "<2d" : `${Math.round(model.spanDays)}d`}
          </Micro>
        </View>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Estimated circulating dose over the full injection cycle"
        >
          <Svg width="100%" height={rem(7)} viewBox={`0 0 ${W} ${H}`}>
            <Defs>
              <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={PEPTIDE_COLOR} stopOpacity={0.28} />
                <Stop offset="1" stopColor={PEPTIDE_COLOR} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            <Path d={model.area} fill={`url(#${fillId})`} />
            <Path
              d={model.path}
              fill="none"
              stroke={PEPTIDE_COLOR}
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.9}
            />
            {/* A tick and a ring where each shot landed. */}
            {model.marks.map((mark, index) => (
              <G key={index}>
                <Line x1={mark.x} y1={mark.y} x2={mark.x} y2={H - 4} stroke={white(0.14)} strokeWidth={1} strokeDasharray="2 2" />
                <Circle cx={mark.x} cy={mark.y} r={2.2} fill={MARKER_INK} stroke={PEPTIDE_COLOR} strokeWidth={1.25} opacity={0.9} />
              </G>
            ))}
            {/* Now */}
            <Line x1={model.nowX} y1={2} x2={model.nowX} y2={H - 2} stroke={white(0.22)} strokeWidth={1} strokeDasharray="2 2" />
            <Circle cx={model.nowX} cy={model.nowY} r={3} fill={PEPTIDE_COLOR} stroke={MARKER_INK} strokeWidth={1.25} />
          </Svg>
        </View>
        <View style={styles.row}>
          <Micro>{model.startLabel}</Micro>
          <Micro>now</Micro>
          <Micro>{model.endLabel}</Micro>
        </View>
      </View>

      <Micro>
        Estimate only · Σ dose × 0.5^(days / {RETA_HALF_LIFE_DAYS})
        {model.shotCount > 1 ? ` · ${model.shotCount} shots` : ""}
      </Micro>
    </Section>
  )
}

const styles = StyleSheet.create({
  empty: { gap: sp(1.5) },
  sub: { marginTop: sp(1) },
  cycle: { gap: sp(1) },
  row: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
})
