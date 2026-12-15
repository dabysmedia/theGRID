/**
 * The live workout's device memory. The web app keeps these in `localStorage` and reads them synchronously
 * (src/lib/workouts/progression-settings.ts, exercise-substitutions.ts, machine-selection.ts,
 * active-workout-ui-state.ts, src/lib/workout-rest-config.ts, plate-calculator.ts, app-preferences.ts).
 * AsyncStorage is asynchronous, so the same keys are loaded once into memory (`hydrateWorkoutStorage`) and
 * every function below then reads and writes that copy synchronously, writing through to the device.
 * The stored shapes and keys are the web's, so a value means the same thing on both.
 */
import AsyncStorage from "@react-native-async-storage/async-storage"

import { appPreferencesKey, DEFAULT_APP_PREFERENCES, parseAppPreferences, type AppPreferences } from "@/lib/app-preferences"
import { DEFAULT_BAR_WEIGHT_LB } from "@/lib/plate-calculator"
import { DEFAULT_WORKOUT_REST, type WorkoutRestConfig } from "@/lib/workout-rest-config"
import {
  activeWorkoutUiKey,
  parseActiveWorkoutUiState,
  type ActiveWorkoutUiState,
} from "@/lib/workouts/active-workout-ui-state"
import type { SubstitutionStore } from "@/lib/workouts/exercise-substitutions"
import {
  machineSelectionFromPick,
  type MachineMemoryEntry,
  type MachineMemoryStore,
} from "@/lib/workouts/machine-selection"
import { normalizeExerciseKey } from "@/lib/workouts/progressive-overload"
import {
  DEFAULT_PROGRESSION_PREFS,
  type ExerciseProgressionOverride,
  type ProgressionPrefs,
} from "@/lib/workouts/progression-settings"

const PROGRESSION_KEY = "thegrid:workout-progression"
const SUBSTITUTIONS_KEY = "thegrid:exercise-substitutions"
const MACHINE_KEY = "thegrid:machine-selection"
const REST_KEY = "thegrid:workout-rest"
const BAR_WEIGHT_KEY = "thegrid_workout_bar_weight_lb"
const SHARED_KEYS = [PROGRESSION_KEY, SUBSTITUTIONS_KEY, MACHINE_KEY, REST_KEY, BAR_WEIGHT_KEY]

const memory = new Map<string, string | null>()
let sharedLoad: Promise<void> | null = null

async function loadKeys(keys: string[]): Promise<void> {
  const missing = keys.filter((key) => !memory.has(key))
  if (missing.length === 0) return
  try {
    const pairs = await AsyncStorage.multiGet(missing)
    for (const [key, value] of pairs) if (!memory.has(key)) memory.set(key, value)
  } catch {
    // Unreadable storage behaves like empty storage: defaults, and writes still apply for this run.
    for (const key of missing) if (!memory.has(key)) memory.set(key, null)
  }
}

/**
 * Load the workout's stored values into memory. Await it before starting a session or mounting the live
 * workout (which also awaits it itself); pass the session and profile to include their own keys.
 */
export function hydrateWorkoutStorage(options?: { sessionId?: string | null; userId?: string | null }): Promise<void> {
  if (!sharedLoad) sharedLoad = loadKeys(SHARED_KEYS)
  const own = [
    ...(options?.sessionId ? [activeWorkoutUiKey(options.sessionId)] : []),
    ...(options?.userId ? [appPreferencesKey(options.userId)] : []),
  ]
  return own.length > 0 ? Promise.all([sharedLoad, loadKeys(own)]).then(() => undefined) : sharedLoad
}

function read(key: string): string | null {
  return memory.get(key) ?? null
}

function write(key: string, value: string): void {
  memory.set(key, value)
  AsyncStorage.setItem(key, value).catch(() => {})
}

function remove(key: string): void {
  memory.set(key, null)
  AsyncStorage.removeItem(key).catch(() => {})
}

function readJson(key: string): unknown {
  const raw = read(key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value)
}

/* ── Progressive overload coach preferences ── */

