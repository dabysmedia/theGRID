/**
 * The card that grows out of the Weight area: the 30-day trend and the road to
 * the goal (how much is left and when the trend gets there), then, grown in
 * place by the area's More, the trend's change week by week and which days had
 * a weigh-in, and at its foot the way to log a weigh-in (or edit the day's, with
 * a bin beside it to take back one logged by accident). Port of `WeightDetail`
 * in src/components/hub/HubBodyDetails.tsx. Every mark reads the section's
 * scroll progress, so nothing here runs on a timer.
 *
 * Phone-only: the web's road carries five figures (where you are, done, left,
 * start, goal) and its More opens a second, wordy panel (ranges, readouts,
 * trajectory). Here the road says what is left and when, the header already
 * gives today's weight, and More just grows this card. The goal weight is
 * changed from the road's goal end.
 *
 * Native addition: drag across the trend (or rest a finger on it, then drag)
 * to read a day, over the finger, with a tick at each day. It runs on the UI
 * thread (ui/scrub); a plain tap still opens and closes the card.
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { Flag, Pencil, Plus } from "lucide-react-native"
import { useId, useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, { useAnimatedStyle, useDerivedValue } from "react-native-reanimated"
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from "react-native-svg"

import { weightFeedWindow, weightFeedX, weightGoalProgress, weightWeeklyChanges } from "@/lib/hub-body-feed"
import { addDaysToYmd } from "@/lib/steps-day"

import { WEIGHT_COLOR, type WeightFeed } from "~/features/hub/areas/weight/data"
import { dayLabel, signed, trim } from "~/features/hub/areas/weight/format"
import { GoalWeightSheet } from "~/features/hub/areas/weight/LogWeightSheet"
import { barSheen } from "~/features/hub/glass"
import { FeedDetailCard, FeedOpenButton } from "~/features/hub/feed/Feed"
import { DetailHeading, Fade, GrowX, Strong, useGrow, type Stagger } from "~/features/hub/feed/marks"
import { RemoveEntryButton, useRemoveEntry } from "~/features/hub/RemoveEntryButton"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { DashedLine } from "~/ui/DashedLine"
import { Press } from "~/ui/Press"
import { absoluteFill } from "~/ui/layout"
import {
  HideWhileScrubbing,
  ScrubDot,
  ScrubLine,
  ScrubReadout,
  useScrub,
  useScrubIndex,
  useScrubTicks,
} from "~/ui/scrub"
import { T } from "~/ui/Text"

const PLOT_HEIGHT = sp(24)
/** The plot's top margin, where a finger's reading rides over it. */
const READOUT_ROOM = sp(5)
const READOUT_WIDTH = sp(50)
const SCRUB_DOT = sp(2.5)
const WEEKS_HEIGHT = sp(20)
/** Room around the plot inside the wipe, so edge dots and the line's glow are not cut. */
const WIPE_PAD = 12
const AMBER_200 = "#fde68a"
const EMERALD_200 = "#a7f3d0"
const WRONG_WAY = "#fbbf24"
/** The last point and the low marker arrive together, after the line. */
const LATE = { index: 1, step: 0.5, span: 0.5 }

/** Reveals its content left to right as the area arrives (the web's `feed-wipe-x`). */
function WipeX({ width, children }: { width: number; children: ReactNode }) {
  const g = useGrow()
  const clip = useAnimatedStyle(() => ({ width: (width + WIPE_PAD * 2) * g.value }))
  return (
    <Animated.View style={[styles.wipe, clip]} pointerEvents="none">
      <View style={[styles.wipeInner, { width }]}>{children}</View>
    </Animated.View>
  )
}

/** A week's bar, grown away from the zero line. */
function WeekBar({ index, down, style, ...stagger }: Stagger & { index: number; down: boolean; style: StyleProp<ViewStyle> }) {
  const g = useGrow(index, stagger)
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleY: Math.max(0.001, g.value) }] }))
  return <Animated.View style={[{ transformOrigin: down ? "top" : "bottom" }, style, animated]} />
}

/** A label hung on a point of the plot: zero-sized, so its children position themselves around the point. */
function anchor(left: number, top: number): ViewStyle {
  return { position: "absolute", left, top, width: 0, height: 0 }
}

