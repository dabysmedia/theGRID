/**
 * Exercise picker browsing model — pure helpers behind the Add / Swap exercise
 * picker on the workouts page.
 *
 * The library's muscle tags are flat ("Lats", "Upper Back", "Biceps", …). The
 * picker presents them as a two-level hierarchy (muscle group → sub-muscle)
 * without touching the library data: every exercise is filed under the group
 * of its first primary muscle, and anything unrecognized lands in "Other" so
 * the full library always stays reachable.
 */
import type { ApiExercise } from "./exercise-library"
import {
  isCompoundMovement,
  rankExercisesForPicker,
  type ExerciseFrequency,
  type WorkoutFocus,
} from "./free-form-recommender"
import { normalizeExerciseKey } from "./progressive-overload"

export type PickerGroupId =
  | "chest"
  | "back"
  | "shoulders"
  | "arms"
  | "legs"
  | "core"
  | "other"

export interface PickerGroupDefinition {
  id: PickerGroupId
  label: string
  /** Sub-muscle names as they appear in the library, in display order. */
  subMuscles: readonly string[]
}

export const PICKER_GROUPS: readonly PickerGroupDefinition[] = [
  { id: "chest", label: "Chest", subMuscles: ["Chest"] },
  {
    id: "back",
    label: "Back",
    subMuscles: ["Lats", "Upper Back", "Rhomboids", "Trapezius", "Lower Back", "Back"],
  },
  { id: "shoulders", label: "Shoulders", subMuscles: ["Shoulders"] },
  { id: "arms", label: "Arms", subMuscles: ["Biceps", "Triceps", "Forearms", "Arms"] },
  {
    id: "legs",
    label: "Legs",
    subMuscles: [
      "Quadriceps",
      "Hamstrings",
      "Glutes",
      "Calves",
      "Adductors",
      "Abductors",
      "Legs",
    ],
  },
  { id: "core", label: "Core", subMuscles: ["Abdominals", "Obliques", "Core"] },
  { id: "other", label: "Other", subMuscles: [] },
]

const GROUP_BY_ID = new Map(PICKER_GROUPS.map((g) => [g.id, g]))

/** Sub-muscle label for exercises with no primary muscle tagged. */
export const UNTAGGED_SUB_MUSCLE = "Untagged"

/** Lower-cased muscle name (or common alias) → group. */
const MUSCLE_TO_GROUP: Record<string, PickerGroupId> = (() => {
  const map: Record<string, PickerGroupId> = {}
  for (const g of PICKER_GROUPS) {
    for (const m of g.subMuscles) map[m.toLowerCase()] = g.id
  }
  const aliases: Record<string, PickerGroupId> = {
    pecs: "chest",
    pectorals: "chest",
    "middle back": "back",
    traps: "back",
    erectors: "back",
    deltoids: "shoulders",
    delts: "shoulders",
    forearm: "arms",
    quads: "legs",
    hamstring: "legs",
    gluteal: "legs",
    abs: "core",
  }
  return { ...map, ...aliases }
})()

export function pickerGroupDefinition(id: PickerGroupId): PickerGroupDefinition {
  return GROUP_BY_ID.get(id) ?? GROUP_BY_ID.get("other")!
}

/** Group a muscle name belongs to; unknown muscles fall into "other". */
export function pickerGroupForMuscle(name: string | null | undefined): PickerGroupId {
  const key = name?.trim().toLowerCase()
  if (!key) return "other"
  return MUSCLE_TO_GROUP[key] ?? "other"
}

/** Sub-muscle an exercise is filed under (its first primary muscle). */
export function exerciseSubMuscle(ex: Pick<ApiExercise, "primaryMuscles">): string {
  return ex.primaryMuscles[0]?.name?.trim() || UNTAGGED_SUB_MUSCLE
}

export function exercisePickerGroup(ex: Pick<ApiExercise, "primaryMuscles">): PickerGroupId {
  return pickerGroupForMuscle(ex.primaryMuscles[0]?.name)
}

export interface PickerSubMuscleSummary {
  name: string
  count: number
  color: string | null
}

export interface PickerGroupSummary {
  id: PickerGroupId
  label: string
  count: number
  /** Sub-muscles that actually have exercises, in display order. */
  subMuscles: PickerSubMuscleSummary[]
  /** Swatch color (first sub-muscle's library color). */
  color: string | null
}

/**
 * Groups present in the library with counts. Empty groups are dropped; every
 * exercise is counted exactly once, so the counts sum to the library size.
 */
