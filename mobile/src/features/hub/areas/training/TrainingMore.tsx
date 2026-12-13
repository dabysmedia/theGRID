/**
 * Training's full view, grown in place by More / Start in the area's header:
 * today's scheduled workout (or the last-session cue and a free start), then
 * the routines. Port of `HubWorkoutsExpand` (with `hideHero`) in the web app's
 * src/components/hub/HubExpandPanels.tsx.
 *
 * The buttons here lead to the Workouts screen, the way the web hub's do (see
 * handoff.ts). A start that fails shows its error with a fade (phone-only).
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { Dumbbell, Play } from "lucide-react-native"
import { useId, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { findTemplateForPlannedWorkout } from "@/lib/workouts/planned-workout-match"
import { parseRoutineExercises, routinePreview, routineSetCount } from "@/lib/workouts/routine-browse"
import { TRAINING_STYLE_DEFINITIONS, normalizeTrainingStyle } from "@/lib/workouts/training-style"

import { useApi } from "~/data/query"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { enter, exit } from "~/ui/motion"

import { useWorkoutHandoff } from "./handoff"
import { T } from "./Text"
import { LIME, LIME_100, LIME_200, LIME_300, capsLabel } from "./palette"
import { CapsButton, Enter, coverImageUri } from "./parts"
import { RoutinesSection } from "./RoutinesSection"
import type { PlannedWorkout, RoutineTemplate, TrainingSummary } from "./types"

/** Where the routines come from. The area asks ahead of time, so the full view opens already filled. */
export const ROUTINES_PATH = "/api/workout-templates"

/** The page colour under a scheduled workout's cover image (`#121509`). */
const COVER_SHADE = "#121509"

export function TrainingMore({ summary }: { summary: TrainingSummary }) {
  const user = useUser()
  const { isToday } = useActiveDate()
  const glowId = "trainingGlow" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const handoff = useWorkoutHandoff()

  const templatesQuery = useApi<RoutineTemplate[]>(ROUTINES_PATH)
  const templates = Array.isArray(templatesQuery.data) ? templatesQuery.data : []
  const templatesStatus = templatesQuery.data != null ? "ready" : templatesQuery.error ? "error" : "loading"

  const { plannedToday, periodValues, periodDayIndex, periodMode, todayCount } = summary
  const primaryPlan = plannedToday[0] ?? null
  const trainingStyle = normalizeTrainingStyle(user.trainingStyle)
  const styleDefinition = TRAINING_STYLE_DEFINITIONS[trainingStyle]

  const valuesThroughToday = periodValues.slice(0, Math.min(periodValues.length, periodDayIndex + 1))
  const lastSessionIdx = [...valuesThroughToday].reverse().findIndex((v) => v > 0)
  const daysSinceLast = lastSessionIdx < 0 ? null : lastSessionIdx

  const periodNoun = periodMode === "rotation" ? "rotation" : "week"
  let lastCue = `No sessions this ${periodNoun}`
  if (daysSinceLast === 0) lastCue = "Trained today"
  else if (daysSinceLast === 1) lastCue = "Last session yesterday"
  else if (daysSinceLast != null) lastCue = `Last session ${daysSinceLast}d ago`

  const primaryPlanTemplate = primaryPlan ? findTemplateForPlannedWorkout(primaryPlan, templates) : null

  return (
    <View>
      {/* The faint lime glow the full view sits in. */}
      <Svg style={styles.glow} pointerEvents="none">
        <Defs>
          <RadialGradient id={glowId} cx="0.5" cy="0.35" rx="0.7" ry="0.42" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={LIME} stopOpacity={0.065} />
            <Stop offset="0.44" stopColor={LIME} stopOpacity={0.016} />
            <Stop offset="0.7" stopColor={LIME} stopOpacity={0.005} />
            <Stop offset="0.92" stopColor={LIME} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
      </Svg>

      <Enter style={styles.stats}>
        {primaryPlan ? (
          <ScheduledWorkout
            plan={primaryPlan}
            moreScheduled={plannedToday.length - 1}
            coverImageUrl={primaryPlanTemplate?.coverImageUrl}
            workingSetTarget={styleDefinition.workingSetTarget}
            starting={handoff.startingId === `planned:${primaryPlan.id}`}
            disabled={handoff.startingId != null}
            error={handoff.plannedStartError}
            onStart={() => handoff.run({ kind: "start-planned", sessionId: primaryPlan.id })}
          />
        ) : (
          <>
            <View style={styles.cue}>
              <View style={styles.cueIcon}>
                <Dumbbell size={sp(5)} color={alpha(LIME, 0.65)} strokeWidth={2} />
              </View>
              <View style={styles.cueText}>
                <T size={px(13)} w="semibold" c={fg(0.9)} numberOfLines={1}>
                  {lastCue}
                </T>
                <T size={px(11)} c={mutedFg(0.55)} style={styles.cueDetail}>
                  {todayCount > 0
                    ? `${todayCount} session${todayCount === 1 ? "" : "s"} logged today`
                    : "No workout scheduled for today"}
                </T>
              </View>
            </View>

            <View style={styles.free}>
              <LinearGradient
                colors={[alpha(LIME, 0.045), alpha(LIME, 0.012), alpha(LIME, 0)]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.freeWash}
              />
              <View>
                <T v="lg" w="semibold" c={fg(0.95)} style={styles.freeTitle} accessibilityRole="header">
                  Start training
                </T>
                <T size={px(10)} c={mutedFg(0.6)} style={styles.freeBody}>
                  {trainingStyle === "classic"
                    ? "Start a focused session with clear working-set guidance."
                    : "Get a recommendation or build the session as you go."}
                </T>
              </View>
              <CapsButton
                icon={Play}
                disabled={handoff.startingId != null}
                onPress={() => handoff.run({ kind: "start-free" })}
                accessibilityLabel="Start training"
                style={styles.freeButton}
              >
                Start
              </CapsButton>
            </View>
          </>
        )}
      </Enter>

      <Enter delay={150} style={styles.routines}>
        <RoutinesSection
          templates={templates}
          status={templatesStatus}
          onRetry={() => void templatesQuery.refetch()}
          plannedToday={plannedToday}
          primaryPlan={primaryPlan}
          primaryPlanTemplateId={primaryPlanTemplate?.id ?? null}
          onAction={handoff.run}
          startingId={handoff.startingId}
          modeLabel={styleDefinition.label}
          workingSetTarget={styleDefinition.workingSetTarget ?? null}
          isToday={isToday}
        />
      </Enter>
    </View>
  )
}

