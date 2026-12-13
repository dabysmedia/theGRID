/**
 * The live workout: the web app's `ActiveWorkout` (src/app/workouts/page.tsx).
 * Placeholder until it is ported; the props are the web component's, so the
 * workouts screen can already mount it.
 */
import type { TrainingSplit } from "@/lib/workouts/training-split"
import type { TrainingStyle } from "@/lib/workouts/training-style"

import type { SessionExercise, WorkoutSession } from "~/features/workouts/types"
import { mutedFg } from "~/theme"
import { T } from "~/ui/Text"

export type ActiveWorkoutProps = {
  session: WorkoutSession
  onUpdate: (exercises: SessionExercise[], name?: string, bodyWeightLb?: number | null) => void
  onFinish: () => Promise<void>
  onDiscard: () => Promise<void>
  actionError?: string | null
  previousSessions: WorkoutSession[]
  templateId?: string | null
  onRememberSubstitution?: (input: { templateExerciseId?: string; fromName: string; toName: string }) => void
  weekStart: string
  weekEnd: string
  trainingStyle: TrainingStyle
  trainingSplit: TrainingSplit
}

export function ActiveWorkout({ session }: ActiveWorkoutProps) {
  return <T c={mutedFg(0.8)}>{session.name} is in progress. The live workout view is on its way to the app.</T>
}
