/**
 * Read-only helpers for browsing routines (`WorkoutTemplate` rows): parsing the
 * JSON columns, one-line summaries, and tag / text filtering for the hub list.
 */

export interface RoutineExerciseLike {
  id?: string
  name: string
  notes?: string
  setRows?: Array<{ id?: string; weight?: string; reps?: string }>
  /** Legacy routines only (pre-`setRows`). */
  targetSets?: number
  targetReps?: string
  primaryMuscles?: Array<{ name: string; color?: string; code?: string }>
}

export interface RoutineLike {
  id: string
  name: string
  exercises: string | RoutineExerciseLike[]
  tags?: string | string[] | null
}

const MAX_TAGS = 12

export function parseRoutineExercises(
  raw: string | RoutineExerciseLike[] | null | undefined,
): RoutineExerciseLike[] {
  if (Array.isArray(raw)) return raw
  if (typeof raw !== "string") return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as RoutineExerciseLike[]) : []
  } catch {
    return []
  }
}

export function parseRoutineTags(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t).trim()).filter(Boolean))].slice(0, MAX_TAGS)
  }
  if (raw == null || raw === "") return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) return parseRoutineTags(parsed as string[])
  } catch {
    /* fall through to the comma-separated legacy form */
  }
  if (raw.includes(",")) {
    return [
      ...new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].slice(0, MAX_TAGS)
  }
  return []
}

/** "Bench Press · Incline Press +3" style one-liner. */
export function routinePreview(exercises: RoutineExerciseLike[]): string {
  if (exercises.length === 0) return "No exercises"
  if (exercises.length <= 2) return exercises.map((e) => e.name).join(" · ")
  return `${exercises[0].name} · ${exercises[1].name} +${exercises.length - 2}`
}

export function routineSetCount(exercise: RoutineExerciseLike): number {
  if (Array.isArray(exercise.setRows) && exercise.setRows.length > 0) {
    return exercise.setRows.length
  }
  if (typeof exercise.targetSets === "number" && Number.isFinite(exercise.targetSets)) {
    return Math.max(1, exercise.targetSets)
  }
  return 3
}

/** Most-trained primary muscles in a routine, most frequent first. */
export function routineMuscleGroups(exercises: RoutineExerciseLike[], limit = 3): string[] {
  const counts = new Map<string, { name: string; count: number; first: number }>()
  let position = 0
  for (const exercise of exercises) {
    for (const muscle of exercise.primaryMuscles ?? []) {
      const name = String(muscle?.name ?? "").trim()
      if (!name) continue
      const key = name.toLowerCase()
      const hit = counts.get(key)
      if (hit) hit.count += 1
      else counts.set(key, { name, count: 1, first: position })
      position += 1
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, Math.max(0, limit))
    .map((entry) => entry.name)
}

/** Distinct tags across routines (case-insensitive), most used first. */
export function routineTagCounts(
  routines: RoutineLike[],
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, { tag: string; count: number }>()
  for (const routine of routines) {
    const seen = new Set<string>()
    for (const tag of parseRoutineTags(routine.tags)) {
      const key = tag.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const hit = counts.get(key)
      if (hit) hit.count += 1
      else counts.set(key, { tag, count: 1 })
    }
  }
  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.tag.localeCompare(b.tag),
  )
}

/**
 * Filter routines by tag (exact, case-insensitive) and free text (matches the
 * routine name, a tag, or any exercise name). List order is preserved.
 */
export function filterRoutines<T extends RoutineLike>(
  routines: T[],
  filter: { query?: string | null; tag?: string | null },
): T[] {
  const query = (filter.query ?? "").trim().toLowerCase()
  const tag = (filter.tag ?? "").trim().toLowerCase()
  if (!query && !tag) return routines
  return routines.filter((routine) => {
    const tags = parseRoutineTags(routine.tags).map((t) => t.toLowerCase())
    if (tag && !tags.includes(tag)) return false
    if (!query) return true
    if (routine.name.toLowerCase().includes(query)) return true
    if (tags.some((t) => t.includes(query))) return true
    return parseRoutineExercises(routine.exercises).some((exercise) =>
      String(exercise?.name ?? "").toLowerCase().includes(query),
    )
  })
}
