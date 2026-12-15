/**
 * The Sleep area's full view, grown in place by its More toggle. It speaks the
 * hub's own language (detail cards under a small-caps heading, columns that
 * grow, plain facts in chips) rather than a sleep tracker's:
 *
 * - The night: when it ran and how long you slept against the goal, then the
 *   night's stages drawn the standard way (a hypnogram, see NightCharts) with
 *   each stage's time and share written under it.
 * - Heart rate asleep: every sample over the same hours, over the day's
 *   resting rate. Both charts read out a moment under a dragged finger.
 * - Quality: falling asleep, waking, efficiency, restlessness and the score,
 *   each in green or amber when it beats or falls short of the reader's usual
 *   nights, and Log sleep.
 *
 * The week is in the card above, so it is not repeated here. The view stays
 * mounted while closed; each opening plays it in again.
 */
import { format } from "date-fns"
import { ArrowDown, Check, Gauge, Plus, Sparkles, Sunrise, TimerReset, Waves, type LucideIcon } from "lucide-react-native"
import { useMemo, useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import { displaySleepScore, storedSleepScore } from "@/lib/sleep-score"
import { dailySleepDurationHours } from "@/lib/sleepDuration"

import { inset } from "~/features/hub/glass"
import { Pulse, Reveal } from "~/features/hub/areas/sleep/motion"
import { HEART, HeartAsleep, Hypnogram, STAGE } from "~/features/hub/areas/sleep/NightCharts"
import {
  formatHm,
  nightHours,
  nightSpans,
  stageTotals,
  usualRange,
  versusUsual,
  type NightHour,
  type NightStage,
  type Versus,
} from "~/features/hub/areas/sleep/night"
import { parseStages, type SleepHeartRateSample, type SleepStageSegment } from "~/features/hub/areas/sleep/stages"
import { useSleepNight, type SleepEntryRow } from "~/features/hub/areas/sleep/useSleepNight"
import { FeedDetailCard, FeedOpenButton } from "~/features/hub/feed/Feed"
import { DetailHeading, Strong } from "~/features/hub/feed/marks"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { accents, alpha, colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { enter } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const SLEEP_COLOR = accents.sleep
/** A night's stage totals as chips, when it came with totals but no stage record to draw. */
const CHIP_ORDER: NightStage[] = ["DEEP", "LIGHT", "ASLEEP", "REM", "AWAKE"]

export function SleepFocus({
  open,
  hours,
  goal,
}: {
  /** Whether the full view is open: each opening plays it in again. */
  open: boolean
  /** The dashboard's hours for the viewed night, used until the entry itself is in. */
  hours: number
  goal: number
}) {
  const { status, night, retry } = useSleepNight()
  const { entry, history, heartSamples, restingHeartRate } = night
  const { activeDate, isToday } = useActiveDate()
  const { openQuickLog } = useQuickLog()

  // Counted while rendering (React's pattern for following a prop), so a reopening remounts the cards.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setSession((count) => count + 1)
  }

  const stages = useMemo(() => (entry ? parseStages(entry.stagesJson) : []), [entry])
  const byHour = useMemo(
    () => (entry ? nightHours(entry.bedtime, entry.wakeTime, stages, heartSamples) : []),
    [entry, stages, heartSamples],
  )
  const usual = useMemo(
    () => ({
      latency: usualRange(history.map((row) => row.minutesToFallAsleep)),
      wakeUps: usualRange(history.map((row) => row.interruptionCount)),
      efficiency: usualRange(history.map((row) => (row.efficiency ? row.efficiency : null))),
      restless: usualRange(history.map((row) => row.restlessMinutes)),
    }),
    [history],
  )

  if (status === "loading") {
    return (
      <View style={styles.view} accessibilityLabel="Loading sleep details">
        <Pulse style={[styles.placeholder, { height: sp(64) }]} />
        <Pulse style={[styles.placeholder, { height: sp(40) }]} />
      </View>
    )
  }

  const logSleep = () => openQuickLog("sleep")
  const nightTitle = isToday ? "Last night" : "That night"
  // With nothing logged for the viewed night, the view shows the latest one, named by its date.
  const entryDay = entry ? entry.date.slice(0, 10) : null
  const otherNight = entryDay != null && entryDay !== activeDate

  return (
    <View key={session} style={styles.view}>
      {status === "error" ? (
        // Fades in rather than popping when a load fails.
        <Animated.View entering={enter.fade}>
          <Press onPress={retry} style={styles.error} accessibilityLabel="Could not load sleep details. Try again">
            <T size={px(12)} c={mutedFg(0.8)}>
              Could not load sleep details.
            </T>
            <T size={px(12)} w="semibold" c={SLEEP_COLOR}>
              Try again
            </T>
          </Press>
        </Animated.View>
      ) : null}

      {entry ? (
        <>
          <NightCard
            title={otherNight ? "Latest sleep" : nightTitle}
            dated={otherNight && entryDay ? format(parseDayKey(entryDay), "MMM d") : null}
            entry={entry}
            stages={stages}
            hours={byHour}
            asleepMinutes={dailySleepDurationHours([entry]) * 60}
            goal={goal}
          />
          <HeartCard entry={entry} hours={byHour} samples={heartSamples} resting={restingHeartRate} />
          <QualityCard entry={entry} stages={stages} usual={usual} onLog={logSleep} />
        </>
      ) : (
        <Reveal>
          <FeedDetailCard accent={SLEEP_COLOR}>
            <DetailHeading title={nightTitle}>{hours > 0 ? <><Strong>{formatHm(hours * 60)}</Strong> asleep</> : "Nothing logged"}</DetailHeading>
            <T size={px(12)} c={mutedFg(0.7)} style={styles.note}>
              Log a night, or sync Google Health, to see it hour by hour.
            </T>
            <View style={styles.action}>
              <FeedOpenButton icon={Plus} color={SLEEP_COLOR} onPress={logSleep}>
                Log sleep
              </FeedOpenButton>
            </View>
          </FeedDetailCard>
        </Reveal>
      )}
    </View>
  )
}

/* ── The night ──────────────────────────────────────────────────────────── */

/** "11:42p". */
function clock(iso: string): string {
  const date = new Date(iso)
  return `${format(date, "h:mm")}${date.getHours() < 12 ? "a" : "p"}`
}

function NightCard({
  title,
  dated,
  entry,
  stages,
  hours,
  asleepMinutes,
  goal,
}: {
  title: string
  /** The night's date, when it is not the viewed one. */
  dated: string | null
  entry: SleepEntryRow
  stages: SleepStageSegment[]
  hours: NightHour[]
  asleepMinutes: number
  goal: number
}) {
  const spans = useMemo(() => nightSpans(entry.bedtime, entry.wakeTime, stages), [entry, stages])
  const totals = stageTotals(entry, hours)
  // With a stage record the totals are written under the hypnogram; without one they stand as chips.
  const chips = spans.length > 0 ? [] : CHIP_ORDER.filter((key) => totals[key] >= 1)
  const short = goal * 60 - Math.round(asleepMinutes)

  return (
    <Reveal>
      <FeedDetailCard accent={SLEEP_COLOR}>
        <DetailHeading title={title}>
          {dated ? `${dated} · ` : null}
          <Strong>{clock(entry.bedtime)}</Strong> to <Strong>{clock(entry.wakeTime)}</Strong>
        </DetailHeading>

        <View style={styles.total}>
          <View style={styles.totalValue}>
            <T v="xl" w="semibold" tabular style={styles.totalNumber}>
              {formatHm(asleepMinutes)}
            </T>
            <T v="xs" c={colors.mutedForeground}>
              asleep
            </T>
          </View>
          <GoalVerdict short={short} goal={goal} />
        </View>

        {spans.length > 0 ? (
          <View style={styles.chart}>
            <Hypnogram spans={spans} bed={Date.parse(entry.bedtime)} wake={Date.parse(entry.wakeTime)} totals={totals} />
          </View>
        ) : (
          <T size={px(12)} c={mutedFg(0.65)} style={styles.note}>
            No stage breakdown for this night. Nights synced from Google Health show their stages here.
          </T>
        )}

        {chips.length > 0 ? (
          <View style={styles.chips}>
            {chips.map((key, index) => (
              <Fact
                key={key}
                delay={160 + index * 60}
                lead={<View style={[styles.swatch, { backgroundColor: STAGE[key].color }]} />}
                value={formatHm(totals[key])}
                label={STAGE[key].label}
              />
            ))}
          </View>
        ) : null}
      </FeedDetailCard>
    </Reveal>
  )
}

/** Met the goal (a tick), or how far short (an arrow down), set like the food line's status. */
function GoalVerdict({ short, goal }: { short: number; goal: number }) {
  const met = short <= 0
  const color = met ? colors.positive : colors.amber
  const Icon = met ? Check : ArrowDown
  return (
    <View style={styles.verdict} accessible accessibilityLabel={met ? `Met the ${goal} hour goal` : `${formatHm(short)} under the ${goal} hour goal`}>
      <View style={styles.verdictIcon}>
        <Icon size={rem(0.6875)} color={color} strokeWidth={2.75} />
      </View>
      {!met ? (
        <T size={rem(0.8125)} w="semibold" c={color} tabular>
          {formatHm(short)}
        </T>
      ) : null}
      <T size={px(10)} w="bold" c={alpha(color, 0.85)}>
        {met ? `${goal}h goal met` : `under ${goal}h`}
      </T>
    </View>
  )
}

/* ── Heart rate asleep ──────────────────────────────────────────────────── */

function HeartCard({
  entry,
  hours,
  samples,
  resting,
}: {
  entry: SleepEntryRow
  hours: NightHour[]
  samples: SleepHeartRateSample[]
  resting: number | null
}) {
  const beats = hours.flatMap((hour) => (hour.heart ? [hour.heart] : []))
  if (beats.length === 0) return null
  const low = Math.min(...beats.map((beat) => beat.low))
  const average = Math.round(beats.reduce((sum, beat) => sum + beat.avg, 0) / beats.length)

  return (
    <Reveal delay={140}>
      <FeedDetailCard accent={HEART}>
        <DetailHeading title="Heart rate asleep">
          <Strong>{average}</Strong> avg · low <Strong>{low}</Strong> bpm
        </DetailHeading>
        <View style={styles.chart}>
          <HeartAsleep samples={samples} bed={Date.parse(entry.bedtime)} wake={Date.parse(entry.wakeTime)} resting={resting} />
        </View>
      </FeedDetailCard>
    </Reveal>
  )
}

/* ── Quality ────────────────────────────────────────────────────────────── */

type Usual = Record<"latency" | "wakeUps" | "efficiency" | "restless", [number, number] | null>

function QualityCard({
  entry,
  stages,
  usual,
  onLog,
}: {
  entry: SleepEntryRow
  stages: SleepStageSegment[]
  usual: Usual
  onLog: () => void
}) {
  // Falling asleep: the record's own figure, else the time to the first stage that is sleep.
  const firstSleep = stages.find((stage) => !["AWAKE", "WAKE", "RESTLESS", "OUT_OF_BED"].includes(stage.type.toUpperCase()))
  const latency =
    entry.minutesToFallAsleep ??
    (firstSleep
      ? Math.max(0, Math.round((Date.parse(firstSleep.startTime) - Date.parse(entry.bedtime)) / 60_000))
      : null)
  // Waking: the record's count, else each run of awake in the stages.
  const wakeRuns = stages.filter(
    (stage, index) => stage.type.toUpperCase() === "AWAKE" && stages[index - 1]?.type.toUpperCase() !== "AWAKE",
  ).length
  const wakeUps = entry.interruptionCount ?? (stages.length > 0 ? wakeRuns : null)
  const efficiency = entry.efficiency ? Math.round(entry.efficiency) : null
  const restless = entry.restlessMinutes
  const score = storedSleepScore(entry)

  const facts: { icon: LucideIcon; value: string; label: string; versus: Versus }[] = []
  if (latency != null) {
    facts.push({ icon: TimerReset, value: `${latency} min`, label: "to fall asleep", versus: versusUsual(latency, usual.latency, false) })
  }
  if (wakeUps != null) {
    facts.push({
      icon: Sunrise,
      value: String(wakeUps),
      label: wakeUps === 1 ? "wake-up" : "wake-ups",
      versus: versusUsual(wakeUps, usual.wakeUps, false),
    })
  }
  if (efficiency != null) {
    facts.push({ icon: Gauge, value: `${efficiency}%`, label: "efficient", versus: versusUsual(efficiency, usual.efficiency, true) })
  }
  if (restless != null) {
    facts.push({ icon: Waves, value: `${restless} min`, label: "restless", versus: versusUsual(restless, usual.restless, false) })
  }
  if (score != null) facts.push({ icon: Sparkles, value: String(displaySleepScore(score)), label: "score", versus: null })
  const compared = Object.values(usual).some((range) => range != null)

  return (
    <Reveal delay={260}>
      <FeedDetailCard accent={SLEEP_COLOR}>
        <DetailHeading title="Quality">{compared ? "against your usual nights" : null}</DetailHeading>
        {facts.length > 0 ? (
          <View style={styles.chips}>
            {facts.map((fact, index) => (
              <Fact
                key={fact.label}
                delay={420 + index * 60}
                lead={
                  <View style={[styles.factIcon, { backgroundColor: wash(SLEEP_COLOR, 18) }]}>
                    <fact.icon size={sp(3)} color={SLEEP_COLOR} strokeWidth={2.2} />
                  </View>
                }
                value={fact.value}
                label={fact.label}
                versus={fact.versus}
              />
            ))}
          </View>
        ) : (
          <T size={px(12)} c={mutedFg(0.65)} style={styles.note}>
            No quality details came with this night.
          </T>
        )}
        {compared && facts.some((fact) => fact.versus != null) ? (
          <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.legendDot, { backgroundColor: colors.positive }]} />
            <T size={px(10)} c={mutedFg(0.7)}>
              better than usual
            </T>
            <View style={[styles.legendDot, styles.legendGap, { backgroundColor: colors.amber }]} />
            <T size={px(10)} c={mutedFg(0.7)}>
              short of usual
            </T>
          </View>
        ) : null}
        <View style={styles.action}>
          <FeedOpenButton icon={Plus} color={SLEEP_COLOR} onPress={onLog}>
            Log sleep
          </FeedOpenButton>
        </View>
      </FeedDetailCard>
    </Reveal>
  )
}

