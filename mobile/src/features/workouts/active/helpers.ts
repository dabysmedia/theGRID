/**
 * The pure helpers the web's `ActiveWorkout` uses (src/app/workouts/page.tsx, "Helpers" and the functions
 * above them): timers, volume, the movement queue, set labels and the coach's pre-fill plan.
 */
import {
  normalizeExerciseKey,
  planSessionSets,
  type PoSession,
} from "@/lib/workouts/progressive-overload"
import type { ProgressionPrefs } from "@/lib/workouts/progression-settings"
import { progressionOverridesForStyle, type TrainingStyle } from "@/lib/workouts/training-style"

import type { ExerciseSet, SessionExercise } from "~/features/workouts/types"
import { colors } from "~/theme"

export function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

/** Weigh-in / bodyweight goal values may be stored in kg or lb. */
export function goalWeightToLb(value: number, unit: string | undefined): number {
  const u = (unit ?? "lbs").toLowerCase()
  if (u === "kg" || u === "kgs" || u === "kilogram" || u === "kilograms") return value * 2.2046226218
  return value
}

export function formatTimer(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
  return `${m}:${String(s).padStart(2, "0")}`
}

export function formatRestCountdown(totalSeconds: number): string {
  const sec = Math.max(0, Math.ceil(totalSeconds))
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`
}

export const REST_PRESETS = [
  { sec: 45, label: "45s" },
  { sec: 60, label: "1m" },
  { sec: 90, label: "1:30" },
  { sec: 120, label: "2m" },
  { sec: 180, label: "3m" },
  { sec: 240, label: "4m" },
] as const

export function totalSetsCompleted(exercises: SessionExercise[]): number {
  return exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.completed).length, 0)
}

export function totalPlannedSets(exercises: SessionExercise[]): number {
  return exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
}

export function completedVolume(exercises: SessionExercise[]): number {
  let vol = 0
  for (const ex of exercises) {
    for (const set of ex.sets) {
      if (set.completed && set.weight != null && set.reps != null) vol += set.weight * set.reps
    }
  }
  return vol
}

export function isExerciseComplete(ex: SessionExercise): boolean {
  return ex.sets.length > 0 && ex.sets.every((s) => s.completed)
}

/** Active movement queue: non-skipped first (session order), then skipped (deferred to the end). */
export function getActiveWorkoutQueue(exercises: SessionExercise[], skippedIds: readonly string[] = []) {
  const skippedSet = new Set(skippedIds)
  const byId = new Map(exercises.map((e) => [e.id, e]))
  const activeIncomplete = exercises.filter((e) => !skippedSet.has(e.id) && !isExerciseComplete(e))
  const skippedIncomplete = skippedIds
    .map((id) => byId.get(id))
    .filter((e): e is SessionExercise => !!e && !isExerciseComplete(e))
  const remaining = [...activeIncomplete, ...skippedIncomplete]
  const current = remaining[0] ?? null
  const totalSets = totalPlannedSets(exercises)
  const completedSets = totalSetsCompleted(exercises)
  const completedMovements = exercises.filter(isExerciseComplete).length
  return {
    totalSets,
    completedSets,
    completedMovements,
    current,
    next: remaining[1] ?? null,
    remaining,
    skippedPending: skippedIncomplete,
    allSetsComplete: totalSets > 0 && completedSets >= totalSets,
    movementTotal: exercises.length,
    canSkip: remaining.length > 1,
  }
}

export function formatVolumeLb(vol: number): string {
  if (vol >= 1000) return `${(vol / 1000).toFixed(1)}k`
  return String(vol)
}

/** Short label and colour per set type (the web's `SET_TYPE_LABELS`; amber-400, red-400, rose-500). */
export const SET_TYPE_LABELS: Record<ExerciseSet["type"], { short: string; color: string }> = {
  working: { short: "W", color: colors.foreground },
  warmup: { short: "WU", color: "#fbbf24" },
  dropset: { short: "D", color: "#f87171" },
  failure: { short: "F", color: "#f43f5e" },
}

export const SET_TYPES: ExerciseSet["type"][] = ["working", "warmup", "dropset", "failure"]

export const EFFORT_CHOICES = [
  { rir: 0, label: "Failure", hint: "0 left" },
  { rir: 1, label: "RPE 9", hint: "1 left" },
  { rir: 2, label: "RPE 8", hint: "2 left" },
  { rir: 3, label: "RPE 7", hint: "3 left" },
] as const

export function effortLabel(set: ExerciseSet): string | null {
  if (typeof set.rir !== "number") return null
  if (set.rir <= 0) return "Failure"
  if (set.rir >= 5) return "RPE ≤5"
  return `RPE ${10 - set.rir}`
}

/**
 * Fill every un-logged set with the coach's target for this session. The user's own typing (`touched`) wins,
 * and anything the planner cannot decide is left as it was. Returns the ids it wrote, shown muted ("ghost").
 */
export function applyCoachPlan(
  list: SessionExercise[],
  options: {
    sessions: PoSession[]
    sessionId: string
    trainingStyle: TrainingStyle
    prefs: ProgressionPrefs
    /** Most recent sets for a movement, scoped to its machine. */
    prevSets: (exercise: SessionExercise) => ExerciseSet[] | undefined
    touched: Set<string>
  },
): { updated: SessionExercise[]; ghost: Set<string> } {
  const { sessions, sessionId, trainingStyle, prefs, prevSets, touched } = options
  const ghost = new Set<string>()

  const updated = list.map((ex) => {
    const overrides = prefs.exercises[normalizeExerciseKey(ex.name)]
    const coachOff = !prefs.coachEnabled || overrides?.disabled === true
    // The planner only sets the table: once a set is logged the live coach owns the remaining rows.
    if (ex.sets.some((s) => s.completed)) return ex
    if (ex.sets.length === 0) return ex

    // Coach off for this movement: fall back to the plain copy of last session.
    if (coachOff) {
      const prev = prevSets(ex)
      if (!prev) return ex
      return {
        ...ex,
        sets: ex.sets.map((set, idx) => {
          if (touched.has(set.id) || set.completed) return set
          if (set.weight != null || set.reps != null) return set
          const p = prev[idx]
          if (!p || (p.weight == null && p.reps == null)) return set
          ghost.add(set.id)
          return { ...set, weight: p.weight ?? null, reps: p.reps ?? null }
        }),
      }
    }

    const plan = planSessionSets({
      exercise: {
        name: ex.name,
        category: ex.category,
        primaryMuscles: ex.primaryMuscles,
        secondaryMuscles: ex.secondaryMuscles,
        machineId: ex.machineId ?? null,
        machineName: ex.machineName ?? null,
      },
      sessions,
      setCount: ex.sets.length,
      overrides: progressionOverridesForStyle(trainingStyle, overrides),
      excludeSessionId: sessionId,
    })

    return {
      ...ex,
      sets: ex.sets.map((set, idx) => {
        if (touched.has(set.id) || set.completed) return set
        const target = plan.sets[idx]
        if (!target) return set
        // Never blank out an existing value: with no history the planner has no weight to offer.
        const weight = target.weight ?? set.weight
        const reps = target.reps ?? set.reps
        if (weight === set.weight && reps === set.reps) return set
        ghost.add(set.id)
        return { ...set, weight, reps }
      }),
    }
  })

  return { updated, ghost }
}