export function WeightDetail({
  weight,
  ready,
  expanded,
  loggedToday,
  dayWeighIn,
  onLog,
}: {
  weight: WeightFeed | null
  /** False while the weight payload is still loading. */
  ready: boolean
  /** The area's More is open: the week by week and the weigh-ins grow in. */
  expanded: boolean
  /** The viewed day already has a weigh-in, so the button edits it. */
  loggedToday: boolean
  /** The viewed day's weigh-in, so one logged by accident can be removed beside its edit button. */
  dayWeighIn?: { id: string; value: number; unit: string } | null
  /** Open the log sheet for the viewed day. */
  onLog: () => void
}) {
  const removeEntry = useRemoveEntry()
  // While the remove confirm shares the foot, the edit button's label shortens to fit beside it.
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const gradientId = "weightFeed" + useId().replace(/[^a-zA-Z0-9]/g, "")
  // The card's inner width: the plot, the road and the grids are all drawn across it.
  const [width, setWidth] = useState(0)
  const [goalOpen, setGoalOpen] = useState(false)
  const goalId = weight?.goalId ?? null

  const view = weightFeedWindow(weight?.points ?? [])
  const unit = weight?.unit ?? "lbs"
  /** "lbs" → "lb" for per-week rates. */
  const unitSingular = unit.replace(/s$/, "")
  const analytics = weight?.analytics ?? null
  const target = weight?.target ?? null
  const start = weight?.startValue ?? null
  const current = view.last
  const progress = weightGoalProgress({ start, current, target })
  const rate = analytics?.primaryRate ?? null
  const projection = analytics?.projection ?? null
  const hasChart = view.points.length > 1 && view.low != null && view.high != null

  // Chart geometry: fractions of the plot, turned into points once its width is known.
  const low = view.low ?? 0
  const high = view.high ?? 1
  const pad = Math.max(0.6, (high - low) * 0.2)
  // Extra room under the lowest point for its "low" label.
  const floor = low - pad * 2.2
  const ceiling = high + pad
  const xFraction = (date: string) => weightFeedX(view, date)
  const x = (date: string) => xFraction(date) * width
  const y = (value: number) => (1 - (value - floor) / (ceiling - floor)) * PLOT_HEIGHT
  let line = ""
  for (const [index, point] of view.points.entries()) {
    line += `${index ? " L" : "M"}${x(point.date).toFixed(2)},${y(point.average).toFixed(2)}`
  }
  const lastPoint = view.points[view.points.length - 1]
  const area = hasChart
    ? `${line} L${x(lastPoint.date).toFixed(2)},${PLOT_HEIGHT} L${x(view.points[0].date).toFixed(2)},${PLOT_HEIGHT} Z`
    : ""
  const goalOnChart = target != null && target > floor && target < ceiling
  const middle = hasChart ? view.points[Math.floor(view.points.length / 2)].date : ""
  // The lowest weigh-in in the window (the latest, on a tie), named on the chart.
  const lowIn = view.points.reduce<(typeof view.points)[number] | null>(
    (best, point) => (point.raw != null && (best?.raw == null || point.raw <= best.raw) ? point : best),
    null,
  )
  const weeks = weightWeeklyChanges(weight?.points ?? [], 4)
  const weekChanges = weeks.filter((week) => week.change != null).map((week) => week.change as number)
  const biggestWeek = Math.max(...weekChanges.map(Math.abs), 0.1)
  const weeksGoUp = weekChanges.some((change) => change > 0)
  const weeksGoDown = weekChanges.some((change) => change < 0)
  // Where zero sits in the weekly chart: the middle when weeks go both ways, else near the side they leave from.
  const zero = weeksGoUp && weeksGoDown ? 50 : weeksGoUp ? 78 : 22
  const reach = weeksGoUp && weeksGoDown ? 30 : 52
  /** Which way the goal lies: -1 losing, 1 gaining, 0 no goal. */
  const goalWay = target != null && current != null ? Math.sign(target - current) : 0
  const logged = new Set(view.points.filter((point) => point.raw != null).map((point) => point.date))

  const remaining =
    progress?.remaining ?? (target != null && current != null ? Math.round(Math.abs(current - target) * 10) / 10 : null)
  let goalDetail = "no goal set"
  if (progress?.reached) goalDetail = "goal reached"
  else if (target != null) {
    if (projection?.etaDate) {
      const eta = parseDayKey(projection.etaDate)
      // Within the year ahead the day is worth showing; further out, the month and year.
      const today = parseDayKey(analytics?.today ?? view.to)
      const soon = eta.getTime() - today.getTime() < 330 * 86_400_000
      goalDetail = `by ${format(eta, soon ? "MMM d" : "MMM yyyy")}`
    } else if (projection?.blockedReason === "wrong-direction") goalDetail = "moving away"
    else if (projection?.blockedReason === "flat") goalDetail = "holding steady"
    else goalDetail = `goal ${trim(target)}`
  }

  const drawn = hasChart && width > 0

  // Scrubbing the trend: the day nearest the finger, its trend weight and any weigh-in that day.
  const scrub = useScrub(0, width, { enabled: drawn })
  const scrubXs = view.points.map((point) => x(point.date))
  const scrubYs = view.points.map((point) => y(point.average))
  const scrubTexts = view.points.map(
    (point) =>
      `${dayLabel(point.date)}  ·  ${trim(point.average)} ${unit}${point.raw != null ? `  ·  weighed ${trim(point.raw)}` : ""}`,
  )
  const picked = useScrubIndex(scrub, scrubXs)
  useScrubTicks(scrub, picked)
  const scrubText = useDerivedValue(() => (picked.value < 0 ? "" : (scrubTexts[picked.value] ?? "")))

  return (
    <FeedDetailCard accent={WEIGHT_COLOR}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        <DetailHeading title="Last 30 days">
          {view.change != null ? (
            <>
              <Strong>{signed(view.change)}</Strong> {unit} on trend
            </>
          ) : null}
        </DetailHeading>

        {hasChart ? (
          <>
            <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
              <View
                style={styles.plot}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`Weight trend over the last 30 days: from ${trim(view.first ?? 0)} to ${trim(current ?? 0)} ${unit}, with ${view.weighIns} weigh-ins. Drag across to read a day.`}
              >
                {drawn && (
                  <>
                    <WipeX width={width}>
                      <Svg width={width} height={PLOT_HEIGHT} style={styles.overflow}>
                        <Defs>
                          <SvgGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                            <Stop offset="0" stopColor={WEIGHT_COLOR} stopOpacity={0.3} />
                            <Stop offset="1" stopColor={WEIGHT_COLOR} stopOpacity={0} />
                          </SvgGradient>
                        </Defs>
                        <Path d={area} fill={`url(#${gradientId})`} />
                        <Path
                          d={line}
                          fill="none"
                          stroke={WEIGHT_COLOR}
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {/* Each weigh-in, around the smoothed line. */}
                        {view.points.map((point) =>
                          point.raw == null ? null : (
                            <Circle key={point.date} cx={x(point.date)} cy={y(point.raw)} r={sp(0.75)} fill={white(0.4)} />
                          ),
                        )}
                      </Svg>
                    </WipeX>

                    {/* The low and the latest make way for a finger's reading. */}
                    {lowIn?.raw != null && (
                      <HideWhileScrubbing scrub={scrub} style={styles.layer}>
                        <Fade {...LATE} style={anchor(x(lowIn.date), y(lowIn.raw))}>
                          <View style={styles.lowDot} />
                          <View style={[styles.lowLabel, xFraction(lowIn.date) > 0.7 ? styles.labelLeftOf : styles.labelRightOf]}>
                            <T size={px(10)} w="semibold" tabular numberOfLines={1}>
                              {trim(lowIn.raw)}{" "}
                              <T size={px(10)} w="medium" c={colors.mutedForeground}>
                                low
                              </T>
                            </T>
                          </View>
                        </Fade>
                      </HideWhileScrubbing>
                    )}

                    {goalOnChart && target != null && (
                      <Fade style={[styles.goalLine, { top: y(target) }]}>
                        <DashedLine color={alpha(colors.amber, 0.9)} thickness={1.5} />
                        <T size={px(8)} w="semibold" c={alpha(colors.amber, 0.85)} style={styles.goalLabel}>
                          GOAL {trim(target)}
                        </T>
                      </Fade>
                    )}

                    <HideWhileScrubbing scrub={scrub} style={styles.layer}>
                      <Fade {...LATE} style={anchor(x(lastPoint.date), y(lastPoint.average))}>
                        <View style={styles.lastDot} />
                        <View style={[styles.lastLabel, styles.labelLeftOf]}>
                          <View style={styles.lastLabelPill}>
                            <T size={px(10)} w="semibold" tabular numberOfLines={1}>
                              {trim(lastPoint.average)}
                            </T>
                          </View>
                        </View>
                      </Fade>
                    </HideWhileScrubbing>
                  </>
                )}
                <ScrubLine scrub={scrub} color={white(0.45)} />
                <ScrubDot scrub={scrub} index={picked} xs={scrubXs} ys={scrubYs} size={SCRUB_DOT} style={styles.scrubDot} />
                <View pointerEvents="none" style={styles.readoutRoom}>
                  <ScrubReadout scrub={scrub} text={scrubText} width={READOUT_WIDTH} right={width} style={styles.readoutText} />
                </View>
              </View>
            </GestureDetector>
            <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <AxisLabel>{dayLabel(view.from)}</AxisLabel>
              <AxisLabel>{dayLabel(middle)}</AxisLabel>
              <AxisLabel>{dayLabel(view.to)}</AxisLabel>
            </View>
          </>
        ) : (
          <View style={styles.emptyNote}>
            <T size={px(11)} c={colors.mutedForeground} style={styles.emptyText}>
              {!ready
                ? "Loading weight…"
                : view.points.length
                  ? "Log a few more weigh-ins to see your trend here."
                  : "No weigh-ins yet. Log your weight above to start the trend."}
            </T>
          </View>
        )}

        {/* The road from the starting weight to the goal: where the trend is on it, what is behind and what is left. */}
        {progress && start != null && target != null && current != null && (
          <View style={styles.block}>
            <DetailHeading title="Road to goal">
              {progress.reached ? (
                <Strong color={EMERALD_200}>Goal reached</Strong>
              ) : (
                <>
                  <Strong>{trim(remaining ?? 0)}</Strong> {unit} to go
                  {goalDetail.startsWith("by ") ? (
                    <>
                      {" · "}
                      <Strong color={alpha(AMBER_200, 0.95)}>{goalDetail}</Strong>
                    </>
                  ) : goalDetail === "moving away" || goalDetail === "holding steady" ? (
                    ` · ${goalDetail}`
                  ) : null}
                </>
              )}
            </DetailHeading>
            <View
              style={styles.road}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${trim(current)} ${unit} now: ${trim(Math.abs(current - start))} ${unit} from the start of ${trim(start)}, ${trim(remaining ?? 0)} ${unit} left to the goal of ${trim(target)}`}
            >
              <GrowX style={[styles.roadFill, { width: `${progress.fraction * 100}%` }]}>
                <LinearGradient
                  colors={[wash(WEIGHT_COLOR, 35), WEIGHT_COLOR]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.roadGradient}
                />
              </GrowX>
              <Fade style={[styles.roadKnob, { left: `${progress.fraction * 100}%` }]} />
              {!progress.reached && <Flag size={sp(3.5)} color={colors.amber} strokeWidth={2} style={styles.roadFlag} />}
            </View>
            <View style={styles.roadEnds}>
              <T size={px(10)} c={mutedFg(0.7)} tabular importantForAccessibility="no" accessibilityElementsHidden>
                Start {trim(start)}
              </T>
              {/* The goal end changes the goal weight. */}
              <Press
                onPress={() => setGoalOpen(true)}
                disabled={goalId == null}
                accessibilityLabel={`Goal ${trim(target)} ${unit}. Change goal weight`}
                hitSlop={{ top: 10, bottom: 10, left: 8, right: 4 }}
                pressedOpacity={0.6}
                style={styles.goalEnd}
              >
                <T size={px(10)} c={mutedFg(0.7)} tabular>
                  Goal{" "}
                  <T size={px(10)} w="semibold" c={alpha(AMBER_200, 0.9)} tabular>
                    {trim(target)}
                  </T>
                </T>
                {goalId != null && <Pencil size={sp(2.5)} color={mutedFg(0.5)} strokeWidth={2} />}
              </Press>
            </View>
          </View>
        )}
        {ready && target == null && goalId != null && (
          <Press onPress={() => setGoalOpen(true)} pressedOpacity={0.6} style={[styles.block, styles.setGoal]}>
            <Flag size={sp(3.5)} color={colors.amber} strokeWidth={2} />
            <T size={px(11)} c={mutedFg(0.75)}>
              Set a goal weight
            </T>
          </Press>
        )}

        {/* Grown in place by the area's More. */}
        <Collapse open={expanded}>

        {/* The trend's change week by week: which way each went, and by how much. */}
        {weekChanges.length > 1 && (
          <View style={styles.block}>
            <DetailHeading title="Week by week">
              {rate ? (
                <>
                  avg <Strong>{signed(rate.lbPerWeek)}</Strong> {unitSingular}/wk
                </>
              ) : null}
            </DetailHeading>
            <View
              style={styles.weeks}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Trend change by week, oldest first: ${weeks
                .map((week) => (week.change == null ? "no data" : `${signed(week.change)} ${unit}`))
                .join(", ")}`}
            >
              <View style={[styles.zeroLine, { top: (zero / 100) * WEEKS_HEIGHT }]} />
              <View style={styles.weekColumns}>
                {weeks.map((week, index) => {
                  if (week.change == null) return <View key={week.to} style={styles.weekColumn} />
                  const size = Math.max((Math.abs(week.change) / biggestWeek) * reach, 2)
                  const down = week.change < 0
                  const good = goalWay === 0 || week.change === 0 ? null : Math.sign(week.change) === goalWay
                  const color = good === false ? WRONG_WAY : WEIGHT_COLOR
                  const latest = index === weeks.length - 1
                  const barHeight = (size / 100) * WEEKS_HEIGHT
                  const zeroTop = (zero / 100) * WEEKS_HEIGHT
                  return (
                    <View key={week.to} style={styles.weekColumn}>
                      <WeekBar
                        index={index}
                        step={0.1}
                        span={0.3}
                        down={down}
                        style={[
                          styles.weekBar,
                          down ? styles.weekBarDown : styles.weekBarUp,
                          {
                            top: down ? zeroTop : zeroTop - barHeight,
                            height: barHeight,
                            backgroundColor: latest ? color : wash(color, 45),
                          },
                          latest && { boxShadow: `0 0 12px ${wash(color, 45)}` },
                        ]}
                      />
                      <Fade
                        index={index}
                        step={0.1}
                        span={0.3}
                        style={[
                          styles.weekValue,
                          down ? { top: zeroTop + barHeight + 2 } : { bottom: WEEKS_HEIGHT - zeroTop + barHeight + 2 },
                        ]}
                      >
                        <T size={px(10)} w="semibold" c={latest ? colors.foreground : colors.mutedForeground} tabular>
                          {week.change === 0 ? "0" : `${week.change > 0 ? "+" : "−"}${Math.abs(week.change).toFixed(1)}`}
                        </T>
                      </Fade>
                    </View>
                  )
                })}
              </View>
            </View>
            <View style={styles.weekLabels} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              {weeks.map((week, index) => {
                const latest = index === weeks.length - 1
                return (
                  <T
                    key={week.to}
                    size={px(9)}
                    w={latest ? "semibold" : "regular"}
                    c={latest ? colors.foreground : mutedFg(0.65)}
                    tabular
                    numberOfLines={1}
                    style={styles.weekLabel}
                  >
                    {latest ? "This week" : dayLabel(week.from)}
                  </T>
                )
              })}
            </View>
          </View>
        )}

        {/* One cell per day of the window: filled where there was a weigh-in. */}
        {hasChart && (
          <View style={styles.block}>
            <DetailHeading title="Weigh-ins">
              <Strong>{view.weighIns}</Strong> of {view.days} days
            </DetailHeading>
            <View
              style={styles.days}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Weighed in on ${view.weighIns} of the last ${view.days} days`}
            >
              {Array.from({ length: view.days }, (_, index) => {
                const day = addDaysToYmd(view.from, index)
                const on = logged.has(day)
                return (
                  <Fade
                    key={day}
                    index={index}
                    step={0.015}
                    span={0.45}
                    style={[
                      styles.day,
                      { backgroundColor: on ? wash(WEIGHT_COLOR, index === view.days - 1 ? 100 : 60) : white(0.06) },
                    ]}
                  />
                )
              })}
            </View>
            <View style={styles.daysAxis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <AxisLabel>{dayLabel(view.from)}</AxisLabel>
              <AxisLabel>{dayLabel(view.to)}</AxisLabel>
            </View>
          </View>
        )}
        </Collapse>

        {/* Beside the edit, a weigh-in logged by accident can be taken back (the bin, then "Remove"). */}
        <View style={[styles.block, styles.foot]}>
          <View style={styles.footAction}>
            <FeedOpenButton onPress={onLog} color={WEIGHT_COLOR} icon={loggedToday ? Pencil : Plus}>
              {loggedToday ? (confirmingRemove ? "Edit" : "Edit this weigh-in") : "Log weight"}
            </FeedOpenButton>
          </View>
          {loggedToday && dayWeighIn ? (
            <RemoveEntryButton
              key={dayWeighIn.id}
              what={`the weigh-in of ${trim(dayWeighIn.value)} ${dayWeighIn.unit}`}
              onRemove={() => removeEntry(`/api/weight?id=${encodeURIComponent(dayWeighIn.id)}`)}
              onConfirmingChange={setConfirmingRemove}
            />
          ) : null}
        </View>
      </View>

      <GoalWeightSheet open={goalOpen} onClose={() => setGoalOpen(false)} goalId={goalId} target={target} unit={unit} />
    </FeedDetailCard>
  )
}

function AxisLabel({ children }: { children: ReactNode }) {
  return (
    <T size={px(9)} c={mutedFg(0.6)} tabular>
      {children}
    </T>
  )
}

const LABEL_WIDTH = 120

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: READOUT_ROOM },
  layer: { ...absoluteFill },
  scrubDot: { backgroundColor: WEIGHT_COLOR, borderWidth: 2, borderColor: colors.background },
  readoutRoom: { position: "absolute", left: 0, right: 0, top: -READOUT_ROOM, height: READOUT_ROOM },
  readoutText: { fontSize: px(12) },
  overflow: { overflow: "visible" },
  wipe: { position: "absolute", left: -WIPE_PAD, top: -WIPE_PAD, bottom: -WIPE_PAD, overflow: "hidden" },
  wipeInner: { position: "absolute", left: WIPE_PAD, top: WIPE_PAD, bottom: WIPE_PAD },
  lowDot: {
    position: "absolute",
    left: -sp(1),
    top: -sp(1),
    width: sp(2),
    height: sp(2),
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: WEIGHT_COLOR,
    backgroundColor: colors.background,
  },
  lowLabel: { position: "absolute", top: sp(1), width: LABEL_WIDTH },
  // Explicit widths: a label inside a zero-sized anchor would otherwise wrap to nothing.
  labelRightOf: { left: sp(1.5), alignItems: "flex-start" },
  labelLeftOf: { right: sp(1.5), alignItems: "flex-end" },
  goalLine: { position: "absolute", left: 0, right: 0, height: 1 },
  goalLabel: { position: "absolute", top: -sp(3), left: 0, letterSpacing: px(8) * 0.14 },
  lastDot: {
    position: "absolute",
    left: -sp(1),
    top: -sp(1),
    width: sp(2),
    height: sp(2),
    borderRadius: 9999,
    backgroundColor: WEIGHT_COLOR,
    boxShadow: `0 0 10px ${WEIGHT_COLOR}`,
  },
  lastLabel: { position: "absolute", top: -sp(5), width: LABEL_WIDTH },
  lastLabelPill: { borderRadius: rem(0.25), backgroundColor: alpha(colors.background, 0.7), paddingHorizontal: sp(1) },
  axis: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1.5) },
  emptyNote: {
    marginTop: sp(3),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingHorizontal: sp(3),
    paddingVertical: sp(4),
  },
  emptyText: { textAlign: "center", lineHeight: px(11) * 1.625 },
  block: { marginTop: sp(5) },
  foot: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  footAction: { flex: 1, minWidth: 0 },
  road: { height: sp(2), marginTop: sp(6), borderRadius: 9999, backgroundColor: white(0.07) },
  roadFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 9999,
    boxShadow: `0 0 10px ${wash(WEIGHT_COLOR, 45)}`,
  },
  roadGradient: { ...absoluteFill, borderRadius: 9999 },
  roadKnob: {
    position: "absolute",
    top: sp(1) - sp(3.5) / 2,
    marginLeft: -sp(3.5) / 2,
    width: sp(3.5),
    height: sp(3.5),
    borderRadius: 9999,
    borderWidth: 3,
    borderColor: WEIGHT_COLOR,
    backgroundColor: colors.white,
  },
  roadFlag: { position: "absolute", right: 0, top: -sp(1) - sp(3.5) },
  roadEnds: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2), marginTop: sp(2) },
  goalEnd: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  setGoal: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  weeks: { height: WEEKS_HEIGHT, marginTop: sp(2) },
  zeroLine: { position: "absolute", left: 0, right: 0, borderTopWidth: 1, borderTopColor: white(0.15) },
  weekColumns: { ...absoluteFill, flexDirection: "row", gap: sp(2) },
  weekColumn: { flex: 1, height: "100%", alignItems: "center" },
  weekBar: { ...barSheen, position: "absolute", width: "100%", maxWidth: sp(10) },
  weekBarDown: { borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md },
  weekBarUp: { borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  weekValue: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  weekLabels: { flexDirection: "row", gap: sp(2), marginTop: sp(1) },
  weekLabel: { flex: 1, textAlign: "center" },
  days: { flexDirection: "row", gap: 3, marginTop: sp(2.5) },
  day: { flex: 1, height: sp(3), borderRadius: 3 },
  daysAxis: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1) },
})
