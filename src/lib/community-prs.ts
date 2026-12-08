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
 * How each curated lift is recognised in the names members actually log. A name counts when,
 * after dropping the lift's neutral qualifiers (equipment, grip width, stance, "standing", …),
 * what's left is exactly one of the lift's core movements — so "Pull-Down", "Wide-Grip Lat
 * Pulldown", "Smith Machine Squat" and "Machine Triceps Extension" all land on their lift.
 *
 * Words that change the movement are deliberately not qualifiers, so names carrying them never
 * match: incline/decline/close-grip/guillotine bench, front/split/box/hack/goblet squats,
 * Romanian/stiff-legged/trap-bar/deficit deadlifts, Arnold/push presses, pushdowns,
 * straight-arm pulldowns, single-arm/unilateral work, and banded/chained loading. Dumbbell work
 * is excluded too (and is filtered as a per-hand load in `rankPrLifts` anyway).
 */
const LIFT_RULES: Record<PrLiftId, { cores: readonly string[]; qualifiers: readonly string[] }> = {
  bench: {
    cores: ["bench press"],
    qualifiers: [
      ...["barbell", "bb", "flat", "machine", "smith", "lever", "leverage", "plate", "loaded"],
      ...["medium", "wide", "grip", "powerlifting", "competition", "paused", "pause"],
    ],
  },
  squat: {
    cores: ["squat"],
    qualifiers: [
      ...["barbell", "bb", "back", "full", "high", "low", "bar", "smith", "machine"],
      ...["olympic", "competition", "paused", "pause"],
    ],
  },
  deadlift: {
    cores: ["deadlift"],
    qualifiers: ["barbell", "bb", "conventional", "sumo", "competition", "paused", "pause"],
  },
  ohp: {
    cores: [
      "overhead press",
      "military press",
      "shoulder press",
      "shoulder military press",
      "overhead shoulder press",
      "strict press",
      "ohp",
    ],
    qualifiers: [
      ...["barbell", "bb", "standing", "seated", "machine", "smith", "cable"],
      ...["lever", "leverage", "plate", "loaded"],
    ],
  },
  tricepExtension: {
    cores: ["tricep extension", "overhead tricep extension", "tricep overhead extension"],
    qualifiers: [
      ...["machine", "cable", "rope", "standing", "seated", "kneeling", "lying", "low"],
      ...["barbell", "bb", "ez", "bar", "with", "attachment"],
    ],
  },
  latPulldown: {
    cores: ["lat pulldown", "pulldown"],
    qualifiers: [
      ...["cable", "machine", "seated", "wide", "medium", "close", "neutral", "grip", "front"],
      ...["v", "bar", "underhand", "overhand", "reverse", "full", "range", "of", "motion"],
      ...["lever", "leverage", "plate", "loaded"],
    ],
  },
}

const LIFT_MATCHERS = PR_LIFTS.map(({ id }) => ({
  id,
  cores: new Set(LIFT_RULES[id].cores),
  qualifiers: new Set(LIFT_RULES[id].qualifiers),
}))

/**
 * Case/punctuation-insensitive key: "Lat Pull-Down" → "lat pulldown", "Triceps" → "tricep",
 * plurals of the core words folded ("Underhand Cable Pulldowns" → "… pulldown").
 */
export function prLiftNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\bpull downs?\b/g, "pulldown")
    .replace(/\btriceps\b/g, "tricep")
    .replace(/\b(pulldown|squat|deadlift|extension)s\b/g, "$1")
    .replace(/\bpresses\b/g, "press")
}

/** Which curated lift an exercise name counts toward, or null for everything else. */
export function matchPrLift(exerciseName: string): PrLiftId | null {
  const words = prLiftNameKey(exerciseName).split(" ")
  for (const { id, cores, qualifiers } of LIFT_MATCHERS) {
    if (cores.has(words.filter((word) => !qualifiers.has(word)).join(" "))) return id
  }
  return null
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

/** One of a member's spots on the group PR board (for the member month view). */
export interface MemberPrPlacement extends PrPodiumEntry {
  liftId: PrLiftId
  label: string
}

/**
 * A member's placements on the PR board: the podium entries `rankPrLifts` already shows for
 * them, nothing below the podium. In `PR_LIFTS` order.
 */
export function memberPrPlacements(lifts: PrLiftBoard[], userId: string): MemberPrPlacement[] {
  return lifts.flatMap((lift) =>
    lift.podium
      .filter((entry) => entry.userId === userId)
      .map((entry) => ({ ...entry, liftId: lift.id, label: lift.label })),
  )
}
