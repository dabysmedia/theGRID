/**
 * The workout data shapes, as the web app's workouts page declares them
 * (src/app/workouts/page.tsx, "Types"). The API stores `exercises` as a JSON
 * string, so both forms appear.
 */
export interface ExerciseSet {
  id: string
  setNumber: number
  weight: number | null
  reps: number | null
  type: "working" | "warmup" | "dropset" | "failure"
  completed: boolean
  /** Progressive overload coach: canonical reps-in-reserve (5 = "5+"); null/absent = not reported. */
  rir?: number | null
  /** User skipped the effort prompt for this set. */
  rirSkipped?: boolean
  techniqueFlag?: boolean
  painFlag?: boolean
  /** Added from an "optional extra set" recommendation. */
  optionalSet?: boolean
}

export interface MuscleTag {
  name: string
  color: string
  code: string
}

export interface SessionExercise {
  id: string
  name: string
  notes: string
  sets: ExerciseSet[]
  primaryMuscles?: MuscleTag[]
  secondaryMuscles?: MuscleTag[]
  category?: string
  /** Template slot this session exercise came from (for remembering swaps). */
  templateExerciseId?: string
  /** Original template exercise name before any in-session swap. */
  originalName?: string
  /** Machine variant this movement is performed on (see @/lib/workouts/machine-brands). */
  machineId?: string | null
  /** Label for a custom (non-catalogue) machine. */
  machineName?: string | null
}

export interface TemplateSetRow {
  id: string
  /** Target weight in lb (empty = leave blank when starting workout). */
  weight: string
  /** Target reps, e.g. "10" or "8-12" (ranges start empty in workout). */
  reps: string
}

export interface TemplateExercise {
  id: string
  name: string
  notes: string
  primaryMuscles?: MuscleTag[]
  setRows: TemplateSetRow[]
  /** Legacy templates only: migrated to `setRows` on load. */
  targetSets?: number
  targetReps?: string
  /** Last preferred substitute for this slot (persisted on the template). */
  preferredSubstituteName?: string
  /** Recent substitutes for this slot (newest first). */
  recentSubstitutes?: string[]
  machineId?: string | null
  machineName?: string | null
}

export interface PickedExercise {
  name: string
  primaryMuscles: MuscleTag[]
  secondaryMuscles: MuscleTag[]
  category: string
}

export interface WorkoutTemplate {
  id: string
  name: string
  exercises: string | TemplateExercise[]
  /** JSON string array from the API. */
  tags?: string | null
  coverImageUrl?: string | null
  sortOrder?: number
  createdAt: string
}

export interface WorkoutSession {
  id: string
  name: string
  date: string
  startedAt: string
  finishedAt: string | null
  duration: number | null
  notes: string | null
  status: string
  exercises: string | SessionExercise[]
  bodyWeightLb?: number | null
  /** Routine cover when started from a template with art (`/uploads/routine-covers/…`). */
  coverImageUrl?: string | null
}
