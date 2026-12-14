/**
 * While a workout is live, the top of the hub is that workout instead of the
 * day's grade: its name, the clock, how far through it you are, and the way
 * back to it. The grade folds away underneath (it stays mounted, see
 * Collapse) and comes back as the workout is finished or discarded.
 *
 * Phone-only (the web has no way to step away from a live workout).
 */
import { useRouter } from "expo-router"
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { ChevronRight, Dumbbell } from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { normalizeWorkoutSessionExercises } from "@/lib/workouts/session-exercises"

import { coverImageUri } from "~/features/hub/areas/training/parts"
import { FeedCardLight } from "~/features/hub/feed/Feed"
import { formatTimer, isExerciseComplete } from "~/features/workouts/active/helpers"
import { StatusDot, useElapsedSeconds } from "~/features/workouts/active/ui"
import { useLiveWorkout } from "~/features/workouts/liveWorkout"
import type { SessionExercise, WorkoutSession } from "~/features/workouts/types"
import { accents, alpha, colors, fg, mutedFg, px, radius, rem, sp, tint, ui, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const LIME = accents.training
const LIME_TEXT = tint(LIME, 62)
/** The page colour under a routine's cover, as the Training area's scheduled card shades it. */
const COVER_SHADE = "#0d1009"

/**
 * The grade hero, or the live workout in its place. Both stay mounted: the one
 * not shown is folded shut, so neither is built again as the workout comes and goes.
 */
export function LiveWorkoutSlot({ children }: { children: ReactNode }) {
  const live = useLiveWorkout()
  // Held while the card folds away after the workout ends, so it closes showing what it showed.
  const [shown, setShown] = useState<WorkoutSession | null>(live)
  useEffect(() => {
    if (live) setShown(live)
  }, [live])
  return (
    <>
      <Collapse open={live == null}>{children}</Collapse>
      <Collapse open={live != null} lazy>
        {shown ? <LiveWorkoutHero session={shown} /> : null}
      </Collapse>
    </>
  )
}

function LiveWorkoutHero({ session }: { session: WorkoutSession }) {
  const router = useRouter()
  const exercises = normalizeWorkoutSessionExercises<SessionExercise>(session.exercises)
  const totalSets = exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
  const doneSets = exercises.reduce((sum, ex) => sum + ex.sets.filter((set) => set.completed).length, 0)
  const doneMovements = exercises.filter(isExerciseComplete).length
  const cover = coverImageUri(session.coverImageUrl)
  const name = session.name?.trim() || "Workout"

  return (
    <Press
      onPress={() => router.push("/workouts")}
      feedback="medium"
      pressedScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${name} is live. Return to workout`}
      style={styles.card}
    >
      <FeedCardLight radius={radius["3xl"]} color={LIME} glow={0.16} under={0.06} reach={[1.2, 1.5]} />
      {cover ? (
        <View style={styles.coverWrap} pointerEvents="none">
          <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" accessible={false} />
          <LinearGradient
            colors={[COVER_SHADE, alpha(COVER_SHADE, 0.85), alpha(COVER_SHADE, 0.25)]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={absoluteFill}
          />
        </View>
      ) : (
        <View style={styles.mark} pointerEvents="none">
          <Dumbbell size={sp(16)} color={alpha(LIME, 0.08)} strokeWidth={1.25} />
        </View>
      )}

      <View style={styles.top}>
        <View style={styles.live}>
          <StatusDot />
          <T v="hudMicro" c={alpha(LIME_TEXT, 0.9)}>
            Live workout
          </T>
        </View>
        <Elapsed startedAt={session.startedAt} />
      </View>

      <T size={rem(1.5)} w="semibold" numberOfLines={1} style={styles.name}>
        {name}
      </T>

      {exercises.length > 0 ? (
        <>
          <View style={styles.segments}>
            {exercises.map((ex) => {
              const done = ex.sets.filter((set) => set.completed).length
              const fraction = ex.sets.length > 0 ? done / ex.sets.length : 0
              return (
                <View key={ex.id} style={styles.segment}>
                  {fraction > 0 ? (
                    <View style={[styles.segmentFill, { width: `${Math.round(fraction * 100)}%` }]} />
                  ) : null}
                </View>
              )
            })}
          </View>
          <T size={px(11)} c={mutedFg(0.7)} tabular style={styles.progress}>
            {doneSets} of {totalSets} sets · {doneMovements} of {exercises.length} exercises
          </T>
        </>
      ) : (
        <T size={px(11)} c={mutedFg(0.7)} style={styles.progress}>
          Nothing logged yet
        </T>
      )}

      <View style={styles.cta}>
        <T size={ui(15)} w="semibold" c={LIME_TEXT}>
          Return to workout
        </T>
        <ChevronRight size={sp(4.5)} color={LIME_TEXT} strokeWidth={2.2} />
      </View>
    </Press>
  )
}

/** The workout's clock, ticking on its own so the card does not re-render every second. */
function Elapsed({ startedAt }: { startedAt: string }) {
  const seconds = useElapsedSeconds(startedAt)
  return (
    <T size={rem(1.125)} w="semibold" c={fg(0.9)} tabular accessibilityLabel={`Elapsed ${formatTimer(seconds)}`}>
      {formatTimer(seconds)}
    </T>
  )
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
    borderRadius: radius["3xl"],
    borderWidth: 1,
    borderColor: alpha(LIME, 0.28),
    backgroundColor: alpha(LIME, 0.045),
    padding: sp(4),
  },
  coverWrap: { position: "absolute", top: 0, bottom: 0, right: 0, width: "55%", opacity: 0.55 },
  cover: { ...absoluteFill },
  // Beside the name, clear of the timer above it.
  mark: { position: "absolute", right: -sp(3), top: sp(9) },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  live: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  name: { marginTop: sp(2), lineHeight: rem(1.5) * 1.2, letterSpacing: rem(1.5) * -0.025, color: colors.foreground },
  segments: { flexDirection: "row", gap: sp(1), marginTop: sp(3) },
  segment: { flex: 1, height: sp(1.5), borderRadius: radius.full, overflow: "hidden", backgroundColor: white(0.09) },
  segmentFill: { height: "100%", borderRadius: radius.full, backgroundColor: LIME },
  progress: { marginTop: sp(2) },
  cta: {
    marginTop: sp(4),
    height: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: alpha(LIME, 0.35),
    backgroundColor: alpha(LIME, 0.14),
  },
})
