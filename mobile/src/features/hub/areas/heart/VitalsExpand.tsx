/**
 * The heart area's full view, grown in place by More: the HRV trend and the
 * day's heart rate (both scrubbable), the training load mapped onto the body,
 * and the minutes spent in each heart-rate zone. Port of `HubVitalsExpand` in
 * HubExpandPanels.tsx.
 *
 * Not mounted on the phone's hub for now (the reader asked for the readiness
 * area without it); kept, with the training load body map, to be used elsewhere.
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { Activity, Dumbbell } from "lucide-react-native"
import { useEffect, useMemo, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"

import { zoneStyle } from "@/lib/heart-rate-zones"
import { READINESS_BAND_LABEL, readinessBand } from "@/lib/readiness-score"
import { getTrackingPeriod } from "@/lib/work-cycle"
import {
  aggregateMuscleStats,
  formatVolumeLb,
  muscleStatsToSegmentScores,
  type WorkoutSessionLike,
} from "@/lib/workouts/muscle-volume"

import { useApi } from "~/data/query"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { accents, alpha, fg, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { T } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

import { useVitalsDay, type LoadStatus } from "./data"
import { HeartRateDayChart } from "./HeartRateDayChart"
import { HrvTrendScrubChart } from "./HrvTrendScrubChart"
import { MuscleLoadMap } from "./MuscleLoadMap"
import { lh } from "./parts"

const LOAD_ICON = "#dce95c"
const RULE = ["rgba(255, 255, 255, 0)", white(0.08), "rgba(255, 255, 255, 0)"] as const

function dash(value: number | null | undefined, unit = ""): string {
  return value != null && Number.isFinite(value) ? `${value}${unit}` : "—"
}

/** A hairline that fades out at both ends, between the parts of the view. */
function Rule() {
  return <LinearGradient colors={RULE} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.rule} />
}

/** The web’s `.hub-detail-sequence` delays: each part of the view arrives a beat after the one above it. */
const ARRIVE_DELAYS = [90, 160, 230, 300, 360]

/** One part of the view, fading in while rising 10pt the first time the view opens. */
function Arrive({ order, children }: { order: number; children: ReactNode }) {
  const reduced = useMotionReduced()
  const shown = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    shown.value = withDelay(
      ARRIVE_DELAYS[Math.min(order, ARRIVE_DELAYS.length - 1)],
      withTiming(1, { duration: 680, easing: Easing.bezier(0.22, 0.7, 0.18, 1) }),
    )
  }, [order, shown])
  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * 10 }],
  }))
  return <Animated.View style={animated}>{children}</Animated.View>
}