export function loadProgressionPrefs(): ProgressionPrefs {
  const parsed = readJson(PROGRESSION_KEY)
  if (!isRecord(parsed)) return DEFAULT_PROGRESSION_PREFS
  return {
    effortScale: parsed.effortScale === "rpe" ? "rpe" : "rir",
    coachEnabled: typeof parsed.coachEnabled === "boolean" ? parsed.coachEnabled : true,
    exercises: isRecord(parsed.exercises)
      ? { ...(parsed.exercises as Record<string, ExerciseProgressionOverride>) }
      : {},
  }
}

export function saveProgressionPrefs(patch: Partial<Omit<ProgressionPrefs, "exercises">>): ProgressionPrefs {
  const current = loadProgressionPrefs()
  const next: ProgressionPrefs = {
    ...current,
    ...(patch.effortScale !== undefined ? { effortScale: patch.effortScale } : {}),
    ...(patch.coachEnabled !== undefined ? { coachEnabled: patch.coachEnabled } : {}),
  }
  write(PROGRESSION_KEY, JSON.stringify(next))
  return next
}

export function saveExerciseOverride(
  exerciseName: string,
  patch: ExerciseProgressionOverride | null,
): ProgressionPrefs {
  const current = loadProgressionPrefs()
  const key = normalizeExerciseKey(exerciseName)
  const exercises = { ...current.exercises }
  if (patch == null) delete exercises[key]
  else exercises[key] = { ...exercises[key], ...patch }
  const next: ProgressionPrefs = { ...current, exercises }
  write(PROGRESSION_KEY, JSON.stringify(next))
  return next
}

/* ── Remembered exercise swaps ── */

const MAX_RECENT_SUBSTITUTES = 6

function loadSubstitutionStore(): SubstitutionStore {
  const parsed = readJson(SUBSTITUTIONS_KEY)
  if (!isRecord(parsed)) return { byFrom: {}, bySlot: {} }
  return {
    byFrom: isRecord(parsed.byFrom) ? { ...(parsed.byFrom as SubstitutionStore["byFrom"]) } : {},
    bySlot: isRecord(parsed.bySlot) ? { ...(parsed.bySlot as SubstitutionStore["bySlot"]) } : {},
  }
}

function pushRecent(list: string[], name: string): string[] {
  const key = normalizeExerciseKey(name)
  return [name, ...list.filter((entry) => normalizeExerciseKey(entry) !== key)].slice(0, MAX_RECENT_SUBSTITUTES)
}

/** Record a swap so future sessions and pickers can reuse it. */
export function rememberSubstitution(input: {
  fromName: string
  toName: string
  templateId?: string | null
  templateExerciseId?: string | null
}): void {
  const store = loadSubstitutionStore()
  const fromKey = normalizeExerciseKey(input.fromName)
  const now = Date.now()
  const previous = store.byFrom[fromKey]
  store.byFrom[fromKey] = {
    fromKey,
    fromName: input.fromName,
    toName: input.toName,
    recentTo: pushRecent(previous?.recentTo ?? [], input.toName),
    useCount: (previous?.useCount ?? 0) + 1,
    lastUsedAt: now,
  }
  if (input.templateId && input.templateExerciseId) {
    const slotKey = `${input.templateId}:${input.templateExerciseId}`
    const slotPrevious = store.bySlot[slotKey]
    store.bySlot[slotKey] = {
      templateId: input.templateId,
      templateExerciseId: input.templateExerciseId,
      fromName: input.fromName,
      toName: input.toName,
      recentTo: pushRecent(slotPrevious?.recentTo ?? [], input.toName),
      useCount: (slotPrevious?.useCount ?? 0) + 1,
      lastUsedAt: now,
    }
  }
  write(SUBSTITUTIONS_KEY, JSON.stringify(store))
}

