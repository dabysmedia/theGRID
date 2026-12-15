/**
 * The pure helpers at the top of the web app's workouts page
 * (src/app/workouts/page.tsx, above `RoutineEditor`): reading the API's
 * JSON-string fields, migrating and persisting routine exercises, turning a
 * routine into a live session's sets, the coach's pre-fill, and the small
 * formatters the live workout uses. Ported line for line; only the two colour
 * tables hold native colours instead of Tailwind class names.
 */
import {
  normalizeExerciseKey,
  planSessionSets,
  type PoSession,
} from "@/lib/workouts/progressive-overload"
import type { ProgressionPrefs } from "@/lib/workouts/progression-settings"
import {
  TRAINING_STYLE_DEFINITIONS,
  progressionOverridesForStyle,
  type TrainingStyle,
} from "@/lib/workouts/training-style"

import type {
  ExerciseSet,
  SessionExercise,
  TemplateExercise,
  TemplateSetRow,
  WorkoutSession,
} from "~/features/workouts/types"
import { colors } from "~/theme"

export function parseExercises<T>(raw: string | T[]): T[] {
  if (Array.isArray(raw)) return raw
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

export const ROUTINE_TAG_PRESETS = [
  "Crossfit",
  "Strength",
  "Hypertrophy",
  "Endurance",
  "Mobility",
  "Cardio",
  "Powerlifting",
  "Olympic",
] as const

export function parseTemplateTags(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t).trim()).filter(Boolean))].slice(0, 12)
  }
  if (raw == null || raw === "") return []
  try {
    const a = JSON.parse(raw) as unknown
    if (Array.isArray(a)) {
      return parseTemplateTags(a as string[])
    }
  } catch {
    /* fall through */
  }
  if (raw.includes(",")) {
    return [
      ...new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].slice(0, 12)
  }
  return []
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function migrateTemplateExercise(raw: TemplateExercise): TemplateExercise {
  const ex = raw as TemplateExercise & { setRows?: TemplateSetRow[] }
  const recent = Array.isArray(ex.recentSubstitutes)
    ? ex.recentSubstitutes
        .map((n) => String(n).trim())
        .filter(Boolean)
        .slice(0, 6)
    : []
  const preferred =
    typeof ex.preferredSubstituteName === "string" && ex.preferredSubstituteName.trim()
      ? ex.preferredSubstituteName.trim()
      : recent[0]
  const rows = ex.setRows
  if (Array.isArray(rows) && rows.length > 0) {
    return {
      id: ex.id,
      name: ex.name,
      notes: ex.notes ?? "",
      primaryMuscles: ex.primaryMuscles,
      preferredSubstituteName: preferred,
      recentSubstitutes: recent,
      machineId: ex.machineId ?? null,
      machineName: ex.machineName ?? null,
      setRows: rows.map((r) => ({
        id: r.id || uid(),
        weight: r.weight != null && r.weight !== "" ? String(r.weight) : "",
        reps: r.reps != null && r.reps !== "" ? String(r.reps) : "",
      })),
    }
  }
  const n = Math.max(1, typeof ex.targetSets === "number" && Number.isFinite(ex.targetSets) ? ex.targetSets : 3)
  const reps = ex.targetReps != null && String(ex.targetReps).trim() ? String(ex.targetReps) : "8-12"
  return {
    id: ex.id,
    name: ex.name,
    notes: ex.notes ?? "",
    primaryMuscles: ex.primaryMuscles,
    preferredSubstituteName: preferred,
    recentSubstitutes: recent,
    machineId: ex.machineId ?? null,
    machineName: ex.machineName ?? null,
    setRows: Array.from({ length: n }, () => ({
      id: uid(),
      reps,
      weight: "",
    })),
  }
}

export function templateExerciseToPersist(ex: TemplateExercise): TemplateExercise {
  return {
    id: ex.id,
    name: ex.name,
    notes: ex.notes ?? "",
    primaryMuscles: ex.primaryMuscles,
    preferredSubstituteName: ex.preferredSubstituteName,
    recentSubstitutes: ex.recentSubstitutes,
    machineId: ex.machineId ?? null,
    machineName: ex.machineName ?? null,
    setRows: ex.setRows.map((r) => ({
      id: r.id,
      weight: r.weight,
      reps: r.reps,
    })),
  }
}

export function parseTemplateWeightToNumber(s: string): number | null {
  const t = String(s ?? "").trim()
  if (!t) return null
  const n = parseFloat(t)
  return Number.isFinite(n) ? n : null
}

export function parseTemplateRepsToNumber(s: string): number | null {
  const t = String(s ?? "").trim()
  if (!t) return null
  if (/[-–—]/.test(t)) return null
  const n = parseInt(t, 10)
  return Number.isFinite(n) ? n : null
}

export function sessionSetsFromTemplate(m: TemplateExercise, trainingStyle: TrainingStyle): ExerciseSet[] {
  const sets: ExerciseSet[] = m.setRows.map((row, i) => ({
    id: uid(),
    setNumber: i + 1,
    weight: parseTemplateWeightToNumber(row.weight),
    reps: parseTemplateRepsToNumber(row.reps),
    type: "working" as const,
    completed: false,
  }))
  const target = TRAINING_STYLE_DEFINITIONS[trainingStyle].workingSetTarget
  if (target == null) return sets

  const adjusted = sets.slice(0, target)
  const fallback = adjusted.at(-1) ?? sets.at(-1)
  while (adjusted.length < target) {
    adjusted.push({
      id: uid(),
      setNumber: adjusted.length + 1,
      weight: fallback?.weight ?? null,
      reps: fallback?.reps ?? null,
      type: "working",
      completed: false,
    })
  }
  return adjusted.map((set, index) => ({ ...set, setNumber: index + 1 }))
}