export function VitalsExpand({
  readiness,
  fallbackHrvMs,
  fallbackRhr,
}: {
  readiness?: number | null
  fallbackHrvMs?: number | null
  fallbackRhr?: number | null
}) {
  const { activeDate } = useActiveDate()
  const user = useUser()
  const { data, status } = useVitalsDay()
  const sessions = useApi<WorkoutSessionLike[]>("/api/workout-sessions?status=completed")
  const completedSessions = useMemo(() => (Array.isArray(sessions.data) ? sessions.data : []), [sessions.data])
  const loadStatus: LoadStatus = sessions.data ? "ready" : sessions.isError ? "error" : "loading"

  const trainingPeriod = useMemo(
    () =>
      getTrackingPeriod(activeDate, {
        enabled: user.workCycleEnabled,
        anchorDate: user.workCycleAnchorDate,
        length: user.workCycleLength,
        patternJson: user.workCyclePatternJson,
        goal: user.workoutGoalPerCycle,
      }),
    [
      activeDate,
      user.workCycleEnabled,
      user.workCycleAnchorDate,
      user.workCycleLength,
      user.workCyclePatternJson,
      user.workoutGoalPerCycle,
    ],
  )

  const muscleStats = useMemo(
    () => aggregateMuscleStats(completedSessions, trainingPeriod.startDate, trainingPeriod.endDate),
    [completedSessions, trainingPeriod.endDate, trainingPeriod.startDate],
  )
  const segmentScores = useMemo(() => {
    const scores = muscleStatsToSegmentScores(muscleStats)
    return Object.keys(scores).length > 0 ? scores : null
  }, [muscleStats])
  const topMuscles = useMemo(() => muscleStats.filter((m) => m.sets > 0).slice(0, 6), [muscleStats])
  const loadSessionCount = useMemo(
    () =>
      completedSessions.filter((session) => {
        const dateKey = session.date.split("T")[0]
        return dateKey >= trainingPeriod.startDate && dateKey <= trainingPeriod.endDate
      }).length,
    [completedSessions, trainingPeriod.endDate, trainingPeriod.startDate],
  )
  const trainedSegmentCount = Object.keys(segmentScores ?? {}).length

  const hrvMs = data?.hrvMs ?? fallbackHrvMs ?? null
  const rhr = data?.restingHeartRate ?? fallbackRhr ?? null
  const band = readinessBand(readiness ?? null)
  const zones = (data?.zones ?? []).filter((z) => zoneStyle(z.zone).number >= 1)
  const totalZoneMinutes = zones.reduce((s, z) => s + z.minutes, 0)
  const readinessScore =
    readiness != null && Number.isFinite(readiness) ? Math.max(0, Math.min(100, Math.round(readiness))) : null

  const loadCard = (
    <View style={styles.loadCard}>
      <View style={styles.loadHead}>
        <View style={styles.loadTitleRow}>
          <View style={styles.loadIcon}>
            <Dumbbell size={sp(4)} color={alpha(LOAD_ICON, 0.75)} strokeWidth={2} />
          </View>
          <View style={styles.loadTitles}>
            <T v="sm" w="semibold" c={fg(0.9)} accessibilityRole="header">
              Training load
            </T>
            <T size={px(11)} c={mutedFg(0.55)} style={styles.loadSubtitle}>
              Completed sets mapped by muscle
            </T>
          </View>
        </View>
        <View style={styles.loadPeriod}>
          <T size={px(10)} w="semibold" c={mutedFg(0.6)} tabular style={styles.loadDates}>
            {trainingPeriod.startDate.slice(5).replace("-", "/")} – {trainingPeriod.endDate.slice(5).replace("-", "/")}
          </T>
          {loadStatus === "ready" ? (
            <T size={px(9)} c={mutedFg(0.4)} style={styles.loadCount}>
              {loadSessionCount} workout{loadSessionCount === 1 ? "" : "s"}
            </T>
          ) : null}
        </View>
      </View>
      {loadStatus === "loading" ? <T v="hudCaption" size={ui(10)}>Loading load map…</T> : null}
      {loadStatus === "error" ? <T v="hudCaption" size={ui(10)}>Couldn’t load muscle map.</T> : null}
      {loadStatus === "ready" && segmentScores && topMuscles.length > 0 ? (
        <>
          <MuscleLoadMap segmentScores={segmentScores} />
          <View style={styles.muscles}>
            {topMuscles.slice(0, 4).map((row) => (
              <View key={row.muscle} style={styles.muscle}>
                <T size={px(11)} w="semibold" c={fg(0.85)} numberOfLines={1} style={styles.muscleName}>
                  {row.muscle}
                </T>
                <T size={px(10)} c={mutedFg(0.55)} tabular style={styles.muscleLoad}>
                  {Number.isInteger(row.sets) ? row.sets : row.sets.toFixed(1)} sets · {formatVolumeLb(row.volumeLb)}
                </T>
              </View>
            ))}
          </View>
          <T size={px(9)} c={mutedFg(0.4)} style={styles.regions}>
            {trainedSegmentCount} body regions carrying load
          </T>
        </>
      ) : loadStatus === "ready" ? (
        <View style={styles.noLoad}>
          <View style={styles.noLoadIcon}>
            <Activity size={sp(5)} color={mutedFg(0.4)} strokeWidth={2} />
          </View>
          <View style={styles.noLoadText}>
            <T v="sm" w="medium" c={fg(0.8)}>
              No completed sets this {trainingPeriod.mode === "rotation" ? "rotation" : "week"}
            </T>
            <T size={px(11)} c={mutedFg(0.55)} style={styles.noLoadHint}>
              Finish a workout and the muscles you trained will light up here automatically.
            </T>
          </View>
        </View>
      ) : null}
    </View>
  )

  const zonesBlock = (
    <View style={styles.zones}>
      <View>
        <T v="hudSubsection" size={ui(10)} accessibilityRole="header">
          Heart-rate zones
        </T>
        <T v="hudCaption" size={ui(10)} style={styles.caption}>
          Training zones from age and resting HR · rest not counted
        </T>
      </View>
      {zones.length === 0 ? (
        <T v="hudCaption" size={ui(10)}>No zone data for this day yet.</T>
      ) : (
        <View style={styles.zoneRows}>
          {zones.map((z) => {
            const style = zoneStyle(z.zone)
            const pct = totalZoneMinutes > 0 ? (z.minutes / totalZoneMinutes) * 100 : 0
            return (
              <View
                key={z.zone}
                style={styles.zoneRow}
                accessible
                accessibilityLabel={`${style.label}: ${z.minutes} minutes`}
              >
                <View style={styles.zoneHead}>
                  <T v="hudCaption" size={ui(10)}>{style.label}</T>
                  <T v="hudMicro" size={ui(9)} tabular>
                    {z.minutes} min
                  </T>
                </View>
                <View style={styles.zoneTrack}>
                  <View
                    style={[styles.zoneFill, { width: `${Math.max(pct, 2)}%`, backgroundColor: style.color }]}
                  />
                </View>
              </View>
            )
          })}
        </View>
      )}
    </View>
  )

  const syncNote = data?.lastSyncAt ? (
    <T v="hudMicro" size={ui(9)}>Last sync {format(new Date(data.lastSyncAt), "MMM d, h:mm a")}</T>
  ) : data && !data.hasConnection ? (
    <T v="hudMicro" size={ui(9)}>Connect Google Health in Settings to import vitals</T>
  ) : null

  return (
    <View style={styles.root}>
      <Arrive order={0}>
        <T v="hudSubsection" size={ui(10)} accessibilityRole="header">
          Vitals
        </T>
        <T v="hudCaption" size={ui(10)} style={styles.caption}>
          {band ? `${READINESS_BAND_LABEL[band]} · ` : ""}
          HRV {dash(hrvMs != null ? Math.round(hrvMs) : null, " ms")}
          {" · "}
          RHR {dash(rhr, " bpm")}
          {data?.hrAvg != null ? ` · avg ${Math.round(data.hrAvg)} bpm` : ""}
          {readinessScore != null ? ` · readiness ${readinessScore}` : ""}
        </T>
      </Arrive>

      <Arrive order={1}>
        <HrvTrendScrubChart days={data?.trend14 ?? []} status={status} />
      </Arrive>

      <Arrive order={2}>
        <HeartRateDayChart
          samples={data?.samples ?? []}
          restingHeartRate={rhr}
          hrAvg={data?.hrAvg ?? null}
          hrMin={data?.hrMin ?? null}
          hrMax={data?.hrMax ?? null}
          thresholds={data?.thresholds}
          status={status}
        />
      </Arrive>

      <Arrive order={3}>
        <Rule />
      </Arrive>

      <Arrive order={4}>{loadCard}</Arrive>

      <Arrive order={5}>
        <Rule />
      </Arrive>

      {status === "loading" ? (
        <Arrive order={6}>
          <T v="hudCaption" size={ui(10)}>Loading vitals…</T>
        </Arrive>
      ) : status === "error" ? (
        <Arrive order={6}>
          <View style={styles.failed}>
            <T size={px(12)} c={mutedFg(0.7)} style={styles.failedText}>
              Couldn’t load vitals. Try again in a moment.
            </T>
          </View>
        </Arrive>
      ) : (
        <>
          <Arrive order={6}>{zonesBlock}</Arrive>
          {syncNote && <Arrive order={7}>{syncNote}</Arrive>}
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: sp(5), paddingHorizontal: sp(0.5) },
  caption: { marginTop: sp(1) },
  rule: { height: 1 },
  loadCard: {
    gap: sp(3),
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.018),
    padding: sp(3.5),
  },
  loadHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3) },
  loadTitleRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  loadIcon: {
    width: sp(9),
    height: sp(9),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(accents.training, 0.15),
    backgroundColor: alpha(accents.training, 0.07),
    alignItems: "center",
    justifyContent: "center",
  },
  loadTitles: { flex: 1, minWidth: 0 },
  loadSubtitle: { marginTop: sp(0.5), lineHeight: lh(px(11)) },
  loadPeriod: { alignItems: "flex-end" },
  loadDates: { lineHeight: lh(px(10)) },
  loadCount: {
    marginTop: sp(0.5),
    textTransform: "uppercase",
    letterSpacing: px(9) * 0.1,
    lineHeight: lh(px(9)),
  },
  muscles: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  muscle: {
    flexBasis: "40%",
    flexGrow: 1,
    minWidth: 0,
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: "rgba(0, 0, 0, 0.1)",
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  muscleName: { lineHeight: lh(px(11)) },
  muscleLoad: { marginTop: sp(1), lineHeight: lh(px(10)) },
  regions: {
    textAlign: "center",
    textTransform: "uppercase",
    letterSpacing: px(9) * 0.12,
    lineHeight: lh(px(9)),
  },
  noLoad: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.08),
    backgroundColor: "rgba(0, 0, 0, 0.1)",
    paddingHorizontal: sp(4),
    paddingVertical: sp(5),
  },
  noLoadIcon: {
    width: sp(11),
    height: sp(11),
    borderRadius: 9999,
    backgroundColor: white(0.035),
    alignItems: "center",
    justifyContent: "center",
  },
  noLoadText: { flex: 1, minWidth: 0 },
  noLoadHint: { marginTop: sp(1), lineHeight: lh(px(11)) },
  failed: {
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.02),
    paddingHorizontal: sp(3),
    paddingVertical: sp(3),
  },
  failedText: { lineHeight: lh(px(12)) },
  zones: { gap: sp(3) },
  zoneRows: { gap: sp(2) },
  zoneRow: { gap: sp(1) },
  zoneHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2) },
  zoneTrack: { height: sp(1.5), borderRadius: 9999, backgroundColor: white(0.06), overflow: "hidden" },
  zoneFill: { height: "100%", borderRadius: 9999 },
})
