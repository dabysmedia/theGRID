/**
 * Fasting, grown out of its feed section. The dial leads, with the countdown in
 * its middle: to the window opening while fasting, to the window closing while
 * eating, and up past the goal for a fast kept going. Under it, when the part
 * under way began and when it turns (a start or an end can be moved), then
 * the one action that fits: start a fast, end it, start the next one early, or
 * keep going after all. Before the first fast the ratios sit right there.
 *
 * More grows the plan (the ratio, a custom one, stopping), the last seven days
 * against the goal with the streak and averages, and the recent fasts: each
 * one can be moved, or removed if it was logged by mistake (the bin, then
 * "Remove").
 */
import { format } from "date-fns"
import { LinearGradient as Gradient } from "expo-linear-gradient"
import { Minus, Moon, Pencil, Play, Plus, Utensils } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  clampFastHours,
  eatHoursFor,
  FASTING_RATIOS,
  fastDurationMs,
  fastingDays,
  fastingStreak,
  fastingSummary,
  formatSpan,
  HOUR_MS,
  lastDays,
  localDayKey,
  MAX_FAST_HOURS,
  MIN_FAST_HOURS,
  ratioLabel,
  reachedGoal,
  type FastRecord,
  type FastingView,
} from "@/lib/fasting-cycle"

import { Countdown } from "~/features/hub/areas/fasting/Countdown"
import type { FastingState } from "~/features/hub/areas/fasting/data"
import { FastDial } from "~/features/hub/areas/fasting/FastDial"
import { EAT_COLOR, FASTING_COLOR, FASTING_TONE } from "~/features/hub/areas/fasting/palette"
import { WeekBars } from "~/features/hub/areas/water/WeekBars"
import { FeedDetailCard, FeedMore, FeedOpenButton, type FeedMoreState } from "~/features/hub/feed/Feed"
import { DetailHeading, Fade, GrowX, MiniStat, Rise, Strong } from "~/features/hub/feed/marks"
import { RemoveEntryButton, useRemovedIds } from "~/features/hub/RemoveEntryButton"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, tint, ui, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const DIAL = ui(216)
const RING = ui(11)
const RECENT = 10
const STOP_CONFIRM_MS = 4000

/** What the time sheet is asked to set. */
export type FastTimeRequest =
  | { kind: "startEarlier" }
  | { kind: "moveStart"; fast: FastRecord }
  | { kind: "edit"; fast: FastRecord }

/** "8:48 PM" */
const clock = (ms: number) => format(ms, "h:mm a")

/** "today", "yesterday", "tomorrow" or "Mon 14", for the line under a time. */
function dayWord(ms: number, now: number): string {
  const key = localDayKey(ms)
  if (key === localDayKey(now)) return "today"
  if (key === localDayKey(now - 24 * HOUR_MS)) return "yesterday"
  if (key === localDayKey(now + 24 * HOUR_MS)) return "tomorrow"
  return format(ms, "EEE d")
}

export function FastingDetail({
  fasting,
  more,
  onTime,
}: {
  fasting: FastingState
  /** The full view, opened from the More toggle in the header. */
  more: FeedMoreState
  /** Opens the time sheet. */
  onTime: (request: FastTimeRequest) => void
}) {
  const { view, now } = fasting

  return (
    <>
      <FeedDetailCard accent={FASTING_COLOR}>
        <DetailHeading title={headingOf(view)}>{summaryOf(view)}</DetailHeading>

        <View style={styles.dialRow}>
          <FastDial view={view} now={now} size={DIAL} stroke={RING}>
            <Fade>
              <DialMiddle view={view} />
            </Fade>
          </FastDial>
        </View>

        <Facts view={view} now={now} onTime={onTime} />

        {view.phase === "idle" && (
          <View style={styles.block}>
            <RatioChips fastHours={view.plan.fastHours} onPick={(hours) => void fasting.setRatio(hours)} />
          </View>
        )}

        <Actions fasting={fasting} onTime={onTime} />

        {fasting.error ? (
          <T size={px(11)} c={colors.destructive} style={styles.error} accessibilityLiveRegion="polite">
            {fasting.error}
          </T>
        ) : null}
      </FeedDetailCard>

      {/* Third size: the plan, the week and the fasts behind it. */}
      <FeedMore open={more.open} accent={FASTING_COLOR}>
        <FeedDetailCard accent={FASTING_COLOR}>
          <PlanBlock fasting={fasting} />
          <WeekBlock fasting={fasting} />
          <RecentBlock fasting={fasting} onTime={onTime} />
        </FeedDetailCard>
      </FeedMore>
    </>
  )
}

