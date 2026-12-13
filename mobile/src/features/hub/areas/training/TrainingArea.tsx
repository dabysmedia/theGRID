/**
 * Training: the workout ring and today's plan head the area, the week's (or
 * rotation's) sessions grow out below, and More / Start holds the scheduled
 * workout and the routines. Port of the Training FeedSection in the web app's
 * WeeklyHero.tsx, fed the way HubDashboard.tsx builds `workoutSummary`.
 */
import { Play } from "lucide-react-native"
import { StyleSheet, View, useWindowDimensions } from "react-native"

import { useApi } from "~/data/query"
import { useDashboard, type DashboardData } from "~/features/hub/data"
import { FeedAreaTitle, FeedMore, FeedMoreToggle, FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, fg, mutedFg, px, rem, sp } from "~/theme"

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

export function TrainingArea() {
  const { data, ready } = useDashboard()
  const { isToday } = useActiveDate()
  const { width, height } = useWindowDimensions()
  const more = useFeedMore()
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

  const cue = primaryPlan
    ? primaryPlan.name
    : met
      ? "Goal met"
      : count === 0
        ? "Not yet"
        : `${count}/${goal} ${periodLabel}`
  const caption = primaryPlan
    ? `${count}/${goal} ${periodLabel}`
    : rotation
      ? `Day ${summary.periodDayNumber} · ${summary.periodPhaseLabel}`
      : summary.recoveryScore != null
        ? `Recovery ${summary.recoveryScore}/10`
        : count === 0
          ? "No sessions yet"
          : `${count} logged`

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
            <TrainingMore summary={summary} />
          </FeedMore>
        </>
      }
    >
      <View style={styles.header}>
        <WorkoutGoalRing count={count} goal={goal} color={LIME} size={glyph} />
        <View style={styles.headerText}>
          <View style={styles.titleRow}>
            <View style={styles.title}>
              <FeedAreaTitle color={LIME}>Training</FeedAreaTitle>
            </View>
            {primaryPlan && (
              <View style={styles.planBadge}>
                <View style={styles.planPip} />
                <T size={px(10)} w="semibold" c={LIME_300} numberOfLines={1}>
                  {isToday ? "Planned today" : "Planned"}
                </T>
              </View>
            )}
          </View>
          {/* Before the first response: a dash holds the line, so nothing jumps. */}
          <T v="base" w="semibold" c={!ready ? mutedFg(0.5) : met ? LIME : fg(0.9)} numberOfLines={2} style={styles.cue}>
            {ready ? cue : "—"}
          </T>
          <T size={px(11)} c={mutedFg(0.75)} tabular numberOfLines={1} style={styles.caption}>
            {ready ? caption : " "}
          </T>
        </View>
        {/* A plan for today: the full view is where it starts. */}
        <FeedMoreToggle
          {...more}
          color={LIME}
          title="Training"
          label={primaryPlan ? "Start" : "More"}
          icon={primaryPlan ? Play : undefined}
        />
      </View>
    </FeedSection>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  headerText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  title: { flexShrink: 1, minWidth: 0 },
  planBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: 9999,
    backgroundColor: alpha(LIME, 0.12),
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
  },
  planPip: {
    width: sp(1.5),
    height: sp(1.5),
    borderRadius: 9999,
    backgroundColor: LIME,
    boxShadow: "0 0 7px #c4d632",
  },
  cue: { marginTop: sp(1), lineHeight: rem(1) * 1.25 },
  caption: { marginTop: sp(1) },
})
