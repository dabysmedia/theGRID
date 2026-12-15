import { cardioActivityLabel, cardioDisplayHeartRate } from "@/lib/cardio"
import type { CardioIntensityKey } from "@/lib/cardio-intensity"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { kmToMiles } from "@/lib/units"
import { machineLabel } from "@/lib/workouts/machine-brands"
import { exerciseMachineKey } from "@/lib/workouts/machine-selection"
import { inferEquipment, inferLoadBasis, type LoadBasis } from "@/lib/workouts/progressive-overload"
import { normalizeWorkoutSessionExercises } from "@/lib/workouts/session-exercises"
import type { DailyGrade } from "@/lib/grid-progress"
import { plannedDayLabel } from "@/lib/workouts/plan-day"
import type { TrainingSplitFocus } from "@/lib/workouts/training-split"
import type { MemberPrPlacement } from "@/lib/community-prs"
import type { VacationSpan } from "@/lib/vacation-mode"

export interface CommunityWeight {
  date: string
  value: number
  unit: string
}

/** Change between the first and last weigh-in day of a trailing window (no absolute weight). */
export interface CommunityWeightTrend {
  /** Signed change rounded to 0.1, in `unit`. */
  change: number
  unit: string
  /** yyyy-MM-dd of the first and last weigh-in day the change spans. */
  from: string
  to: string
  windowDays: number
}

export interface CommunityMember {
  id: string
  name: string
  avatarColor: string
  avatarUrl: string | null
  previousWeights: CommunityWeight[]
  /**
   * Set only for a member (other than the viewer) with weight privacy on: their weigh-in
   * values are stripped from the payload and this trend is shown instead.
   */
  weightPrivate?: true
  /** 30-day weight change for a weight-private member; null with < 2 weigh-in days. */
  weightTrend?: CommunityWeightTrend | null
  /**
   * Vacation stretches touching the payload's days (see `VacationSpan`): those days show
   * pink with a palm tree and carry no grade. Absent from older servers.
   */
  vacations?: VacationSpan[]
  wearable: {
    provider: "Garmin" | "Google Health" | "Strava" | "Whoop"
    lastSyncAt: string | null
    needsAttention: boolean
  } | null
}

export interface CommunityCardio {
  name: string
  minutes: number
  miles: number | null
  /** Average bpm for the session; null when the source didn't report one (never 0). */
  avgHeartRate: number | null
  /** LISS, tempo, HIIT, … read from the session's heart rate (see classifyCardioIntensity); null when unknown. */
  intensity?: CardioIntensityKey | null
}

/** One stored `CardioEntry` as a member-card cardio line. */
export function communityCardioFromEntry(row: {
  displayName: string | null
  activityType: string
  minutes: number
  distanceMeters: number | null
  avgHeartRate: number | null
  intensity?: CardioIntensityKey | null
}): CommunityCardio {
  return {
    name: row.displayName || cardioActivityLabel(row.activityType),
    minutes: row.minutes,
    miles: row.distanceMeters == null ? null : kmToMiles(row.distanceMeters / 1000),
    avgHeartRate: cardioDisplayHeartRate(row.avgHeartRate),
    intensity: row.intensity ?? null,
  }
}

export interface CommunityActivity {
  training: { name: string; minutes: number | null; planned: boolean }[]
  cardio: CommunityCardio[]
  /**
   * Minutes of cardio planned for the day (PlannedCardio), if any. Display only: it is
   * deliberately NOT part of `cardio`, so `trainingTotals`, grades and rankings ignore it.
   */
  plannedCardioMinutes?: number
  weights: CommunityWeight[]
  steps: number | null
  sleepHours: number | null
  calories: number | null
}

/**
 * Completed workouts (planned sessions excluded) and logged cardio minutes (planned cardio
 * excluded) across one or more members'
 * entries for a day. Drives the amber/teal training encoding in both the member card's
 * "Last 7 days" strip and the monthly activity calendar.
 */