function headingOf(view: FastingView): string {
  if (view.phase === "fasting") return view.pastGoal ? "Past your goal" : "Fasting"
  if (view.phase === "eating") return "Eating window"
  return "Not fasting"
}

function summaryOf(view: FastingView): ReactNode {
  const ratio = <Strong>{ratioLabel(view.plan.fastHours)}</Strong>
  if (view.phase === "fasting") {
    return view.pastGoal ? (
      <>
        <Strong>{view.fast.goalHours}h</Strong> goal met
      </>
    ) : (
      <>
        {ratio} · opens {clock(view.goalAt)}
      </>
    )
  }
  if (view.phase === "eating") {
    return (
      <>
        {ratio} · closes {clock(view.closesAt)}
      </>
    )
  }
  return <>{ratio} plan</>
}

/** The middle of the dial: what this is, the countdown, and what it counts to. */
function DialMiddle({ view }: { view: FastingView }) {
  const big = rem(1.75)
  if (view.phase === "fasting") {
    return (
      <View style={styles.middle}>
        <T v="hudMicro" c={tint(FASTING_COLOR, 62)}>
          {view.pastGoal ? "Goal reached" : "Fasting"}
        </T>
        {view.pastGoal ? (
          <Countdown since={view.goalAt} prefix="+" size={big} />
        ) : (
          <Countdown to={view.goalAt} size={big} />
        )}
        <T size={px(10)} c={mutedFg(0.75)} numberOfLines={1}>
          {view.pastGoal ? `past your ${view.fast.goalHours}h goal` : "until your window opens"}
        </T>
      </View>
    )
  }
  if (view.phase === "eating") {
    return (
      <View style={styles.middle}>
        <T v="hudMicro" c={tint(EAT_COLOR, 70)}>
          Eating window
        </T>
        <Countdown to={view.closesAt} size={big} />
        <T size={px(10)} c={mutedFg(0.75)} numberOfLines={1}>
          until your next fast
        </T>
      </View>
    )
  }
  return (
    <View style={styles.middle}>
      <T v="hudMicro" c={tint(FASTING_COLOR, 62)}>
        Ready
      </T>
      <T size={big} w="bold" tabular style={{ lineHeight: big * 1.15, letterSpacing: big * -0.02 }}>
        {ratioLabel(view.plan.fastHours)}
      </T>
      <T size={px(10)} c={mutedFg(0.75)} numberOfLines={1}>
        {view.plan.fastHours}h fast · {eatHoursFor(view.plan.fastHours)}h eat
      </T>
    </View>
  )
}

/** When the part under way began and when it turns; the start (or the fast's end) can be moved. */
function Facts({ view, now, onTime }: { view: FastingView; now: number; onTime: (request: FastTimeRequest) => void }) {
  if (view.phase === "fasting") {
    return (
      <View style={styles.facts}>
        <Fact
          index={0}
          label="Started"
          value={clock(view.startedAt)}
          note={dayWord(view.startedAt, now)}
          onPress={() => onTime({ kind: "moveStart", fast: view.fast })}
          actionLabel="Move the start"
        />
        <Fact
          index={1}
          label={view.pastGoal ? "Goal" : "Window opens"}
          value={clock(view.goalAt)}
          note={view.pastGoal ? `${view.fast.goalHours}h, met` : dayWord(view.goalAt, now)}
        />
      </View>
    )
  }
  if (view.phase === "eating") {
    return (
      <View style={styles.facts}>
        <Fact
          index={0}
          label="Fast ended"
          value={clock(view.openedAt)}
          note={formatSpan(fastDurationMs(view.fast, now))}
          onPress={() => onTime({ kind: "edit", fast: view.fast })}
          actionLabel="Change this fast's times"
        />
        <Fact index={1} label="Next fast" value={clock(view.closesAt)} note={dayWord(view.closesAt, now)} />
      </View>
    )
  }
  if (view.last?.endedAt != null) {
    return (
      <View style={styles.facts}>
        <Fact
          index={0}
          label="Last fast"
          value={formatSpan(fastDurationMs(view.last, now))}
          note={`ended ${dayWord(view.last.endedAt, now)}`}
        />
        <Fact index={1} label="If you start now" value={clock(now + view.plan.fastHours * HOUR_MS)} note="your window opens" />
      </View>
    )
  }
  return null
}

