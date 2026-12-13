/**
 * The appetite readout: the latest logged hunger (1–10) with its recent days
 * as a line, or, without logs, an estimate read off the circulating level.
 * Port of PeptideHungerMeter.tsx (compact).
 */
import { useMemo } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Circle, Path } from "react-native-svg"

import { PEPTIDE_COLOR, estimateCirculatingMg, estimateHungerFromCirculating, resolveHungerReadout } from "@/lib/peptides"

import type { HungerLog } from "~/features/hub/areas/protocol/data"
import { MeterBar, MeterValue, Micro, Section, SectionHeading } from "~/features/hub/areas/protocol/meterParts"
import { MARKER_INK } from "~/features/hub/areas/protocol/palette"
import { mutedFg, rem, sp } from "~/theme"
import { T } from "~/ui/Text"

const W = 320
const H = 92
const PAD_Y = 8
const DAY_MS = 24 * 60 * 60 * 1000

const yOf = (hunger: number) => H - PAD_Y - ((hunger - 1) / 9) * (H - PAD_Y * 2)
const formatHunger = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1))

export function PeptideHungerMeter({
  hungerLogs,
  doseEntries,
  lastDoseMg,
}: {
  hungerLogs: HungerLog[]
  doseEntries: Array<{ injectedAt: string; doseMg: number }>
  lastDoseMg: number | null
}) {
  const model = useMemo(() => {
    const nowMs = Date.now()
    const circulating = doseEntries.length > 0 ? estimateCirculatingMg(doseEntries, nowMs) : null
    const refMg =
      lastDoseMg != null && lastDoseMg > 0
        ? lastDoseMg
        : doseEntries.length > 0
          ? Math.max(...doseEntries.map((entry) => entry.doseMg), 0.01)
          : null

    const sortedLogs = [...hungerLogs]
      .filter((log) => log.hungerLevel >= 1 && log.hungerLevel <= 10)
      .sort((a, b) => b.date.localeCompare(a.date))
    const readout = resolveHungerReadout({
      loggedHunger: sortedLogs[0]?.hungerLevel ?? null,
      circulatingMg: circulating,
      referenceMg: refMg,
    })

    // The line: the last ten logged days, else two weeks estimated from the circulating level.
    let series: number[] = []
    let sparkSource: "logged" | "estimate" | "none" = "none"
    if (sortedLogs.length >= 2) {
      sparkSource = "logged"
      series = sortedLogs
        .slice(0, 10)
        .reverse()
        .map((log) => log.hungerLevel)
    } else if (doseEntries.length > 0 && refMg != null && circulating != null) {
      sparkSource = "estimate"
      const lookbackDays = 14
      const steps = 20
      for (let i = 0; i <= steps; i++) {
        const at = nowMs + (-lookbackDays + (lookbackDays * i) / steps) * DAY_MS
        series.push(estimateHungerFromCirculating(estimateCirculatingMg(doseEntries, at), refMg))
      }
    }
    const path = series
      .map((hunger, index) => `${index === 0 ? "M" : "L"}${((index / (series.length - 1)) * W).toFixed(1)},${yOf(hunger).toFixed(1)}`)
      .join(" ")

    return {
      value: readout.value,
      source: readout.source,
      estimate: readout.estimate,
      fillPct: readout.value != null ? ((readout.value - 1) / 9) * 100 : 0,
      path,
      nowY: series.length ? yOf(series[series.length - 1]) : H / 2,
      sparkSource,
      logCount: sortedLogs.length,
    }
  }, [hungerLogs, doseEntries, lastDoseMg])

  if (model.source === "none") {
    return (
      <Section style={styles.empty}>
        <T v="hudCaption">Hunger</T>
        <T v="hudCaption" c={mutedFg(0.55)}>
          Log appetite, or add a shot for an estimate from circulating Reta.
        </T>
      </Section>
    )
  }

  const sourceLabel =
    model.source === "logged" ? (model.logCount > 1 ? `Logged · ${model.logCount} days` : "Logged today") : "Est. from circulating"

  return (
    <Section>
      <SectionHeading title="Hunger">
        <Micro opacity={0.5}>{sourceLabel}</Micro>
      </SectionHeading>

      <View style={styles.body}>
        <View>
          <MeterValue value={model.value != null ? formatHunger(model.value) : "—"} unit="/10" />
          <Micro opacity={0.55} style={styles.sub}>
            {model.source === "logged"
              ? model.estimate != null
                ? `10 = very hungry · circ. est. ${formatHunger(model.estimate)}/10`
                : "10 = very hungry"
              : "Inverse of circulating · not a log"}
          </Micro>
        </View>
        {model.path ? (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Svg width="100%" height={rem(6)} viewBox={`0 0 ${W} ${H}`}>
              <Path
                d={model.path}
                fill="none"
                stroke={PEPTIDE_COLOR}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.85}
                strokeDasharray={model.sparkSource === "estimate" ? "3 2.5" : undefined}
              />
              <Circle cx={W} cy={model.nowY} r={2.75} fill={PEPTIDE_COLOR} stroke={MARKER_INK} strokeWidth={1} />
            </Svg>
          </View>
        ) : null}
      </View>

      <MeterBar percent={model.fillPct} />
      <Micro>
        {model.source === "logged" ? "From daily appetite logs" : "Estimate only · higher circulating → lower hunger"}
      </Micro>
    </Section>
  )
}

const styles = StyleSheet.create({
  empty: { gap: sp(1.5) },
  body: { gap: sp(3) },
  sub: { marginTop: sp(1) },
})
