import type { CommunityRecord } from "@/lib/community"

/** The curated lifts on Community's group PR board, in display order. */
export const PR_LIFTS = [
  { id: "bench", label: "Bench Press" },
  { id: "squat", label: "Squat" },
  { id: "deadlift", label: "Deadlift" },
  { id: "ohp", label: "Overhead Press" },
  { id: "tricepExtension", label: "Tricep Extension" },
  { id: "latPulldown", label: "Lat Pulldown" },
] as const

export type PrLiftId = (typeof PR_LIFTS)[number]["id"]

/**
 * Canonical names (after `prLiftNameKey`) for each lift: the lift itself plus the standard
 * barbell/cable entry the exercise library uses for the same movement. Specialty variations
 * (incline/decline/close-grip bench, front/box/hack/split squats, Romanian/sumo/trap-bar
 * deadlifts, seated/dumbbell/machine presses, grip-specific pulldowns, …) are deliberately
 * absent — an exact-name allowlist means anything not listed never matches.
 */
const LIFT_NAMES: Record<PrLiftId, readonly string[]> = {
  bench: [
    "bench press",
    "barbell bench press",
    "barbell bench press medium grip",
    "flat bench press",
    "flat barbell bench press",
  ],
  squat: ["squat", "back squat", "barbell squat", "barbell back squat", "barbell full squat"],
  deadlift: ["deadlift", "barbell deadlift", "conventional deadlift"],
  ohp: [
    "overhead press",
    "barbell overhead press",
    "standing overhead press",
    "ohp",
    "military press",
    "standing military press",
    "barbell military press",
    "barbell shoulder press",
  ],
  tricepExtension: ["tricep extension"],
  latPulldown: [
    "lat pulldown",
    "cable lat pulldown",
    "machine lat pulldown",
    "lat pulldown machine",
  ],
}

const LIFT_BY_NAME = new Map<string, PrLiftId>(
  Object.entries(LIFT_NAMES).flatMap(([id, names]) =>
    names.map((name) => [name, id as PrLiftId] as const),
  ),
)

/** Case/punctuation-insensitive key: "Lat Pull-Down" → "lat pulldown", "Triceps" → "tricep". */
export function prLiftNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\bpull down\b/g, "pulldown")
    .replace(/\btriceps\b/g, "tricep")
}

/** Which curated lift an exercise name counts toward, or null for everything else. */
export function matchPrLift(exerciseName: string): PrLiftId | null {
  return LIFT_BY_NAME.get(prLiftNameKey(exerciseName)) ?? null
}

export interface PrPodiumEntry {
  rank: number
  userId: string
  weight: number
  reps: number
  /** "yyyy-MM-dd" the best set was first logged. */
  day: string
  exercise: string
  machine: string | null
}

export interface PrLiftBoard {
  id: PrLiftId
  label: string
  podium: PrPodiumEntry[]
}

export interface CommunityPrsResponse {
  lifts: PrLiftBoard[]
}

export const PR_PODIUM_SIZE = 3

function better(a: PrPodiumEntry, b: PrPodiumEntry) {
  if (a.weight !== b.weight) return a.weight > b.weight
  if (a.reps !== b.reps) return a.reps > b.reps
  return a.day < b.day
}

/**
 * Top-three podium per curated lift from the record marks `communityRecords` already computes.
 * Each member's entry is their heaviest set (more reps, then earlier date, breaks ties). Only
 * plain loaded sets count ("total" basis) — per-hand, assisted, added and bodyweight loads
 * aren't comparable to a barbell number. Members tied on weight and reps share a rank.
 */
export function rankPrLifts(records: CommunityRecord[]): PrLiftBoard[] {
  const bests = new Map<PrLiftId, Map<string, PrPodiumEntry>>()
  for (const record of records) {
    if (record.basis !== "total" || !(record.best.weight > 0)) continue
    const lift = matchPrLift(record.exercise)
    if (!lift) continue
    const entry: PrPodiumEntry = {
      rank: 0,
      userId: record.userId,
      weight: record.best.weight,
      reps: record.best.reps,
      day: record.day,
      exercise: record.exercise,
      machine: record.machine,
    }
    const byUser = bests.get(lift) ?? new Map<string, PrPodiumEntry>()
    const current = byUser.get(record.userId)
    if (!current || better(entry, current)) byUser.set(record.userId, entry)
    bests.set(lift, byUser)
  }
  return PR_LIFTS.map(({ id, label }) => {
    const sorted = [...(bests.get(id)?.values() ?? [])].sort((a, b) =>
      better(a, b) ? -1 : better(b, a) ? 1 : a.userId.localeCompare(b.userId),
    )
    const podium = sorted.slice(0, PR_PODIUM_SIZE)
    podium.forEach((entry, index) => {
      const prev = podium[index - 1]
      entry.rank =
        prev && prev.weight === entry.weight && prev.reps === entry.reps ? prev.rank : index + 1
    })
    return { id, label, podium }
  })
}