function Fact({
  index,
  label,
  value,
  note,
  onPress,
  actionLabel,
}: {
  index: number
  label: string
  value: string
  note: string
  onPress?: () => void
  /** What a tap does, for VoiceOver. */
  actionLabel?: string
}) {
  const body = (
    <>
      <View style={styles.factTop}>
        <T v="hudMicro" numberOfLines={1} style={styles.factLabel}>
          {label}
        </T>
        {onPress ? <Pencil size={sp(3)} color={mutedFg(0.6)} strokeWidth={2} /> : null}
      </View>
      <T v="sm" w="semibold" tabular numberOfLines={1} style={styles.factValue}>
        {value}
      </T>
      <T size={px(10)} c={mutedFg(0.7)} numberOfLines={1}>
        {note}
      </T>
    </>
  )
  return (
    <Rise index={index} step={0.05} span={0.1} style={styles.factSlot}>
      {onPress ? (
        <Press
          onPress={onPress}
          accessibilityLabel={`${label} ${value}, ${note}. ${actionLabel ?? ""}`}
          hitSlop={4}
          style={styles.fact}
        >
          {body}
        </Press>
      ) : (
        <View style={styles.fact} accessible accessibilityLabel={`${label} ${value}, ${note}`}>
          {body}
        </View>
      )}
    </Rise>
  )
}

/** The action that fits where things stand, and the quieter ones beside it. */
function Actions({ fasting, onTime }: { fasting: FastingState; onTime: (request: FastTimeRequest) => void }) {
  const { view } = fasting
  if (fasting.loading || fasting.failed) return null
  if (view.phase === "fasting") {
    return (
      <View style={styles.actions}>
        <FeedOpenButton onPress={() => void fasting.end()} color={FASTING_COLOR} icon={Utensils}>
          {view.pastGoal ? "End fast" : "End fast now"}
        </FeedOpenButton>
      </View>
    )
  }
  if (view.phase === "eating") {
    return (
      <View style={styles.actions}>
        <FeedOpenButton onPress={() => void fasting.start()} color={FASTING_COLOR} icon={Moon}>
          Start next fast now
        </FeedOpenButton>
        <View style={styles.links}>
          <QuietLink onPress={() => onTime({ kind: "startEarlier" })}>Stopped eating earlier?</QuietLink>
          <QuietLink onPress={() => void fasting.resume()}>Still fasting</QuietLink>
        </View>
      </View>
    )
  }
  return (
    <View style={styles.actions}>
      <FeedOpenButton onPress={() => void fasting.start()} color={FASTING_COLOR} icon={Play}>
        Start fast
      </FeedOpenButton>
      <View style={styles.links}>
        <QuietLink onPress={() => onTime({ kind: "startEarlier" })}>Stopped eating earlier?</QuietLink>
      </View>
    </View>
  )
}

function QuietLink({ children, onPress }: { children: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} pressedOpacity={0.6}>
      <T size={px(12)} w="medium" c={tint(FASTING_COLOR, 55)}>
        {children}
      </T>
    </Press>
  )
}

/** One tap per ratio, in a row that scrolls sideways (the detail, before the first fast). */
function RatioChips({ fastHours, onPick }: { fastHours: number; onPick: (hours: number) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
      {FASTING_RATIOS.map((ratio) => {
        const on = ratio.fastHours === fastHours
        return (
          <Press
            key={ratio.fastHours}
            onPress={() => onPick(ratio.fastHours)}
            accessibilityLabel={`${ratioLabel(ratio.fastHours)}, ${ratio.name}`}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.chip, on && styles.chipOn]}
          >
            <T size={px(12)} w="semibold" c={on ? FASTING_TONE.s50 : fg(0.85)} tabular>
              {ratioLabel(ratio.fastHours)}
            </T>
            <T size={px(10)} c={on ? alpha(FASTING_TONE.s100, 0.75) : mutedFg(0.7)}>
              {ratio.name}
            </T>
          </Press>
        )
      })}
    </ScrollView>
  )
}

/* ── The full view ─────────────────────────────────────────────────────── */