export function trainingTotals(entries: (CommunityActivity | undefined)[]) {
  let workouts = 0
  let cardioMinutes = 0
  for (const entry of entries) {
    if (!entry) continue
    workouts += entry.training.filter((session) => !session.planned).length
    cardioMinutes += entry.cardio.reduce((sum, session) => sum + session.minutes, 0)
  }
  return { workouts, cardioMinutes }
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
  standings: CommunityStandings
  /** Signed-in user's IANA timezone (decides which calendar days are in the future). */
  viewerTimeZone?: string | null
}

export type PeriodStanding = { rank: number; days: number }

export interface LeaderboardAverages {
  dailySteps: number
  weeklyWorkouts: number
  weeklyCardioMinutes: number
  dailyCalories: number | null
  calorieDays: number
  calorieTargetDays: number
  grades: GradeSummary
}

export interface GradeSummary {
  /** Days with a nonzero day score — the same days Community ranks and grades. */
  gradedDays: number
  /** Mean of graded days on a 0 (F) – 4 (S) scale; null when there are no graded days. */
  averagePoints: number | null
  /** All-time A days (S days are counted separately in `sDays`). */
  aDays: number
  /** All-time S (full-combo) days. */
  sDays: number
}

/** Average-day-grade weights per grade (also shown in the grade explainer). */
export const GRADE_POINTS: Record<DailyGrade, number> = { S: 4, A: 3, B: 2, C: 1, F: 0 }
const GRADES_BY_POINTS: DailyGrade[] = ["F", "C", "B", "A"]
/**
 * S is a full-combo checklist tier, so an average only reads as S when it is nearly all
 * S days (e.g. 9 S + 1 A = 3.9); anything below rounds to the nearest of F–A.
 */
export const S_AVERAGE_MIN = 3.9

/** Summarize already-computed day grades. Every count is all-time. */
export function summarizeGrades(grades: DailyGrade[]): GradeSummary {
  let points = 0
  let aDays = 0
  let sDays = 0
  for (const grade of grades) {
    points += GRADE_POINTS[grade]
    if (grade === "A") aDays++
    else if (grade === "S") sDays++
  }
  return {
    gradedDays: grades.length,
    averagePoints: grades.length ? points / grades.length : null,
    aDays,
    sDays,
  }
}

/** Per-letter day counts plus the leaderboard's average-grade math, for one member's month. */
export interface MonthGradeSummary extends GradeSummary {
  counts: Record<DailyGrade, number>
}

/**
 * Summarize one member's graded days for a month: S/A/B/C/F counts, and the average grade
 * computed exactly as the leaderboard does (`summarizeGrades`; read it with `gradeFromPoints`).
 */
export function summarizeMonthGrades(grades: DailyGrade[]): MonthGradeSummary {
  const counts: Record<DailyGrade, number> = { S: 0, A: 0, B: 0, C: 0, F: 0 }
  for (const grade of grades) counts[grade]++
  return { ...summarizeGrades(grades), counts }
}

/** True for a "yyyy-MM" calendar month the Community endpoints accept. */
export function isCommunityMonth(month: string | null | undefined): month is string {
  return !!month && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)
}

/**
 * One member's read-only month (`/api/community/member-month`). Each `days` entry is the
 * exact `CommunityActivity` today's member cards get for that member and day (same
 * serializer, same weight privacy); `member` carries the same privacy fields.
 */
export interface CommunityMemberMonth {
  month: string
  member: CommunityMember
  /** Signed-in user's IANA timezone (decides which calendar days are in the future). */
  viewerTimeZone: string | null
  /** yyyy-MM-dd (within `month`) → that member's day activity. Days with nothing logged are absent. */
  days: Record<string, CommunityActivity>
  /** yyyy-MM-dd → day grade, for graded days up to the viewer's today (no entry = no badge). */
  grades: Record<string, DailyGrade>
  summary: MonthGradeSummary
  /** Leaderboard standing, read from the same standings the Leaderboard renders. */
  standing: CommunityMemberStanding
  /**
   * yyyy-MM-dd (within `month`) → what the member has planned that day, read-only. Derived
   * from the planned entries already in `days`, so it exposes nothing those don't.
   */
  plans: Record<string, CommunityMemberDayPlan>
  /** The member's spots on the group PR board (top three per curated lift), in lift order. */
  prs: MemberPrPlacement[]
}

