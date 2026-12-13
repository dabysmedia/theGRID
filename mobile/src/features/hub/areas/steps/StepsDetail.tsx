/**
 * Steps: the day by the hour. The hourly bars with the running total climbing
 * toward the goal, three facts about the day, and the way into the steps log.
 * Port of `StepsDetail` in src/components/hub/HubFeedDetails.tsx.
 *
 * Native addition: dragging across the bars reads one hour at a time in the
 * card's heading (see HourlyChart).
 */
import { Plus } from "lucide-react-native"
import { useMemo, useState } from "react"
import { StyleSheet, View } from "react-native"

import { FeedDetailCard, FeedOpenButton } from "~/features/hub/feed/Feed"
import { DetailHeading, MiniStat, Strong, hourLabel } from "~/features/hub/feed/marks"
import { colors, mutedFg, px, rem, sp, white } from "~/theme"
import { T } from "~/ui/Text"

import { count, lineHeightFor } from "./format"
import { HourlyChart } from "./HourlyChart"
import { STEPS_COLOR } from "./palette"

export function StepsDetail({
  hourly,
  startHour,
  today,
  goal,
  last7,
  isToday,
  ready,
  onLog,
}: {
  /** 24 counts from the tracking day's first hour. */
  hourly: number[] | undefined
  /** Hour the tracking day starts (5 = 5am). */
  startHour: number
  today: number
  goal: number
  last7: number[]
  isToday: boolean
  /** False until the day's numbers have arrived: the chart holds its place meanwhile. */
  ready: boolean
  /** Open the quick log for steps. */
  onLog: () => void
}) {
  const [selected, setSelected] = useState<number | null>(null)

  const values = useMemo(
    () =>
      Array.from({ length: 24 }, (_, index) => {
        const value = Number(hourly?.[index] ?? 0)
        return Number.isFinite(value) && value > 0 ? value : 0
      }),
    [hourly],
  )
  const synced = values.reduce((sum, value) => sum + value, 0)
  const peak = Math.max(...values, 1)
  const peakIndex = values.indexOf(Math.max(...values))
  const nowIndex = isToday ? (new Date().getHours() - startHour + 24) % 24 : 23
  const remaining = Math.max(0, Math.round(goal - today))
  const logged = last7.filter((value) => value > 0)
  const average = logged.length ? Math.round(logged.reduce((sum, value) => sum + value, 0) / logged.length) : 0

  // Running total, on its own scale: the line climbs toward the dashed goal.
  // Steps with no hour (manual logs) lift the whole line, so it ends at the
  // day's real total rather than short of a goal that was actually met.
  const ceiling = Math.max(goal, today, synced, 1) * 1.08
  const unbucketed = Math.max(0, today - synced)

  const showChart = synced > 0 || !ready
  const reading = showChart && selected != null ? selected : null

  return (
    <FeedDetailCard accent={STEPS_COLOR}>
      <DetailHeading title={isToday ? "Today by the hour" : "That day by the hour"}>
        {reading != null ? (
          <>
            <Strong>{count(values[reading] ?? 0)}</Strong> steps · {hourLabel(startHour + reading)}–
            {hourLabel(startHour + reading + 1)}
          </>
        ) : ready ? (
          <>
            <Strong>{count(today)}</Strong> / {goal.toLocaleString("en-US")}
          </>
        ) : (
          "—"
        )}
      </DetailHeading>

      {showChart ? (
        <>
          <HourlyChart
            values={values}
            peak={peak}
            peakIndex={synced > 0 ? peakIndex : -1}
            nowIndex={nowIndex}
            goal={goal}
            ceiling={ceiling}
            unbucketed={unbucketed}
            startHour={startHour}
            selected={reading}
            onSelect={setSelected}
          />
          <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {[0, 6, 12, 18, 24].map((offset) => (
              <T key={offset} size={px(9)} c={mutedFg(0.6)} tabular style={styles.axisText}>
                {hourLabel(startHour + offset)}
              </T>
            ))}
          </View>
          <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <View style={styles.legendItem}>
              <View style={styles.legendBar} />
              <T size={px(10)} c={mutedFg(0.75)} style={styles.legendText}>
                Per hour
              </T>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendLine} />
              <T size={px(10)} c={mutedFg(0.75)} style={styles.legendText}>
                Running total
              </T>
            </View>
          </View>
        </>
      ) : (
        <View style={styles.empty}>
          <T size={px(11)} c={colors.mutedForeground} style={styles.emptyText}>
            No hour-by-hour sync for this day yet.
          </T>
        </View>
      )}

      <View style={styles.stats}>
        <MiniStat
          index={0}
          label="To goal"
          value={!ready ? "—" : remaining > 0 ? count(remaining) : "Met"}
          detail={!ready || remaining > 0 ? "steps left" : "goal hit"}
        />
        <MiniStat index={1} label="7-day avg" value={average ? count(average) : "—"} detail="per day" />
        <MiniStat
          index={2}
          label="Busiest"
          value={synced > 0 ? hourLabel(startHour + peakIndex) : "—"}
          detail={
            synced > 0
              ? `${peak >= 1000 ? `${(peak / 1000).toFixed(1)}k` : Math.round(peak)} steps`
              : ready
                ? "no sync"
                : "—"
          }
        />
      </View>

      <View style={styles.action}>
        <FeedOpenButton color={STEPS_COLOR} onPress={onLog} icon={Plus}>
          Log steps
        </FeedOpenButton>
      </View>
    </FeedDetailCard>
  )
}

const styles = StyleSheet.create({
  axis: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1.5) },
  axisText: { lineHeight: lineHeightFor(px(9)), letterSpacing: 0 },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(3), rowGap: sp(1), marginTop: sp(2) },
  legendItem: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  legendBar: { width: sp(1), height: sp(2), borderRadius: 2, backgroundColor: STEPS_COLOR },
  legendLine: { width: sp(3), height: 2, borderRadius: 9999, backgroundColor: white(0.8) },
  legendText: { lineHeight: lineHeightFor(px(10)), letterSpacing: 0 },
  empty: {
    marginTop: sp(3),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingHorizontal: sp(3),
    paddingVertical: sp(4),
  },
  emptyText: { textAlign: "center", lineHeight: lineHeightFor(px(11)) },
  stats: { flexDirection: "row", gap: sp(2), marginTop: sp(3) },
  action: { marginTop: sp(3) },
})