/** The ratio: six to pick from, or any whole hour from 10 to 23; and stopping the schedule. */
function PlanBlock({ fasting }: { fasting: FastingState }) {
  const { view, plan } = fasting
  const hours = plan.fastHours
  const custom = !FASTING_RATIOS.some((ratio) => ratio.fastHours === hours)
  const step = (by: number) => {
    const next = clampFastHours(hours + by)
    if (next !== hours) void fasting.setRatio(next)
  }
  return (
    <View>
      <DetailHeading title="Your ratio">
        <Strong>{hours}h</Strong> fast · <Strong>{eatHoursFor(hours)}h</Strong> eat
      </DetailHeading>
      <View style={styles.ratioGrid}>
        {FASTING_RATIOS.map((ratio, index) => {
          const on = ratio.fastHours === hours
          return (
            <Rise key={ratio.fastHours} index={index} step={0.04} span={0.2} style={styles.ratioSlot}>
              <Press
                onPress={() => void fasting.setRatio(ratio.fastHours)}
                accessibilityLabel={`${ratioLabel(ratio.fastHours)}, ${ratio.name}`}
                accessibilityState={{ selected: on }}
                style={[styles.ratio, on && styles.ratioOn]}
              >
                <RatioBar fastHours={ratio.fastHours} on={on} />
                <T size={px(13)} w="bold" c={on ? FASTING_TONE.s50 : fg(0.9)} tabular>
                  {ratioLabel(ratio.fastHours)}
                </T>
                <T size={px(10)} c={on ? alpha(FASTING_TONE.s100, 0.75) : mutedFg(0.7)} numberOfLines={1}>
                  {ratio.name}
                </T>
              </Press>
            </Rise>
          )
        })}
      </View>

      {/* Any whole hour, a step at a time. */}
      <View style={[styles.stepper, custom && styles.stepperOn]}>
        <View style={styles.stepperText}>
          <T size={px(12)} w="semibold" c={custom ? FASTING_TONE.s50 : fg(0.85)}>
            Custom
          </T>
          <T size={px(10)} c={mutedFg(0.7)} numberOfLines={1}>
            {view.phase === "fasting" ? "Moves today's goal too" : "Any split of the day"}
          </T>
        </View>
        <StepButton icon={Minus} label="One hour less fasting" disabled={hours <= MIN_FAST_HOURS} onPress={() => step(-1)} />
        <T size={px(14)} w="bold" tabular style={styles.stepperValue} accessibilityLabel={`${ratioLabel(hours)}`}>
          {ratioLabel(hours)}
        </T>
        <StepButton icon={Plus} label="One hour more fasting" disabled={hours >= MAX_FAST_HOURS} onPress={() => step(1)} />
      </View>

      {(plan.running || view.phase === "fasting") && <StopRow fasting={fasting} />}
    </View>
  )
}

/** The day split as the ratio splits it: the fast's share, then the window's. */
function RatioBar({ fastHours, on }: { fastHours: number; on: boolean }) {
  return (
    <View style={styles.ratioBar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ flex: fastHours, backgroundColor: alpha(FASTING_COLOR, on ? 0.95 : 0.45) }} />
      <View style={{ flex: eatHoursFor(fastHours), backgroundColor: alpha(EAT_COLOR, on ? 0.8 : 0.3) }} />
    </View>
  )
}

function StepButton({
  icon: Icon,
  label,
  disabled,
  onPress,
}: {
  icon: typeof Plus
  label: string
  disabled: boolean
  onPress: () => void
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={[styles.stepButton, disabled && styles.stepDisabled]}
    >
      <Icon size={sp(4)} color={fg(0.85)} strokeWidth={2} />
    </Press>
  )
}

/** Stop the schedule: two taps, since a fast under way ends with it. */
function StopRow({ fasting }: { fasting: FastingState }) {
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) return
    const timer = setTimeout(() => setConfirming(false), STOP_CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [confirming])
  const fastingNow = fasting.view.phase === "fasting"
  return (
    <View style={styles.stopRow}>
      <T size={px(10)} c={mutedFg(0.7)} style={styles.stopNote}>
        {fastingNow ? "Ends this fast now. The next won’t start by itself." : "The next fast won’t start by itself."}
      </T>
      <Press
        onPress={() => {
          if (!confirming) {
            setConfirming(true)
            return
          }
          setConfirming(false)
          void fasting.stop()
        }}
        accessibilityLabel={confirming ? "Confirm: stop fasting" : "Stop fasting"}
        hitSlop={8}
        style={[styles.stopButton, confirming && styles.stopConfirm]}
      >
        <T size={px(12)} w="semibold" c={confirming ? "#fecaca" : fg(0.85)}>
          {confirming ? "Tap again to stop" : "Stop fasting"}
        </T>
      </Press>
    </View>
  )
}