/** Preferred substitute for a template slot (the slot wins over the name). */
export function getPreferredSubstitute(input: {
  fromName: string
  templateId?: string | null
  templateExerciseId?: string | null
}): { toName: string; recentTo: string[] } | null {
  const store = loadSubstitutionStore()
  if (input.templateId && input.templateExerciseId) {
    const slot = store.bySlot[`${input.templateId}:${input.templateExerciseId}`]
    if (slot?.toName) return { toName: slot.toName, recentTo: slot.recentTo }
  }
  const byName = store.byFrom[normalizeExerciseKey(input.fromName)]
  if (byName?.toName) return { toName: byName.toName, recentTo: byName.recentTo }
  return null
}

/** Recent substitutes for the swap picker (newest first). */
export function getRecentSubstitutes(input: {
  fromName: string
  templateId?: string | null
  templateExerciseId?: string | null
}): string[] {
  return getPreferredSubstitute(input)?.recentTo ?? []
}

/* ── Remembered machines ── */

function loadMachineMemory(): MachineMemoryStore {
  const parsed = readJson(MACHINE_KEY)
  return isRecord(parsed) ? { ...(parsed as MachineMemoryStore) } : {}
}

export function rememberMachineSelection(input: {
  exerciseName: string
  machineId?: string | null
  machineName?: string | null
}): void {
  const exerciseName = input.exerciseName.trim()
  if (!exerciseName) return
  const selection = machineSelectionFromPick(input)
  const exerciseKey = normalizeExerciseKey(exerciseName)
  const store = loadMachineMemory()
  const previous = store[exerciseKey]
  write(
    MACHINE_KEY,
    JSON.stringify({
      ...store,
      [exerciseKey]: {
        exerciseName,
        exerciseKey,
        machineId: selection.machineId,
        machineName: selection.machineName,
        lastUsedAt: Date.now(),
        useCount: (previous?.useCount ?? 0) + 1,
      },
    }),
  )
}

export function getRememberedMachine(exerciseName: string): MachineMemoryEntry | null {
  return loadMachineMemory()[normalizeExerciseKey(exerciseName)] ?? null
}

/* ── Rest timer ── */

function clampRestSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_WORKOUT_REST.seconds
  return Math.min(600, Math.max(15, Math.round(seconds)))
}

export function loadWorkoutRestConfig(): WorkoutRestConfig {
  const parsed = readJson(REST_KEY)
  if (!isRecord(parsed)) return DEFAULT_WORKOUT_REST
  return {
    enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_WORKOUT_REST.enabled,
    seconds: clampRestSeconds(typeof parsed.seconds === "number" ? parsed.seconds : DEFAULT_WORKOUT_REST.seconds),
  }
}

export function saveWorkoutRestConfig(patch: Partial<WorkoutRestConfig>): WorkoutRestConfig {
  const current = loadWorkoutRestConfig()
  const next: WorkoutRestConfig = {
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    seconds: patch.seconds !== undefined ? clampRestSeconds(patch.seconds) : current.seconds,
  }
  write(REST_KEY, JSON.stringify(next))
  return next
}

/* ── Screen state of a live session (queue position, rest timer, typed cells) ── */

export function loadActiveWorkoutUiState(sessionId: string): ActiveWorkoutUiState | null {
  return parseActiveWorkoutUiState(read(activeWorkoutUiKey(sessionId)))
}

export function saveActiveWorkoutUiState(sessionId: string, state: ActiveWorkoutUiState): void {
  write(activeWorkoutUiKey(sessionId), JSON.stringify(state))
}

/** Call when a session is finished or discarded, as the web page does. */
export function clearActiveWorkoutUiState(sessionId: string): void {
  remove(activeWorkoutUiKey(sessionId))
}

/* ── Plate calculator bar ── */

export function loadBarWeightLb(): number {
  const value = parseFloat(read(BAR_WEIGHT_KEY) ?? "")
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_BAR_WEIGHT_LB
}

export function saveBarWeightLb(lb: number): void {
  if (Number.isFinite(lb) && lb > 0) write(BAR_WEIGHT_KEY, String(lb))
}

/* ── App experience preferences (Settings → App experience): keep awake, haptics ── */

export function readAppPreferences(userId: string | null | undefined): AppPreferences {
  if (!userId) return DEFAULT_APP_PREFERENCES
  return parseAppPreferences(read(appPreferencesKey(userId)))
}