/** The card for the session scheduled on the viewed day, with its start button. */
function ScheduledWorkout({
  plan,
  moreScheduled,
  coverImageUrl,
  workingSetTarget,
  starting,
  disabled,
  error,
  onStart,
}: {
  plan: PlannedWorkout
  /** Other sessions scheduled the same day. */
  moreScheduled: number
  coverImageUrl?: string | null
  workingSetTarget: number | null
  /** This session is being made live. */
  starting: boolean
  /** Any start is in flight. */
  disabled: boolean
  /** Why the last attempt to start it failed. */
  error: string | null
  onStart: () => void
}) {
  const exercises = parseRoutineExercises(plan.exercises)
  const setCount =
    workingSetTarget != null
      ? exercises.length * workingSetTarget
      : exercises.reduce((sum, exercise) => sum + routineSetCount(exercise), 0)
  const cover = coverImageUri(coverImageUrl)

  return (
    <View style={styles.scheduled}>
      <LinearGradient
        colors={[alpha(LIME, 0.085), alpha(LIME, 0.022), white(0.012)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.fill}
      />
      {cover ? (
        <>
          <Image source={{ uri: cover }} style={styles.scheduledCover} contentFit="cover" accessible={false} />
          <LinearGradient
            colors={[COVER_SHADE, alpha(COVER_SHADE, 0.9), alpha(COVER_SHADE, 0.35)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.fill}
          />
        </>
      ) : (
        <View style={styles.scheduledMark}>
          <Dumbbell size={sp(20)} color={alpha(LIME_300, 0.1)} strokeWidth={1.25} />
        </View>
      )}

      <View style={styles.scheduledBody}>
        <View style={styles.scheduledTop}>
          <View style={styles.scheduledEyebrow}>
            <View style={styles.scheduledPip} />
            <T size={px(9)} w="semibold" c={alpha(LIME_200, 0.8)} style={capsLabel(px(9), 0.15)}>
              Today’s training
            </T>
          </View>
          <View style={styles.scheduledBadge}>
            <T size={px(8)} w="semibold" c={alpha(LIME_200, 0.75)} style={capsLabel(px(8), 0.12)}>
              Scheduled
            </T>
          </View>
        </View>

        <T v="2xl" c={colors.foreground} numberOfLines={2} style={styles.scheduledName} accessibilityRole="header">
          {plan.name}
        </T>
        <T size={px(11)} c={mutedFg(0.65)} numberOfLines={2} style={styles.scheduledPreview}>
          {routinePreview(exercises)}
        </T>

        <View style={styles.scheduledFacts} accessibilityLabel="Scheduled workout summary">
          <Fact>
            {exercises.length} movement{exercises.length === 1 ? "" : "s"}
          </Fact>
          <Fact>
            {setCount} working set{setCount === 1 ? "" : "s"}
          </Fact>
          {moreScheduled > 0 ? <Fact>+{moreScheduled} more scheduled</Fact> : null}
        </View>

        <View style={styles.scheduledAction}>
          <CapsButton
            icon={Play}
            height={sp(11)}
            textSize={px(11)}
            textColor={LIME_100}
            disabled={disabled}
            onPress={onStart}
            style={styles.scheduledButton}
          >
            {starting ? "Starting…" : "Start scheduled workout"}
          </CapsButton>
          {error ? (
            <Animated.View entering={enter.fade} exiting={exit.fade}>
              <T size={px(11)} c={colors.destructive} accessibilityRole="alert" style={styles.scheduledError}>
                {error}
              </T>
            </Animated.View>
          ) : null}
        </View>
      </View>
    </View>
  )
}

function Fact({ children }: { children: ReactNode }) {
  return (
    <View style={styles.fact}>
      <T size={px(9)} c={mutedFg(0.7)} tabular>
        {children}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill },
  glow: { position: "absolute", left: 0, right: 0, top: -sp(3), height: rem(25) },
  stats: { gap: sp(2.5), paddingBottom: sp(4) },

  cue: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: white(0.06),
    paddingHorizontal: sp(1),
    paddingVertical: sp(3.5),
  },
  cueIcon: { width: sp(9), height: sp(9), alignItems: "center", justifyContent: "center" },
  cueText: { flex: 1, minWidth: 0 },
  cueDetail: { marginTop: sp(0.5), lineHeight: px(11) * 1.375 },

  free: {
    minHeight: rem(5.75),
    gap: sp(3),
    borderTopWidth: 1,
    borderTopColor: alpha(LIME, 0.1),
    paddingVertical: sp(4),
  },
  freeWash: { ...absoluteFill },
  freeTitle: { letterSpacing: rem(1.125) * -0.025 },
  freeBody: { marginTop: sp(1), lineHeight: px(10) * 1.625 },
  freeButton: { paddingHorizontal: sp(5), borderColor: alpha(LIME_300, 0.25), backgroundColor: alpha(LIME, 0.1) },

  scheduled: {
    minHeight: rem(11.5),
    overflow: "hidden",
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.18),
    padding: sp(4),
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.035), 0 18px 48px rgba(0, 0, 0, 0.13)",
  },
  scheduledCover: { position: "absolute", top: 0, bottom: 0, right: 0, width: "48%", opacity: 0.35 },
  scheduledMark: {
    position: "absolute",
    right: 0,
    top: -sp(12),
    width: sp(44),
    height: sp(44),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.1),
    backgroundColor: alpha(LIME, 0.035),
    alignItems: "center",
    justifyContent: "center",
  },
  scheduledBody: { minHeight: rem(9.5), flexGrow: 1 },
  scheduledTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: sp(2) },
  scheduledEyebrow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  scheduledPip: {
    width: sp(1.5),
    height: sp(1.5),
    borderRadius: 9999,
    backgroundColor: LIME_300,
    boxShadow: "0 0 9px #c4d632",
  },
  scheduledBadge: {
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: alpha(LIME_300, 0.25),
    backgroundColor: alpha(LIME, 0.1),
    paddingHorizontal: sp(2),
    paddingVertical: sp(1),
  },
  scheduledName: { marginTop: sp(3), lineHeight: rem(1.5) * 1.05, letterSpacing: rem(1.5) * -0.025 },
  scheduledPreview: { marginTop: sp(2), lineHeight: px(11) * 1.625 },
  scheduledFacts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(1.5), marginTop: sp(3) },
  fact: {
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingHorizontal: sp(2),
    paddingVertical: sp(1),
  },
  scheduledAction: { marginTop: "auto", paddingTop: sp(4) },
  scheduledError: { marginTop: sp(2) },
  scheduledButton: {
    paddingHorizontal: sp(5),
    borderColor: alpha(LIME_200, 0.25),
    backgroundColor: alpha(LIME, 0.12),
    boxShadow: "0 0 24px rgba(196, 214, 50, 0.045)",
  },

  routines: { borderTopWidth: 1, borderTopColor: alpha(LIME, 0.1), paddingTop: sp(4), paddingBottom: sp(5) },
})
