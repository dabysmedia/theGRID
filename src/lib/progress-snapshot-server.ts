import "server-only"

import { prisma } from "@/lib/prisma"
import { localCalendarDayKey, stepsDayKey } from "@/lib/steps-day"
import {
  assembleProgressSnapshot,
  COMMUNITY_START,
  DEFAULT_PROGRESS_GOALS,
  emptyDayValues,
  enumerateDaysInclusive,
  scoreDay,
  TRACK_ORDER,
  type DayScore,
  type ProgressSnapshot,
} from "@/lib/grid-progress"
import { loadProgression } from "@/lib/progression-data"
import { isOnVacation } from "@/lib/vacation-mode"

/** A profile's whole grid log since it started: what its progress snapshots are worked out from. */
export async function loadUserProgress(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      timeZone: true,
      createdAt: true,
      workCycleEnabled: true,
      workCycleAnchorDate: true,
      workCycleLength: true,
      workCyclePatternJson: true,
      workoutGoalPerCycle: true,
    },
  })
  // The member's own 5 AM tracking day, not the server clock's.
  const currentDay = stepsDayKey(new Date(), user.timeZone)
  const log =
    currentDay >= COMMUNITY_START
      ? (await loadProgression([{ id: userId, timeZone: user.timeZone }], COMMUNITY_START, currentDay)).get(userId)
      : undefined
  return { user, currentDay, log }
}

export type UserProgress = Awaited<ReturnType<typeof loadUserProgress>>

/** The snapshot as of `asOf` (a day on or before today shows that day; a later one is clamped). */
export function progressSnapshotFor({ user, currentDay, log }: UserProgress, asOf: string): ProgressSnapshot {
  const through = asOf < currentDay ? asOf : currentDay
  return assembleProgressSnapshot({
    asOf,
    through,
    currentDay,
    isCurrent: asOf === currentDay,
    rangeStart: COMMUNITY_START,
    memberStart: localCalendarDayKey(user.createdAt, user.timeZone),
    days: log?.days ?? new Map(),
    goals: log?.goalsOn ?? DEFAULT_PROGRESS_GOALS,
    enabledTracks: log?.enabledTracks ?? TRACK_ORDER,
    paused: (day) => isOnVacation(log?.vacations, day),
    workCycle: {
      enabled: user.workCycleEnabled,
      anchorDate: user.workCycleAnchorDate,
      length: user.workCycleLength,
      patternJson: user.workCyclePatternJson,
      goal: user.workoutGoalPerCycle,
    },
  })
}

/** Every scored day through today, oldest first, vacation days left out (they have no score). */
export function scoredDays({ currentDay, log }: UserProgress): DayScore[] {
  if (!log) return []
  // Every day, logged or not, so a run of days is broken by a day with nothing in it.
  return enumerateDaysInclusive(COMMUNITY_START, currentDay)
    .filter((day) => !isOnVacation(log.vacations, day))
    .map((day) => scoreDay(day, log.days.get(day) ?? emptyDayValues(), log.goalsOn(day), log.enabledTracks))
}
