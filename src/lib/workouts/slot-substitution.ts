/**
 * Routine slots and in-session swaps.
 *
 * A routine (WorkoutTemplate) exercise is a *slot*. When the user swaps a slot's
 * movement during a live workout, the session records the movement actually
 * performed (`name`) plus the slot it replaced (`originalName`,
 * `templateExerciseId`), and the routine remembers the swap as the slot's
 * `preferredSubstituteName` so the next session starts on it.
 *
 * Both the routine-launch path (client `startSession`) and the scheduled-plan
 * path (server PUT planned → active) must honour that preference, or a plan
 * keeps re-serving the original movement after every swap.
 */

export interface SlotLike {
  id?: unknown
  name?: unknown
  preferredSubstituteName?: unknown
  recentSubstitutes?: unknown
}

export interface PickedMovement {
  name: string
  primaryMuscles?: unknown
  secondaryMuscles?: unknown
  category?: string
}

export interface SwappableExercise {
  id: string
  name: string
  sets: unknown[]
  templateExerciseId?: string
  originalName?: string
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function parseList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (typeof value !== "string") return []
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** The movement a slot should start on, or null when it has no substitute. */
export function preferredSubstituteFor(slot: SlotLike | null | undefined): string | null {
  if (!slot) return null
  const slotName = text(slot.name).toLowerCase()
  const preferred = text(slot.preferredSubstituteName)
  const recent = Array.isArray(slot.recentSubstitutes) ? text(slot.recentSubstitutes[0]) : ""
  const pick = preferred || recent
  if (!pick || pick.toLowerCase() === slotName) return null
  return pick
}

/**
 * Turn a scheduled plan's exercises (already normalized to live `sets`) into the
 * exercises a live session starts with: every exercise is tagged with the slot
 * it came from, and a slot with a remembered substitute starts on that
 * substitute. The routine's current slot wins over the plan's snapshot, since a
 * plan is copied from its routine when scheduled, possibly before the swap.
 *
 * A substituted movement drops the slot's machine: that machine belongs to the
 * planned movement, and the live screen applies the substitute's own
 * remembered machine on load.
 */
export function applySlotSubstitutesToPlan<T extends { id: string; name: string }>(
  planExercises: T[],
  routineExercises?: unknown,
): T[] {
  const routineSlots = new Map<string, SlotLike>()
  for (const raw of parseList(routineExercises)) {
    if (raw == null || typeof raw !== "object") continue
    const slot = raw as SlotLike
    const id = text(slot.id)
    if (id) routineSlots.set(id, slot)
  }

  return planExercises.map((exercise) => {
    const record = exercise as T & SlotLike & { originalName?: unknown }
    // Already a live exercise (e.g. a recovered session) — leave it alone.
    if (text(record.originalName)) return exercise
    const slotName = exercise.name
    const slot = routineSlots.get(exercise.id) ?? record
    const substitute = preferredSubstituteFor({ ...slot, name: slotName })
    if (!substitute) {
      return { ...exercise, templateExerciseId: exercise.id, originalName: slotName }
    }
    return {
      ...exercise,
      name: substitute,
      templateExerciseId: exercise.id,
      originalName: slotName,
      machineId: null,
      machineName: null,
    }
  })
}

/**
 * Replace one live exercise with a different movement. The new movement starts
 * with the same number of empty working sets and keeps the slot it replaced, so
 * the saved record names the movement actually performed while the routine can
 * still remember which slot was swapped.
 */
export function swapSessionExercise<T extends SwappableExercise>(
  list: T[],
  exerciseId: string,
  picked: PickedMovement,
  options: {
    newId: string
    makeSetId: () => string
    machine?: { machineId: string | null; machineName: string | null }
  },
): T[] {
  return list.map((exercise) => {
    if (exercise.id !== exerciseId) return exercise
    const count = Math.max(1, exercise.sets.length)
    return {
      id: options.newId,
      name: picked.name,
      notes: "",
      primaryMuscles: picked.primaryMuscles,
      secondaryMuscles: picked.secondaryMuscles,
      category: picked.category,
      machineId: options.machine?.machineId ?? null,
      machineName: options.machine?.machineName ?? null,
      sets: Array.from({ length: count }, (_, index) => ({
        id: options.makeSetId(),
        setNumber: index + 1,
        weight: null,
        reps: null,
        type: "working",
        completed: false,
      })),
      templateExerciseId: exercise.templateExerciseId,
      originalName: exercise.originalName || exercise.name,
    } as unknown as T
  })
}
