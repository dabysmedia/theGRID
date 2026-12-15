import "server-only"

import { prisma } from "@/lib/prisma"
import { utcCalendarDayKeyFromIso, utcCalendarDayRangeInclusive } from "@/lib/dateStorage"
import { localHourIn } from "@/lib/calories/meal-slots"
import { emptyDayValues } from "@/lib/grid-progress"
import {
  pickNextWorkout,
  suggestGradeBoost,
  type GradeSuggestion,
  type SuggestionContext,
} from "@/lib/grade-suggestion"
import { loadProgression } from "@/lib/progression-data"
import { isOnVacation } from "@/lib/vacation-mode"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"
import { getTrackingPeriod } from "@/lib/work-cycle"
import { findTemplateForPlannedWorkout } from "@/lib/workouts/planned-workout-match"
import { normalizeTrainingSplit, trainingSplitFocuses } from "@/lib/workouts/training-split"

/** How far back the routine rotation looks for completed sessions. */
const ROTATION_HISTORY_DAYS = 42
/** Days before today checked for a training streak. */
const STREAK_LOOKBACK_DAYS = 6

/**
 * The signed-in member's "Next grade" suggestion for their current 5am tracking day, read
 * with the week around it: the onboarding workout goal against what's done and planned in
 * this week (or work rotation), the routine rotation, today's plans, the training streak
 * and the local hour. Every query runs in one parallel batch, all bounded by date or by
 * the member's own small tables.
 */
export async function loadGradeSuggestion(
  userId: string,
  now: Date = new Date(),
): Promise<{ day: string; suggestion: GradeSuggestion | null } | null> {
  const profile = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      timeZone: true,
      trainingSplit: true,
      workCycleEnabled: true,
      workCycleAnchorDate: true,
      workCycleLength: true,
      workCyclePatternJson: true,
      workoutGoalPerCycle: true,
    },
  })
  if (!profile) return null
  const day = stepsDayKey(now, profile.timeZone)
  const period = getTrackingPeriod(day, {
    enabled: profile.workCycleEnabled,
    anchorDate: profile.workCycleAnchorDate,
    length: profile.workCycleLength,
    patternJson: profile.workCyclePatternJson,
    goal: profile.workoutGoalPerCycle,
  })
  const streakStart = addDaysToYmd(day, -STREAK_LOOKBACK_DAYS)
  const from = period.startDate < streakStart ? period.startDate : streakStart

  const [log, plans, plannedCardio, routines, recent] = await Promise.all([
    loadProgression([profile], from, day).then((logs) => logs.get(userId)),
    // Today's and the rest of the period's planned sessions.
    prisma.workoutSession.findMany({
      where: {
        userId,
        status: "planned",
        date: utcCalendarDayRangeInclusive(day, period.endDate < day ? day : period.endDate),
      },
      select: { id: true, name: true, date: true, exercises: true },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.plannedCardio.findFirst({
      where: { userId, date: utcCalendarDayRangeInclusive(day, day) },
      select: { minutes: true },
    }),
    prisma.workoutTemplate.findMany({
      where: { userId },
      select: { id: true, name: true, exercises: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.workoutSession.findMany({
      where: {
        userId,
        status: "completed",
        date: utcCalendarDayRangeInclusive(addDaysToYmd(day, -ROTATION_HISTORY_DAYS), day),
      },
      select: { name: true, date: true },
    }),
  ])
  // On vacation there is no grade to chase.
  if (!log || isOnVacation(log.vacations, day)) return { day, suggestion: null }

  const workoutsOn = (date: string) => log.days.get(date)?.workouts ?? 0
  const done = period.dates
    .filter((date) => date <= day)
    .reduce((sum, date) => sum + workoutsOn(date), 0)
  let trainedStreak = 0
  for (let back = 1; back <= STREAK_LOOKBACK_DAYS && workoutsOn(addDaysToYmd(day, -back)) > 0; back++) {
    trainedStreak = back
  }

  const planRows = plans.map((plan) => ({ ...plan, day: utcCalendarDayKeyFromIso(plan.date) }))
  const ahead = planRows.filter((plan) => plan.day > day)
  const plannedToday = planRows
    .filter((plan) => plan.day === day)
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      templateId: findTemplateForPlannedWorkout(plan, routines)?.id ?? null,
    }))

  const context: SuggestionContext = {
    hour: localHourIn(now, profile.timeZone),
    week: {
      goal: period.goal,
      done,
      plannedAhead: ahead.length,
      plannedAheadDays: new Set(ahead.map((plan) => plan.day)).size,
      daysLeft: period.dates.filter((date) => date > day).length,
      mode: period.mode,
    },
    trainedStreak,
    plannedCardioMinutes: plannedCardio?.minutes ?? 0,
    workout: pickNextWorkout({
      plannedToday,
      routines,
      recent: recent.map((session) => ({ name: session.name, date: utcCalendarDayKeyFromIso(session.date) })),
      focuses: trainingSplitFocuses(normalizeTrainingSplit(profile.trainingSplit)),
    }),
  }
  const suggestion = suggestGradeBoost(
    day,
    log.days.get(day) ?? emptyDayValues(),
    log.goalsOn(day),
    log.enabledTracks,
    context,
  )
  return { day, suggestion }
}