/** One leaderboard period (This Month or All Time) for a single member. */
export interface MemberStandingPeriod {
  /** Competition rank by XP; null when the member has no XP in the period (unranked). */
  rank: number | null
  xp: number
  /** Graded days and average day grade over the period (`gradeFromPoints` to read). */
  grades: GradeSummary
}

export interface CommunityMemberStanding {
  /** The current calendar month ("yyyy-MM") that `month` covers, as on the Leaderboard. */
  xpMonth: string
  /** Members on the board (the "of N" in a rank). */
  memberCount: number
  level: number
  month: MemberStandingPeriod
  allTime: MemberStandingPeriod
}

/** A member's plan for one day: planned workout names and planned cardio minutes only. */
export interface CommunityMemberDayPlan {
  /** Short calendar label (e.g. "Push"), as on the owner's own calendar; null for cardio only. */
  label: string | null
  workouts: string[]
  cardioMinutes: number | null
}

const NO_GRADES: GradeSummary = { gradedDays: 0, averagePoints: null, aDays: 0, sDays: 0 }

/** One member's leaderboard standing, picked out of the full (all-member) standings. */
export function memberStanding(
  standings: CommunityStandings,
  memberId: string,
): CommunityMemberStanding {
  return {
    xpMonth: standings.xpMonth,
    memberCount: Object.keys(standings.levels ?? {}).length,
    level: standings.levels?.[memberId] ?? 0,
    month: {
      rank: standings.monthRanks?.[memberId] ?? null,
      xp: standings.monthXp?.[memberId] ?? 0,
      grades: { ...(standings.monthGrades?.[memberId] ?? NO_GRADES) },
    },
    allTime: {
      rank: standings.accountRanks?.[memberId] ?? null,
      xp: standings.accountXp?.[memberId] ?? 0,
      grades: { ...(standings.accountAverages?.[memberId]?.grades ?? NO_GRADES) },
    },
  }
}

/**
 * Read-only plans for a member's days: only the planned workout names and planned cardio
 * minutes already present on each day's activity (explicit fields, nothing copied wholesale).
 */
export function memberDayPlans(
  days: Record<string, CommunityActivity>,
  focuses: readonly TrainingSplitFocus[] = [],
): Record<string, CommunityMemberDayPlan> {
  const plans: Record<string, CommunityMemberDayPlan> = {}
  for (const [day, entry] of Object.entries(days)) {
    const workouts = entry.training.filter((s) => s.planned).map((s) => s.name)
    const cardioMinutes = entry.plannedCardioMinutes ?? null
    if (!workouts.length && cardioMinutes == null) continue
    plans[day] = { label: plannedDayLabel(workouts, focuses), workouts, cardioMinutes }
  }
  return plans
}

/**
 * Narrow an already-serialized (and privacy-filtered) Community month to one member. Days
 * and grades are only re-keyed, never extended, so a day here is byte-for-byte that member's
 * entry on the Community payload; `plans` and `standing` are explicit field picks from those
 * same structures, and `prs` are the member's placements from the group PR board. Null when
 * the member isn't in `data`.
 */