/**
 * Fill every un-logged set with the coach's target for this session.
 *
 * This used to copy last session's numbers verbatim, which quietly cancelled
 * progressive overload: the copied weight made the set "not empty", and the
 * coach's own auto-fill refused to overwrite a non-empty set, so you were shown
 * last week's weight forever. The planner now owns those cells: the user's own
 * typing (tracked in `touched`) still wins, and anything the planner can't
 * decide is left exactly as it was.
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
    /* The planner only sets the table. Once a set is logged the live coach owns
       the remaining rows: re-planning here would keep stomping the target it
       just wrote after each set. */
    if (ex.sets.some((s) => s.completed)) return ex
    if (ex.sets.length === 0) return ex

    /* Coach turned off for this movement: fall back to the plain copy of last
       session so the sheet is still pre-filled with something familiar. */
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
        /* Never blank out an existing value: with no history the planner has
           no weight to offer and a routine template's numbers must survive. */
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

/* ── Helpers ── */

/** Weigh-in / bodyweight goal values may be stored in kg or lb. */
export function goalWeightToLb(value: number, unit: string | undefined): number {
  const u = (unit ?? "lbs").toLowerCase()
  if (u === "kg" || u === "kgs" || u === "kilogram" || u === "kilograms") {
    return value * 2.2046226218
  }
  return value
}

export function normalizeSessionStatus(s: WorkoutSession): WorkoutSession {
  const status = String(s.status ?? "")
    .trim()
    .toLowerCase()
  return { ...s, status: status || "active" }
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
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, "0")}`
}

export const REST_PRESETS = [
  { sec: 45, label: "45s" },
  { sec: 60, label: "1m" },
  { sec: 90, label: "1:30" },
  { sec: 120, label: "2m" },
  { sec: 180, label: "3m" },
  { sec: 240, label: "4m" },
] as const

export function totalVolume(exercises: SessionExercise[]): number {
  let vol = 0
  for (const ex of exercises) {
    for (const set of ex.sets) {
      if (set.weight != null && set.reps != null) {
        vol += set.weight * set.reps
      }
    }
  }
  return vol
}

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
      if (set.completed && set.weight != null && set.reps != null) {
        vol += set.weight * set.reps
      }
    }
  }
  return vol
}

export function isExerciseComplete(ex: SessionExercise): boolean {
  return ex.sets.length > 0 && ex.sets.every((s) => s.completed)
}

/** Active movement queue: non-skipped first (session order), then skipped (deferred to end). */
export function getActiveWorkoutQueue(exercises: SessionExercise[], skippedIds: readonly string[] = []) {
  const skippedSet = new Set(skippedIds)
  const byId = new Map(exercises.map((e) => [e.id, e]))

  const activeIncomplete = exercises.filter((e) => !skippedSet.has(e.id) && !isExerciseComplete(e))
  const skippedIncomplete = skippedIds
    .map((id) => byId.get(id))
    .filter((e): e is SessionExercise => !!e && !isExerciseComplete(e))

  const remaining = [...activeIncomplete, ...skippedIncomplete]
  const current = remaining[0] ?? null
  const next = remaining[1] ?? null
  const totalSets = totalPlannedSets(exercises)
  const completedSets = totalSetsCompleted(exercises)
  const allSetsComplete = totalSets > 0 && completedSets >= totalSets
  const completedMovements = exercises.filter(isExerciseComplete).length

  return {
    totalSets,
    completedSets,
    completedMovements,
    current,
    next,
    remaining,
    skippedPending: skippedIncomplete,
    currentDone: current?.sets.filter((s) => s.completed).length ?? 0,
    currentTotal: current?.sets.length ?? 0,
    allSetsComplete,
    onLastMovement: remaining.length <= 1 && !!current,
    movementIndex: current ? completedMovements + 1 : 0,
    movementTotal: exercises.length,
    canSkip: remaining.length > 1,
  }
}

export function formatVolumeLb(vol: number): string {
  if (vol >= 1000) return `${(vol / 1000).toFixed(1)}k`
  return String(vol)
}

/** Set-type badges; the web's `text-amber-400` / `text-red-400` / `text-rose-500` as colours. */
export const SET_TYPE_LABELS: Record<string, { short: string; color: string }> = {
  working: { short: "W", color: colors.foreground },
  warmup: { short: "WU", color: "#fbbf24" },
  dropset: { short: "D", color: "#f87171" },
  failure: { short: "F", color: "#f43f5e" },
}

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

/* ── Routine editor ── */

export const ROUTINE_NAME_IDEAS = ["Push Day", "Pull Day", "Leg Day", "Upper Body", "Lower Body", "Full Body"] as const

/** "3 sets · 8-12 reps · 135 lb": collapsed summary of a routine exercise. */
export function templateSetSummary(ex: TemplateExercise): string {
  const n = ex.setRows.length
  const reps = [...new Set(ex.setRows.map((r) => r.reps.trim()).filter(Boolean))]
  const weights = ex.setRows.map((r) => r.weight.trim())
  const parts = [`${n} set${n === 1 ? "" : "s"}`]
  if (reps.length > 0) parts.push(`${reps.join(" / ")} reps`)
  if (weights[0] && weights.every((w) => w === weights[0])) parts.push(`${weights[0]} lb`)
  return parts.join(" · ")
}