export function summarizePickerGroups(library: readonly ApiExercise[]): PickerGroupSummary[] {
  const bySub = new Map<PickerGroupId, Map<string, PickerSubMuscleSummary>>()
  for (const ex of library) {
    const group = exercisePickerGroup(ex)
    const sub = exerciseSubMuscle(ex)
    if (!bySub.has(group)) bySub.set(group, new Map())
    const subs = bySub.get(group)!
    const prev = subs.get(sub)
    if (prev) prev.count += 1
    else subs.set(sub, { name: sub, count: 1, color: ex.primaryMuscles[0]?.color ?? null })
  }

  const out: PickerGroupSummary[] = []
  for (const def of PICKER_GROUPS) {
    const subs = bySub.get(def.id)
    if (!subs || subs.size === 0) continue
    const ordered = orderSubMuscles(def, Array.from(subs.values()))
    out.push({
      id: def.id,
      label: def.label,
      count: ordered.reduce((sum, s) => sum + s.count, 0),
      subMuscles: ordered,
      color: ordered.find((s) => s.color)?.color ?? null,
    })
  }
  return out
}

function orderSubMuscles(
  def: PickerGroupDefinition,
  subs: PickerSubMuscleSummary[],
): PickerSubMuscleSummary[] {
  const rank = (name: string) => {
    const i = def.subMuscles.findIndex((m) => m.toLowerCase() === name.toLowerCase())
    return i === -1 ? def.subMuscles.length : i
  }
  return [...subs].sort((a, b) => {
    const ra = rank(a.name)
    const rb = rank(b.name)
    if (ra !== rb) return ra - rb
    if (a.name === UNTAGGED_SUB_MUSCLE) return 1
    if (b.name === UNTAGGED_SUB_MUSCLE) return -1
    return a.name.localeCompare(b.name)
  })
}

/* ── Context: which groups does the current workout / routine target? ── */

const FOCUS_GROUPS: Record<WorkoutFocus, PickerGroupId[]> = {
  chest: ["chest"],
  back: ["back"],
  shoulders: ["shoulders"],
  arms: ["arms"],
  legs: ["legs"],
  lower: ["legs"],
  shoulders_arms: ["shoulders", "arms"],
  push: ["chest", "shoulders", "arms"],
  pull: ["back", "arms"],
  upper: ["chest", "back", "shoulders", "arms"],
  full_body: [],
}

export function pickerGroupsForFocus(focus: WorkoutFocus | null | undefined): PickerGroupId[] {
  if (!focus) return []
  return [...(FOCUS_GROUPS[focus] ?? [])]
}

/** Word patterns in a workout / routine name or tag → the groups they imply. */
const TEXT_FOCUS_RULES: Array<{ pattern: RegExp; groups: PickerGroupId[] }> = [
  { pattern: /\bfull[\s-]*body\b|\btotal[\s-]*body\b/, groups: [] },
  { pattern: /\bpush\b/, groups: FOCUS_GROUPS.push },
  { pattern: /\bpull\b/, groups: FOCUS_GROUPS.pull },
  { pattern: /\bupper\b/, groups: FOCUS_GROUPS.upper },
  { pattern: /\bchest\b|\bpecs?\b/, groups: ["chest"] },
  { pattern: /\bback\b|\blats?\b/, groups: ["back"] },
  { pattern: /\bshoulders?\b|\bdelts?\b/, groups: ["shoulders"] },
  { pattern: /\barms?\b|\bbiceps?\b|\btriceps?\b|\bbis\b|\btris\b/, groups: ["arms"] },
  {
    pattern: /\blegs?\b|\blower\b|\bquads?\b|\bhamstrings?\b|\bglutes?\b|\bcalves\b/,
    groups: ["legs"],
  },
  { pattern: /\bcore\b|\babs\b|\bab\b|\babdominals?\b/, groups: ["core"] },
]

/**
 * Infer target muscle groups from free text such as a session name
 * ("Push workout", "Back & Biceps") or routine tags. Returns [] when nothing
 * recognizable is found or the text says full body.
 */
export function inferPickerGroupsFromText(
  text: string | readonly (string | null | undefined)[] | null | undefined,
): PickerGroupId[] {
  const raw = Array.isArray(text) ? text.filter(Boolean).join(" ") : (text ?? "")
  const haystack = String(raw).toLowerCase()
  if (!haystack.trim()) return []
  if (TEXT_FOCUS_RULES[0].pattern.test(haystack)) return []
  const out: PickerGroupId[] = []
  for (const rule of TEXT_FOCUS_RULES.slice(1)) {
    if (!rule.pattern.test(haystack)) continue
    for (const g of rule.groups) if (!out.includes(g)) out.push(g)
  }
  return out
}

export type PickerInitialView =
  | { kind: "home" }
  | { kind: "group"; groupId: PickerGroupId; preferredSub: string | null }