/** One fact in a chip: a mark, the value (green or amber against the usual) and what it is. */
function Fact({
  delay,
  lead,
  value,
  label,
  versus = null,
}: {
  delay: number
  lead: ReactNode
  value: string
  label: string
  versus?: Versus
}) {
  const color = versus === "better" ? colors.positive : versus === "worse" ? colors.amber : colors.foreground
  const said = versus === "better" ? ", better than usual" : versus === "worse" ? ", short of usual" : ""
  return (
    <Reveal delay={delay} style={styles.fact}>
      <View accessible accessibilityLabel={`${value} ${label}${said}`} style={styles.factRow}>
        {lead}
        <T size={px(12)} w="semibold" c={color} tabular>
          {value}
        </T>
        <T size={px(11)} c={colors.mutedForeground} numberOfLines={1}>
          {label}
        </T>
      </View>
    </Reveal>
  )
}

const styles = StyleSheet.create({
  view: { gap: sp(4) },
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
  note: { marginTop: sp(3), lineHeight: px(12) * 1.5 },
  total: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: sp(3),
    marginTop: sp(2),
  },
  totalValue: { flexDirection: "row", alignItems: "baseline", gap: sp(1.5) },
  totalNumber: { letterSpacing: rem(1.25) * -0.025 },
  verdict: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  // A shape has no baseline, so it sits on the text's: nudged down to centre on the figures.
  verdictIcon: { transform: [{ translateY: 1.5 }] },
  chart: { marginTop: sp(4) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(4) },
  fact: {
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.07),
    ...inset,
    paddingVertical: sp(1),
    paddingLeft: sp(1),
    paddingRight: sp(2.5),
  },
  factRow: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  factIcon: { width: sp(5), height: sp(5), borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  swatch: { width: sp(2.5), height: sp(2.5), borderRadius: sp(0.75), marginLeft: sp(1.25), marginRight: sp(0.25) },
  legend: { flexDirection: "row", alignItems: "center", gap: sp(1.5), marginTop: sp(3) },
  legendDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999 },
  legendGap: { marginLeft: sp(2) },
  action: { marginTop: sp(4) },
})