/** The last seven days against the goal, then the streak and the averages. */
function WeekBlock({ fasting }: { fasting: FastingState }) {
  const { fasts, now, plan } = fasting
  const days = fastingDays(fasts, lastDays(now, 7), now).map((day) => ({ date: day.date, value: day.hours }))
  const streak = fastingStreak(fasts, now)
  const summary = fastingSummary(fasts, now)
  const atGoalDays = days.filter((day) => day.value >= plan.fastHours - 1 / 60).length
  return (
    <View style={styles.section}>
      <DetailHeading title="Last 7 days">
        <Strong>{atGoalDays}</Strong> of 7 at {plan.fastHours}h
      </DetailHeading>
      <WeekBars
        days={days}
        goal={plan.fastHours}
        // The heading carries the goal; a label on the line would sit on the bars, which end near it.
        goalLabel=""
        color={FASTING_COLOR}
        deep={FASTING_TONE.deep}
        formatValue={(value) => String(Math.round(value))}
        describe={`Hours fasted on each of the last 7 days against a ${plan.fastHours} hour goal`}
      />
      <View style={styles.stats}>
        <MiniStat
          index={0}
          label="Streak"
          value={streak}
          unit={streak === 1 ? "day" : "days"}
          detail="in a row"
        />
        <MiniStat
          index={1}
          label="7-day avg"
          value={summary.averageHours7 > 0 ? summary.averageHours7.toFixed(1) : "—"}
          unit={summary.averageHours7 > 0 ? "h" : undefined}
          detail={summary.finished7 ? `${summary.atGoal7} of ${summary.finished7} at goal` : "no fasts yet"}
        />
        <MiniStat
          index={2}
          label="Longest"
          value={summary.longestHours > 0 ? summary.longestHours.toFixed(1) : "—"}
          unit={summary.longestHours > 0 ? "h" : undefined}
          detail="last 6 weeks"
        />
      </View>
    </View>
  )
}

