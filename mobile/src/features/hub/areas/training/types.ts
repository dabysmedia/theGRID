/**
 * The data the Training area passes around: the web hub's `workoutSummary`
 * (built in HubDashboard.tsx) and a routine row from `/api/workout-templates`
 * (`HubRoutineTemplate` in HubRoutinesSection.tsx).
 */
import type { RoutineExerciseLike } from "@/lib/workouts/routine-browse"

/** One planned session (`/api/dashboard` → `workouts.planned`). */
export type PlannedWorkout = { id: string; name: string; exercises: string }

/** The week or rotation the area is showing. */
export type TrainingSummary = {
  periodCount: number
  periodGoal: number
  periodMode: "rotation" | "calendar"
  periodValues: number[]
  periodLabels: string[]
  periodDayIndex: number
  periodDayNumber: number
  periodPhaseLabel: string
  todayCount: number
  plannedToday: PlannedWorkout[]
  recoveryScore: number | null
}

/** A saved routine (`WorkoutTemplate` row). */
export interface RoutineTemplate {
  id: string
  name: string
  exercises: string | RoutineExerciseLike[]
  tags?: string | null
  coverImageUrl?: string | null
  sortOrder?: number
}
