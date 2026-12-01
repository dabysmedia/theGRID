import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { machineLabel } from "@/lib/workouts/machine-brands"
import { exerciseMachineKey } from "@/lib/workouts/machine-selection"
import { inferEquipment, inferLoadBasis, type LoadBasis } from "@/lib/workouts/progressive-overload"
import { normalizeWorkoutSessionExercises } from "@/lib/workouts/session-exercises"
import type { DailyGrade } from "@/lib/grid-progress"

export interface CommunityWeight {
  date: string
  value: number
  unit: string
}

export interface CommunityMember {
  id: string
  name: string
  avatarColor: string
  avatarUrl: string | null
  previousWeights: CommunityWeight[]
  wearable: {
    provider: "Garmin" | "Google Health"
    lastSyncAt: string | null
    needsAttention: boolean
  } | null
}

export interface CommunityActivity {
  training: { name: string; minutes: number | null; planned: boolean }[]
  cardio: { name: string; minutes: number; miles: number | null }[]
  weights: CommunityWeight[]
  steps: number | null
  sleepHours: number | null
  calories: number | null
}

interface RecordSet {
  weight: number
  reps: number
}

export interface CommunityRecord {
  userId: string
  day: string
  exercise: string
  machine: string | null
  basis: LoadBasis
  best: RecordSet
  previous: RecordSet | null
}

export interface CommunityMonth {
  members: CommunityMember[]
  days: Record<string, Record<string, CommunityActivity>>
  records: CommunityRecord[]
  standings: CommunityStandings
}

export type PeriodStanding = { rank: number; days: number }

export interface LeaderboardAverages {
  dailySteps: number
  weeklyWorkouts: number
  weeklyCardioMinutes: number
  dailyCalories: number | null
  calorieDays: number
  calorieTargetDays: number
}

export interface CommunityStandings {
  daily: Record<string, Record<string, { rank: number; grade: DailyGrade }>>
  weeks: Record<string, Record<string, PeriodStanding>>
  month: Record<string, PeriodStanding>
  levels: Record<string, number>
  accountRanks: Record<string, number>
  accountXp: Record<string, number>
  accountAverages: Record<string, LeaderboardAverages>
}

interface RecordSession {
  userId: string | null
  date: Date
  exercises: string
}

function beats(candidate: RecordSet, previous: RecordSet, basis: LoadBasis) {
  if (candidate.weight === previous.weight) return candidate.reps > previous.reps
  return basis === "assisted"
    ? candidate.weight < previous.weight
    : candidate.weight > previous.weight
}

/** Compare each session's top working set with earlier sessions on the same equipment. */
export function communityRecords(sessions: RecordSession[], firstDay: string): CommunityRecord[] {
  const history = new Map<string, RecordSet>()
  const repsAtLoad = new Map<string, Map<number, number>>()
  const records: CommunityRecord[] = []
  for (const session of sessions) {
    if (!session.userId) continue
    const day = utcCalendarDayKeyFromIso(session.date)
    const sessionBests = new Map<string, CommunityRecord>()
    const workingSets: { key: string; set: RecordSet }[] = []
    for (const exercise of normalizeWorkoutSessionExercises(session.exercises)) {
      const category = typeof exercise.category === "string" ? exercise.category : undefined
      const machineId = typeof exercise.machineId === "string" ? exercise.machineId : null
      const machineName = typeof exercise.machineName === "string" ? exercise.machineName : null
      const basis = inferLoadBasis(exercise.name, inferEquipment(exercise.name, category))
      const key = JSON.stringify([
        session.userId,
        exerciseMachineKey(exercise.name, machineId, machineName),
        basis,
      ])
      for (const set of exercise.sets) {
        if (!set.completed || set.type === "warmup" || !set.reps || set.reps <= 0) continue
        const weight = basis === "bodyweight" ? 0 : set.weight
        if (
          weight == null ||
          weight < 0 ||
          (weight === 0 && basis !== "assisted" && basis !== "bodyweight")
        )
          continue
        const best = { weight, reps: set.reps }
        workingSets.push({ key, set: best })
        const existing = sessionBests.get(key)
        if (existing && !beats(best, existing.best, basis)) continue
        sessionBests.set(key, {
          userId: session.userId,
          day,
          exercise: exercise.name,
          machine: machineLabel(machineId, machineName),
          basis,
          best,
          previous: history.get(key) ?? null,
        })
      }
    }
    for (const [key, mark] of sessionBests) {
      if (!mark.previous || beats(mark.best, mark.previous, mark.basis)) {
        history.set(key, mark.best)
      } else {
        const priorReps = repsAtLoad.get(key)?.get(mark.best.weight)
        if (priorReps == null || mark.best.reps <= priorReps) continue
        mark.previous = { weight: mark.best.weight, reps: priorReps }
      }
      if (day >= firstDay) records.push(mark)
    }
    for (const { key, set } of workingSets) {
      const loads = repsAtLoad.get(key) ?? new Map<number, number>()
      loads.set(set.weight, Math.max(set.reps, loads.get(set.weight) ?? 0))
      repsAtLoad.set(key, loads)
    }
  }
  return records.reverse()
}