/** The finished fasts, newest first: tap one to change its times, the bin to take it back. */
function RecentBlock({ fasting, onTime }: { fasting: FastingState; onTime: (request: FastTimeRequest) => void }) {
  const { removed, markRemoved } = useRemovedIds()
  const now = fasting.now
  const finished = fasting.fasts.filter((fast) => fast.endedAt != null).slice(0, RECENT)
  if (!finished.length) return null
  const longest = Math.max(...finished.map((fast) => fastDurationMs(fast, now)), fasting.plan.fastHours * HOUR_MS)
  return (
    <View style={styles.section}>
      <DetailHeading title="Recent fasts">
        <Strong>{finished.filter((fast) => reachedGoal(fast, now)).length}</Strong> of {finished.length} at goal
      </DetailHeading>
      <View style={styles.rows}>
        {finished.map((fast, index) => {
          const ms = fastDurationMs(fast, now)
          const met = reachedGoal(fast, now)
          const saved = !fast.id.startsWith("pending-") && !fast.id.startsWith("auto-")
          return (
            <Rise key={fast.id} index={index} step={0.05} span={0.3}>
              {/* The gap below each row folds with it, so a removed fast leaves no space behind. */}
              <Collapse open={!removed.has(fast.id)}>
                <View style={styles.rowSlot}>
                  <View style={styles.row}>
                    <Press
                      onPress={() => onTime({ kind: "edit", fast })}
                      disabled={!saved}
                      accessibilityLabel={`${formatSpan(ms)} fast ending ${format(fast.endedAt as number, "EEEE h:mm a")}, ${met ? "at goal" : "short of goal"}. Change its times`}
                      style={styles.rowMain}
                    >
                      <View style={styles.rowSpan}>
                        <T size={px(13)} w="semibold" c={fg(0.92)} tabular numberOfLines={1}>
                          {formatSpan(ms)}
                        </T>
                      </View>
                      {/* Each fast against the longest shown, in its colour once it reached its goal. */}
                      <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <GrowX
                          index={index}
                          step={0.05}
                          span={0.3}
                          style={[styles.fill, { width: `${Math.max((ms / longest) * 100, 6)}%` }]}
                        >
                          {met ? (
                            <Gradient
                              colors={[FASTING_TONE.deep, FASTING_COLOR]}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 0 }}
                              style={absoluteFill}
                            />
                          ) : (
                            <View style={[absoluteFill, { backgroundColor: white(0.22) }]} />
                          )}
                        </GrowX>
                      </View>
                      <T size={px(11)} c={colors.mutedForeground} tabular style={styles.rowDay} numberOfLines={1}>
                        {format(fast.endedAt as number, "EEE d")}
                      </T>
                    </Press>
                    {saved ? (
                      <RemoveEntryButton
                        what={`the ${formatSpan(ms)} fast that ended ${format(fast.endedAt as number, "EEEE")}`}
                        onRemove={async () => {
                          const ok = await fasting.remove(fast.id)
                          if (ok) markRemoved(fast.id)
                          return ok
                        }}
                      />
                    ) : (
                      // Still being saved: nothing to remove yet, but the row keeps its shape.
                      <View style={styles.removeRoom} />
                    )}
                  </View>
                </View>
              </Collapse>
            </Rise>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  dialRow: { alignItems: "center", marginTop: sp(3) },
  middle: { alignItems: "center", gap: sp(0.5), maxWidth: DIAL * 0.62 },
  block: { marginTop: sp(3) },
  facts: { flexDirection: "row", gap: sp(2), marginTop: sp(3) },
  factSlot: { flex: 1, minWidth: 0 },
  fact: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
  },
  factTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(1) },
  factLabel: { flexShrink: 1 },
  factValue: { marginTop: sp(1) },
  actions: { marginTop: sp(3), gap: sp(2.5) },
  links: { flexDirection: "row", justifyContent: "center", gap: sp(5), paddingBottom: sp(0.5) },
  error: { marginTop: sp(2), textAlign: "center" },
  chipScroll: { marginHorizontal: -sp(1) },
  chips: { flexDirection: "row", gap: sp(1.5), paddingHorizontal: sp(1), paddingBottom: sp(0.5) },
  chip: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.04),
    paddingHorizontal: sp(3),
  },
  chipOn: { borderColor: alpha(FASTING_TONE.s300, 0.45), backgroundColor: wash(FASTING_COLOR, 22) },
  ratioGrid: { flexDirection: "row", flexWrap: "wrap", gap: sp(2), marginTop: sp(2.5) },
  ratioSlot: { width: "31%", flexGrow: 1 },
  ratio: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.035),
    paddingHorizontal: sp(2.5),
    paddingTop: sp(2.5),
    paddingBottom: sp(2),
    gap: sp(0.5),
  },
  ratioOn: { borderColor: alpha(FASTING_TONE.s300, 0.5), backgroundColor: wash(FASTING_COLOR, 18) },
  ratioBar: { flexDirection: "row", height: ui(4), borderRadius: 9999, overflow: "hidden", gap: ui(2), marginBottom: sp(1.5) },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    marginTop: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.035),
    paddingVertical: sp(1.5),
    paddingLeft: sp(3),
    paddingRight: sp(1.5),
  },
  stepperOn: { borderColor: alpha(FASTING_TONE.s300, 0.5), backgroundColor: wash(FASTING_COLOR, 18) },
  stepperText: { flex: 1, minWidth: 0 },
  stepperValue: { minWidth: sp(12), textAlign: "center" },
  stepButton: {
    width: sp(9),
    height: sp(9),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.05),
  },
  stepDisabled: { opacity: 0.35 },
  stopRow: { flexDirection: "row", alignItems: "center", gap: sp(3), marginTop: sp(3) },
  stopNote: { flex: 1, minWidth: 0 },
  stopButton: {
    minHeight: sp(9),
    justifyContent: "center",
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.04),
    paddingHorizontal: sp(3.5),
  },
  stopConfirm: { borderColor: alpha("#f87171", 0.4), backgroundColor: alpha("#ef4444", 0.15) },
  section: { marginTop: sp(5) },
  stats: { flexDirection: "row", gap: sp(2), marginTop: sp(3) },
  rows: { marginTop: sp(2), marginBottom: -sp(1) },
  rowSlot: { paddingBottom: sp(1) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingRight: sp(1),
  },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingVertical: sp(2), paddingLeft: sp(3) },
  rowSpan: { width: sp(16) },
  track: { flex: 1, minWidth: 0, height: sp(1.5), borderRadius: 9999, backgroundColor: white(0.05), overflow: "hidden" },
  fill: { height: "100%", borderRadius: 9999, overflow: "hidden" },
  rowDay: { width: sp(12), textAlign: "right" },
  removeRoom: { width: sp(8), height: sp(8) },
})