/**
 * Where the picker should open. A swap knows the exercise being replaced, so
 * it opens on that exercise's group; a workout / routine with exactly one
 * focus group opens on that group. Otherwise it opens on the usual list.
 */
export function resolvePickerInitialView(opts: {
  focusMuscle?: string | null
  focusGroups?: readonly PickerGroupId[] | null
  availableGroups?: readonly PickerGroupId[] | null
}): PickerInitialView {
  const available = opts.availableGroups ? new Set(opts.availableGroups) : null
  const usable = (g: PickerGroupId) => !available || available.has(g)

  const muscle = opts.focusMuscle?.trim()
  if (muscle) {
    const groupId = pickerGroupForMuscle(muscle)
    if (usable(groupId)) {
      return { kind: "group", groupId, preferredSub: muscle }
    }
  }
  const groups = (opts.focusGroups ?? []).filter((g) => g !== "other" && usable(g))
  if (groups.length === 1) {
    return { kind: "group", groupId: groups[0], preferredSub: null }
  }
  return { kind: "home" }
}

/* ── Lists ── */

/** Well-known starting lifts offered when there's no workout history yet. */
const STARTER_NAMES = [
  "Barbell Bench Press",
  "Bench Press",
  "Lat Pulldown",
  "Pull Down",
  "Barbell Row",
  "Barbell Bent Over Row",
  "Overhead Press",
  "Dumbbell Shoulder Press",
  "Back Squat",
  "Squat",
  "Romanian Deadlift",
  "Deadlift",
  "Leg Press",
  "Pull-Ups",
]

/** Up to `limit` familiar compound lifts, one per movement where possible. */
export function starterExercises(
  library: readonly ApiExercise[],
  opts?: { limit?: number; excludeKeys?: ReadonlySet<string> },
): ApiExercise[] {
  const limit = opts?.limit ?? 6
  const exclude = opts?.excludeKeys ?? new Set<string>()
  const byKey = new Map<string, ApiExercise>()
  for (const ex of library) {
    const key = normalizeExerciseKey(ex.name)
    if (!byKey.has(key)) byKey.set(key, ex)
  }
  const out: ApiExercise[] = []
  const usedGroups = new Map<PickerGroupId, number>()
  for (const name of STARTER_NAMES) {
    if (out.length >= limit) break
    const hit = byKey.get(normalizeExerciseKey(name))
    if (!hit) continue
    const key = normalizeExerciseKey(hit.name)
    if (exclude.has(key) || out.some((e) => normalizeExerciseKey(e.name) === key)) continue
    const group = exercisePickerGroup(hit)
    /* Keep the starter list balanced: at most two per group. */
    if ((usedGroups.get(group) ?? 0) >= 2) continue
    usedGroups.set(group, (usedGroups.get(group) ?? 0) + 1)
    out.push(hit)
  }
  return out
}

/** Frequency-ranked exercises the user has actually logged (≥1 session). */
export function usualExercises(
  library: readonly ApiExercise[],
  freq: ReadonlyMap<string, ExerciseFrequency>,
  opts?: {
    limit?: number
    groupId?: PickerGroupId | null
    subMuscle?: string | null
    excludeKeys?: ReadonlySet<string>
  },
): ApiExercise[] {
  const limit = opts?.limit ?? 8
  const exclude = opts?.excludeKeys ?? new Set<string>()
  const seen = new Set<string>()
  const out: ApiExercise[] = []
  for (const ex of rankExercisesForPicker([...library], freq as Map<string, ExerciseFrequency>)) {
    if (out.length >= limit) break
    const key = normalizeExerciseKey(ex.name)
    if ((freq.get(key)?.sessionCount ?? 0) < 1) break // ranked: no more history after this
    if (exclude.has(key) || seen.has(key)) continue
    if (opts?.groupId && exercisePickerGroup(ex) !== opts.groupId) continue
    if (opts?.subMuscle && exerciseSubMuscle(ex) !== opts.subMuscle) continue
    seen.add(key)
    out.push(ex)
  }
  return out
}

export interface PickerSection {
  key: string
  title: string
  exercises: ApiExercise[]
}

function compoundFirst(list: ApiExercise[]): ApiExercise[] {
  return [...list].sort((a, b) => {
    const ca = isCompoundMovement(a.name, a.primaryMuscles[0]?.name) ? 1 : 0
    const cb = isCompoundMovement(b.name, b.primaryMuscles[0]?.name) ? 1 : 0
    if (cb !== ca) return cb - ca
    return a.name.localeCompare(b.name)
  })
}

