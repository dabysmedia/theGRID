/**
 * A routine's exercises at a glance, opened by tapping its tile. Port of the
 * preview dialog at the foot of the web app's HubRoutinesSection.tsx.
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { Pencil, Play } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { parseRoutineExercises, parseRoutineTags, routineSetCount } from "@/lib/workouts/routine-browse"

import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { Sheet } from "~/ui/Sheet"

import { T } from "./Text"
import { LIME } from "./palette"
import { CapsButton, coverImageUri } from "./parts"
import type { RoutineTemplate } from "./types"
import type { WorkoutAction } from "./handoff"

export function RoutinePreviewSheet({
  routine,
  onClose,
  startAction,
  onAction,
  busy,
  live = false,
}: {
  /** The routine being previewed; null closes the sheet. */
  routine: RoutineTemplate | null
  onClose: () => void
  /** What "Start this routine" would start (the scheduled session, when this routine is today's plan). */
  startAction: (routine: RoutineTemplate) => WorkoutAction
  /** Leads to the Workouts screen; the sheet closes first so the screen is not opened underneath it. */
  onAction: (action: WorkoutAction) => void
  /** Another start is in flight. */
  busy: boolean
  /** A workout is live: this routine can be edited, not started. */
  live?: boolean
}) {
  // Keep the last routine on the sheet while it slides away.
  const [shown, setShown] = useState(routine)
  if (routine && routine !== shown) setShown(routine)
  const leave = (action: WorkoutAction) => {
    onClose()
    onAction(action)
  }

  const exercises = shown ? parseRoutineExercises(shown.exercises) : []
  const tags = shown ? parseRoutineTags(shown.tags) : []
  const cover = coverImageUri(shown?.coverImageUrl)

  return (
    <Sheet
      open={routine != null}
      onClose={onClose}
      title={shown?.name ?? "Routine"}
      subtitle={`${exercises.length} exercise${exercises.length === 1 ? "" : "s"}${
        tags.length > 0 ? ` · ${tags.join(" · ")}` : ""
      }`}
      accent={LIME}
      footer={
        shown ? (
          <>
            {live ? null : (
              <CapsButton icon={Play} height={sp(11)} disabled={busy} onPress={() => leave(startAction(shown))}>
                Start this routine
              </CapsButton>
            )}
            <CapsButton
              icon={Pencil}
              tone="quiet"
              height={sp(11)}
              onPress={() => leave({ kind: "edit-routine", templateId: shown.id })}
            >
              Edit routine
            </CapsButton>
          </>
        ) : null
      }
    >
      {cover ? (
        <View style={styles.cover}>
          <Image source={{ uri: cover }} style={styles.coverImage} contentFit="cover" accessible={false} />
          <LinearGradient colors={[alpha(colors.background, 0), alpha(colors.background, 0.8)]} style={styles.coverFade} />
        </View>
      ) : null}

      {exercises.length === 0 ? (
        <T size={px(10)} c={mutedFg(0.6)}>
          No exercises in this routine.
        </T>
      ) : (
        <View style={styles.list} accessibilityRole="list">
          {exercises.map((exercise, index) => {
            const sets = routineSetCount(exercise)
            const reps =
              Array.isArray(exercise.setRows) && exercise.setRows[0]?.reps
                ? String(exercise.setRows[0].reps)
                : exercise.targetReps
                  ? String(exercise.targetReps)
                  : null
            const muscles = (exercise.primaryMuscles ?? [])
              .map((muscle) => muscle.name)
              .filter(Boolean)
              .slice(0, 3)
            const notes = exercise.notes?.trim()
            return (
              <View
                key={exercise.id ?? `${exercise.name}-${index}`}
                style={[styles.exercise, index > 0 && styles.exerciseDivider]}
              >
                <T size={px(13)} w="semibold" c={fg(0.9)}>
                  {exercise.name}
                </T>
                <T size={px(10)} c={mutedFg(0.6)} tabular style={styles.exerciseMeta}>
                  {sets} set{sets === 1 ? "" : "s"}
                  {reps ? ` · ${reps} reps` : ""}
                  {muscles.length > 0 ? ` · ${muscles.join(", ")}` : ""}
                </T>
                {notes ? (
                  <T size={px(9)} w="medium" c={mutedFg(0.5)} style={styles.exerciseNotes}>
                    {notes}
                  </T>
                ) : null}
              </View>
            )
          })}
        </View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  cover: {
    aspectRatio: 16 / 9,
    overflow: "hidden",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: alpha(colors.muted, 0.2),
  },
  coverImage: { ...absoluteFill },
  coverFade: { position: "absolute", left: 0, right: 0, bottom: 0, height: sp(10) },
  list: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: white(0.05) },
  exercise: { paddingVertical: sp(2.5) },
  exerciseDivider: { borderTopWidth: 1, borderTopColor: white(0.05) },
  exerciseMeta: { marginTop: sp(0.5) },
  exerciseNotes: { marginTop: sp(1) },
})
