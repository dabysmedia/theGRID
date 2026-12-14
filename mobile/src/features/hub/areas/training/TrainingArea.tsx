/**
 * Training: the workout ring and today's plan head the area, the week's (or
 * rotation's) sessions grow out below, and More holds the scheduled workout
 * and the routines. Port of the Training FeedSection in the web app's
 * WeeklyHero.tsx, fed the way HubDashboard.tsx builds `workoutSummary`.
 * Phone-only: the web's third header line (the rotation day, the recovery
 * score) is gone, since the ring and the detail say it, so the name and the
 * cue sit level with the ring's middle.
 *
 * Phone-only: the header has a Start of its own beside More. It starts the
 * day's scheduled workout when there is one and otherwise opens a workout on
 * its routine chooser (see handoff.ts); while a workout is live it is Resume.
 */
import { Play } from "lucide-react-native"
import { StyleSheet, View, useWindowDimensions } from "react-native"

import { useApi } from "~/data/query"
import { useDashboard, type DashboardData } from "~/features/hub/data"
import { FeedAreaTitle, FeedMore, FeedMoreToggle, FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { StatusDot } from "~/features/workouts/active/ui"
import { useLiveWorkout } from "~/features/workouts/liveWorkout"
import { UI_SCALE, alpha, fg, mutedFg, px, radius, rem, sp, tint, wash } from "~/theme"
import { Press } from "~/ui/Press"

import { useWorkoutHandoff } from "./handoff"
import { T } from "./Text"
import { LIME, LIME_300 } from "./palette"
import { TrainingDetail } from "./TrainingDetail"
import { ROUTINES_PATH, TrainingMore } from "./TrainingMore"
import type { TrainingSummary } from "./types"
import { WorkoutGoalRing } from "./WorkoutGoalRing"

/** The web hub's `workoutSummary`, from the dashboard payload (HubDashboard.tsx). */
function summarize(data: DashboardData): TrainingSummary {
  const { cycle, last7, planned, todayValue } = data.workouts
  return {
    periodCount: cycle?.count ?? last7.reduce((sum, value) => sum + value, 0),
    periodGoal: cycle?.goal ?? 3,
    periodMode: cycle?.mode ?? "calendar",
    periodValues: cycle?.values ?? last7,
    periodLabels: cycle?.labels ?? ["M", "T", "W", "T", "F", "S", "S"],
    periodDayIndex: cycle?.dayIndex ?? 6,
    periodDayNumber: cycle?.dayNumber ?? 7,
    periodPhaseLabel: cycle?.phaseLabel ?? "Calendar week",
    todayCount: todayValue,
    plannedToday: planned ?? [],
    recoveryScore: data.recovery.todayValue > 0 ? data.recovery.todayValue : null,
  }
}

/**
 * Below this width (in unscaled points) the Start button is its icon alone, so
 * the area's name and cue keep their room: a 390-402pt phone shows the icon, a
 * Pro Max (scaled down) shows the word. Same breakpoint as HubHeader's.
 */
const START_LABEL_MIN_WIDTH = 430

export function TrainingArea() {
  const { data, ready } = useDashboard()
  const { width, height } = useWindowDimensions()
  const more = useFeedMore()
  const handoff = useWorkoutHandoff()
  const live = useLiveWorkout()
  // Asked for with the area rather than on first open, so the full view does
  // not change height while it grows. TrainingMore reads the same cached response.
  useApi<unknown>(ROUTINES_PATH)

  const summary = summarize(data)
  const count = summary.periodCount
  const goal = summary.periodGoal
  const rotation = summary.periodMode === "rotation"
  const periodLabel = rotation ? "this rotation" : "this week"
  const met = count >= goal
  const primaryPlan = summary.plannedToday[0] ?? null

  const cue = live
    ? live.name?.trim() || "Workout"
    : primaryPlan
      ? primaryPlan.name
      : met
        ? "Goal met"
        : count === 0
          ? "Not yet"
          : `${count}/${goal} ${periodLabel}`
  const cueColor = !ready ? mutedFg(0.5) : live || primaryPlan ? LIME_300 : met ? LIME : fg(0.9)

  // The web app's --hub-protocol-glyph, which eases down on mid-height phones.
  const compact = width < 640 && height <= 880
  const glyph = Math.max(rem(compact ? 3.25 : 3.5), Math.min(height * (compact ? 0.071 : 0.09), rem(4.5)))

  return (
    <FeedSection
      label="Training"
      accent={LIME}
      detail={
        <>
          <TrainingDetail
            values={summary.periodValues}
            labels={summary.periodLabels}
            dayIndex={summary.periodDayIndex}
            count={count}
            goal={goal}
            rotation={rotation}
            planned={summary.plannedToday}
          />
          <FeedMore open={more.open} accent={LIME}>
            <TrainingMore summary={summary} handoff={handoff} />
          </FeedMore>
        </>
      }
    >
      <View style={styles.header}>
        <WorkoutGoalRing count={count} goal={goal} color={LIME} size={glyph} />
        <View style={styles.headerText}>
          <FeedAreaTitle color={LIME}>Training</FeedAreaTitle>
          {/* Before the first response: a dash holds the line, so nothing jumps. */}
          <View
            style={styles.cueRow}
            accessible
            accessibilityLabel={!ready ? "Loading" : live ? `Live: ${cue}` : primaryPlan ? `Planned: ${cue}` : cue}
          >
            {ready && (live || primaryPlan) ? <View style={styles.planPip} /> : null}
            <T v="base" w="semibold" c={cueColor} numberOfLines={1} style={styles.cue}>
              {ready ? cue : "—"}
            </T>
          </View>
        </View>
        <View style={styles.actions}>
          <StartButton
            live={live != null}
            label={width / UI_SCALE >= START_LABEL_MIN_WIDTH}
            disabled={handoff.startingId != null}
            onPress={() => handoff.run({ kind: "start", plannedSessionId: primaryPlan?.id ?? null })}
          />
          <FeedMoreToggle {...more} color={LIME} title="Training" />
        </View>
      </View>
    </FeedSection>
  )
}

/** The header's Start: lime, beside More. Resume (with the live dot) while a workout is live. */
function StartButton({
  live,
  label,
  disabled,
  onPress,
}: {
  live: boolean
  /** Show the word; otherwise the icon alone. */
  label: boolean
  disabled: boolean
  onPress: () => void
}) {
  const text = tint(LIME, 72)
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback="medium"
      hitSlop={6}
      accessibilityLabel={live ? "Resume workout" : "Start workout"}
      style={[styles.start, label ? styles.startLabelled : styles.startIcon]}
    >
      {live ? <StatusDot /> : <Play size={sp(3.5)} color={text} fill={text} strokeWidth={2.2} />}
      {label ? (
        <T size={px(12)} w="semibold" c={text}>
          {live ? "Resume" : "Start"}
        </T>
      ) : null}
    </Press>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  headerText: { flex: 1, minWidth: 0 },
  cueRow: { flexDirection: "row", alignItems: "center", gap: sp(1.5), marginTop: sp(1) },
  planPip: {
    width: sp(1.5),
    height: sp(1.5),
    borderRadius: 9999,
    backgroundColor: LIME,
    boxShadow: "0 0 7px #c4d632",
  },
  cue: { flexShrink: 1, lineHeight: rem(1) * 1.25 },
  actions: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  // As tall as the More tile beside it.
  start: {
    height: sp(9),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: wash(LIME, 55),
    backgroundColor: wash(LIME, 22),
    boxShadow: `0 0 18px ${alpha(LIME, 0.12)}`,
  },
  startLabelled: { paddingLeft: sp(2.5), paddingRight: sp(3) },
  startIcon: { width: sp(9) },
})