function splitByMovementType(prefix: string, list: ApiExercise[]): PickerSection[] {
  const compounds: ApiExercise[] = []
  const isolations: ApiExercise[] = []
  for (const ex of list) {
    if (isCompoundMovement(ex.name, ex.primaryMuscles[0]?.name)) compounds.push(ex)
    else isolations.push(ex)
  }
  const sort = (l: ApiExercise[]) => [...l].sort((a, b) => a.name.localeCompare(b.name))
  const out: PickerSection[] = []
  if (compounds.length > 0) {
    out.push({ key: `${prefix}:compound`, title: "Compound lifts", exercises: sort(compounds) })
  }
  if (isolations.length > 0) {
    out.push({
      key: `${prefix}:isolation`,
      title: compounds.length > 0 ? "Isolation & accessories" : "Exercises",
      exercises: sort(isolations),
    })
  }
  return out
}

/**
 * Library sections for one group. With several sub-muscles on screen, one
 * section per sub-muscle (the preferred one first); with a single sub-muscle,
 * split into compound vs. isolation so it isn't one undifferentiated list.
 * Every matching exercise not in `excludeKeys` appears exactly once.
 */
export function groupLibrarySections(
  library: readonly ApiExercise[],
  groupId: PickerGroupId,
  opts?: {
    subMuscle?: string | null
    preferredSub?: string | null
    excludeKeys?: ReadonlySet<string>
  },
): PickerSection[] {
  const exclude = opts?.excludeKeys ?? new Set<string>()
  const bySub = new Map<string, ApiExercise[]>()
  for (const ex of library) {
    if (exercisePickerGroup(ex) !== groupId) continue
    const sub = exerciseSubMuscle(ex)
    if (opts?.subMuscle && sub !== opts.subMuscle) continue
    if (exclude.has(normalizeExerciseKey(ex.name))) continue
    if (!bySub.has(sub)) bySub.set(sub, [])
    bySub.get(sub)!.push(ex)
  }
  if (bySub.size === 0) return []
  if (bySub.size === 1) {
    const [[sub, list]] = Array.from(bySub.entries())
    return splitByMovementType(sub, list)
  }

  const def = pickerGroupDefinition(groupId)
  const preferred = opts?.preferredSub?.trim().toLowerCase() ?? null
  const ordered = orderSubMuscles(
    def,
    Array.from(bySub.entries()).map(([name, list]) => ({ name, count: list.length, color: null })),
  ).sort((a, b) => {
    if (!preferred) return 0
    const pa = a.name.toLowerCase() === preferred ? 0 : 1
    const pb = b.name.toLowerCase() === preferred ? 0 : 1
    return pa - pb
  })
  return ordered.map((s) => ({
    key: s.name,
    title: s.name,
    exercises: compoundFirst(bySub.get(s.name)!),
  }))
}

/**
 * Full-library search: every query word must appear in the name. Results are
 * ranked (name starts with the query, then history, then compounds) and
 * sectioned by muscle group.
 */
export function searchPickerLibrary(
  library: readonly ApiExercise[],
  query: string,
  freq?: ReadonlyMap<string, ExerciseFrequency>,
): PickerSection[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const words = q.split(/\s+/).filter(Boolean)
  const hits = library.filter((ex) => {
    const name = ex.name.toLowerCase()
    return words.every((w) => name.includes(w))
  })
  const score = (ex: ApiExercise) => {
    const name = ex.name.toLowerCase()
    if (name === q) return 3
    if (name.startsWith(q)) return 2
    if (name.split(/[\s-]+/).some((part) => part.startsWith(words[0]))) return 1
    return 0
  }
  hits.sort((a, b) => {
    const sa = score(a)
    const sb = score(b)
    if (sb !== sa) return sb - sa
    const fa = freq?.get(normalizeExerciseKey(a.name))?.sessionCount ?? 0
    const fb = freq?.get(normalizeExerciseKey(b.name))?.sessionCount ?? 0
    if (fb !== fa) return fb - fa
    const ca = isCompoundMovement(a.name, a.primaryMuscles[0]?.name) ? 1 : 0
    const cb = isCompoundMovement(b.name, b.primaryMuscles[0]?.name) ? 1 : 0
    if (cb !== ca) return cb - ca
    return a.name.localeCompare(b.name)
  })

  /* Sections appear in the order of their best-ranked hit. */
  const sections = new Map<PickerGroupId, ApiExercise[]>()
  for (const ex of hits) {
    const g = exercisePickerGroup(ex)
    if (!sections.has(g)) sections.set(g, [])
    sections.get(g)!.push(ex)
  }
  return Array.from(sections.entries()).map(([id, exercises]) => ({
    key: id,
    title: pickerGroupDefinition(id).label,
    exercises,
  }))
}