export function memberMonthFromCommunity(
  data: CommunityMonth,
  memberId: string,
  month: string,
  options: { focuses?: readonly TrainingSplitFocus[]; prs?: MemberPrPlacement[] } = {},
): CommunityMemberMonth | null {
  const member = data.members.find((m) => m.id === memberId)
  if (!member) return null
  const days: CommunityMemberMonth["days"] = {}
  for (const [day, members] of Object.entries(data.days)) {
    // The serializer also loads the six days before the month for the 7-day strip.
    if (day.slice(0, 7) !== month) continue
    const entry = members[memberId]
    if (entry) days[day] = entry
  }
  const grades: CommunityMemberMonth["grades"] = {}
  for (const [day, members] of Object.entries(data.standings.daily)) {
    const grade = members[memberId]?.grade
    if (grade && day.slice(0, 7) === month) grades[day] = grade
  }
  return {
    month,
    member,
    viewerTimeZone: data.viewerTimeZone ?? null,
    days,
    grades,
    summary: summarizeMonthGrades(Object.values(grades)),
    standing: memberStanding(data.standings, memberId),
    plans: memberDayPlans(days, options.focuses),
    prs: (options.prs ?? []).filter((placement) => placement.userId === memberId),
  }
}

/** XP a member earned all-time and within one calendar month (`month` is "yyyy-MM"). */
export function xpTotals(days: { day: string; xp: number }[], month: string) {
  let allTime = 0
  let monthXp = 0
  for (const { day, xp } of days) {
    allTime += xp
    if (day.slice(0, 7) === month) monthXp += xp
  }
  return { allTime, month: monthXp }
}

/** Competition ranks ("1, 1, 3") by descending XP. Members with no XP stay unranked. */
export function rankByXp(xp: Record<string, number>): Record<string, number> {
  const rows = Object.entries(xp)
    .filter(([, value]) => value > 0)
    .sort(([, a], [, b]) => b - a)
  const ranks: Record<string, number> = {}
  let previous: number | undefined
  let rank = 0
  rows.forEach(([id, value], index) => {
    if (value !== previous) rank = index + 1
    previous = value
    ranks[id] = rank
  })
  return ranks
}

/** One member's graded day, as previewed on the hub's Crew Board tile. */
export interface CrewDayGrade {
  id: string
  name: string
  grade: DailyGrade
  rank: number
}

/**
 * Ranks one day's scored members (highest score first, ties share a rank — the same rule as
 * Community's daily standings). Members with no score (zero-performance days) are omitted, so an
 * empty result means no community activity yet that day.
 */
export function rankCrewDay(
  members: { id: string; name: string }[],
  scores: Map<string, { score: number; grade: DailyGrade }>,
): CrewDayGrade[] {
  const rows = members
    .flatMap((member) => {
      const scored = scores.get(member.id)
      return scored && scored.score > 0 ? [{ ...member, ...scored }] : []
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  let previous: number | undefined
  let rank = 0
  return rows.map(({ id, name, grade, score }, index) => {
    if (score !== previous) rank = index + 1
    previous = score
    return { id, name, grade, rank }
  })
}

/** Letter for an average on the 0 (F) – 4 (S) grade-point scale. */
export function gradeFromPoints(points: number): DailyGrade {
  if (points >= S_AVERAGE_MIN) return "S"
  return GRADES_BY_POINTS[Math.min(3, Math.max(0, Math.round(points)))]
}

export interface CommunityStandings {
  daily: Record<string, Record<string, { rank: number; grade: DailyGrade }>>
  weeks: Record<string, Record<string, PeriodStanding>>
  month: Record<string, PeriodStanding>
  levels: Record<string, number>
  /** All-time ranks by XP earned since COMMUNITY_START. */
  accountRanks: Record<string, number>
  /** All-time XP since COMMUNITY_START. */
  accountXp: Record<string, number>
  /** Ranks by XP earned in the current calendar month. */
  monthRanks: Record<string, number>
  /** The current calendar month ("yyyy-MM") that `monthXp` covers. */
  xpMonth: string
  /** XP earned in the current calendar month. */
  monthXp: Record<string, number>
  /** All-time per-member stats; independent of the leaderboard's month/all-time toggle. */
  accountAverages: Record<string, LeaderboardAverages>
  /** Per-member graded days in the current calendar month (`xpMonth`), same rules as `grades`. */
  monthGrades: Record<string, GradeSummary>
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
