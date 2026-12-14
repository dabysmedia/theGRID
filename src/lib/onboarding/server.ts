import "server-only"

import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import {
  parseYyyyMmDdToStoredDate,
  utcCalendarDayKeyFromIso,
  utcCalendarDayRangeInclusive,
} from "@/lib/dateStorage"
import { DEFAULT_WEIGHT_UNIT, runKmToStepsFromRun } from "@/lib/units"
import {
  isPlausibleWeighIn,
  PLAUSIBLE_WEIGH_IN_VALUE_WHERE,
  validateWeighIn,
  weighInToLb,
} from "@/lib/entry-limits"
import { addDaysToYmd, localCalendarDayKey, stepsDayKey } from "@/lib/steps-day"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"
import { considerBodyweightRecordLow } from "@/lib/weight-record-low"
import type { WeightLog } from "@/lib/weight-trend"
import {
  DEFAULT_EXPENDITURE_WINDOW_DAYS,
  classifyIntakeDays,
  computeWeightRate,
  estimateExpenditure,
  type IntakeDayInput,
} from "@/lib/weight-projection"
import { ageYearsFromBirthDate } from "@/lib/cardio-heart-rate"
import { parseCalorieGoalMode } from "@/lib/calorie-goal-mode"
import { loadCalorieGoalMode } from "@/lib/calorie-goal-mode-server"
import { isGoogleHealthConfigured } from "@/lib/google-health/config"
import { normalizeTrainingSplit } from "@/lib/workouts/training-split"
import { normalizeTrainingStyle } from "@/lib/workouts/training-style"
import {
  birthDateForAge,
  parseActivityLevel,
  parseSex,
  type MeasuredMaintenance,
} from "@/lib/onboarding/nutrition"
import {
  clampTrainingDays,
  parseTrainingGoal,
  resolveStyleForGoal,
} from "@/lib/onboarding/training"
import type {
  OnboardingPrefill,
  OnboardingSubmission,
  WeightUnit,
} from "@/lib/onboarding/types"

/** Same lookback the weight panel reads, so both show the same maintenance figure. */
const ANALYTICS_LOOKBACK_DAYS = 120
const STEP_AVERAGE_DAYS = 14
/** Fewer step days than this is not a habit yet. */
const STEP_AVERAGE_MIN_DAYS = 5

const MACRO_CATEGORIES = ["calories", "protein", "carbs", "fat"] as const

function weightUnitOf(unit: string | null | undefined): WeightUnit {
  return typeof unit === "string" && /^kgs?$/i.test(unit.trim()) ? "kg" : "lbs"
}

async function findBodyweightGoal(userId: string) {
  return prisma.longGoal.findFirst({ where: { category: "bodyweight", userId } })
}

/** Maintenance the food log and the scale agree on, or null without enough clean data. */
async function loadMeasuredMaintenance(
  userId: string,
  logsLb: WeightLog[],
  opts: { timeZone: string | null; vacationResumeDate: string | null },
): Promise<MeasuredMaintenance | null> {
  if (logsLb.length < 2) return null
  const today = stepsDayKey(new Date(), opts.timeZone)
  // Today's food log is still open, so the window stops at yesterday.
  const throughDate = addDaysToYmd(today, -1)
  const analysisStart = addDaysToYmd(today, -(ANALYTICS_LOOKBACK_DAYS - 1))

  const rows = await prisma.calorieEntry.findMany({
    where: { userId, date: utcCalendarDayRangeInclusive(analysisStart, today) },
    select: { date: true, calories: true },
  })
  const intakeByDay = new Map<string, IntakeDayInput>()
  for (const row of rows) {
    const key = utcCalendarDayKeyFromIso(row.date)
    if (!key) continue
    const prior = intakeByDay.get(key)
    if (prior) {
      prior.kcal += row.calories
      prior.entries += 1
    } else {
      intakeByDay.set(key, { date: key, kcal: row.calories, entries: 1 })
    }
  }

  const coverage = classifyIntakeDays([...intakeByDay.values()], {
    from: analysisStart,
    to: today,
    today,
    vacationResumeDate: opts.vacationResumeDate,
  })
  const rate = computeWeightRate(logsLb, DEFAULT_EXPENDITURE_WINDOW_DAYS, throughDate, {
    vacationResumeDate: opts.vacationResumeDate,
  })
  if (!rate) return null
  const energy = estimateExpenditure({ coverage, rate, endDate: throughDate })
  if (!energy) return null
  return {
    kcal: energy.expenditureKcal,
    confidence: energy.confidence,
    completeDays: energy.completeDays,
    windowDays: energy.windowDays,
  }
}

async function loadAverageSteps(userId: string, timeZone: string | null): Promise<number | null> {
  const today = stepsDayKey(new Date(), timeZone)
  const range = utcCalendarDayRangeInclusive(
    addDaysToYmd(today, -STEP_AVERAGE_DAYS),
    addDaysToYmd(today, -1),
  )
  const [stepRows, runRows] = await Promise.all([
    prisma.stepEntry.findMany({ where: { userId, date: range }, select: { date: true, count: true } }),
    prisma.runEntry.findMany({ where: { userId, date: range }, select: { date: true, distance: true } }),
  ])
  const byDay = new Map<string, number>()
  const add = (date: Date, steps: number) => {
    const key = utcCalendarDayKeyFromIso(date)
    if (key) byDay.set(key, (byDay.get(key) ?? 0) + steps)
  }
  for (const row of stepRows) add(row.date, row.count)
  // Runs credit steps here the same way the steps page and dashboard do.
  for (const row of runRows) add(row.date, runKmToStepsFromRun(row.distance))

  const totals = [...byDay.values()].filter((steps) => steps > 0)
  if (totals.length < STEP_AVERAGE_MIN_DAYS) return null
  return Math.round(totals.reduce((sum, steps) => sum + steps, 0) / totals.length)
}

/** The calorie and macro targets currently saved on the profile; null where none is set. */
export async function loadPlanTargets(userId: string): Promise<OnboardingPrefill["targets"]> {
  const goals = await prisma.goal.findMany({
    where: { userId, active: true, category: { in: [...MACRO_CATEGORIES] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { category: true, target: true },
  })
  const target = (category: (typeof MACRO_CATEGORIES)[number]): number | null => {
    const row = goals.find((g) => g.category === category)
    return row && Number.isFinite(row.target) && row.target > 0 ? row.target : null
  }
  return {
    calories: target("calories"),
    protein: target("protein"),
    carbs: target("carbs"),
    fat: target("fat"),
  }
}

export async function loadOnboardingPrefill(userId: string): Promise<OnboardingPrefill> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      timeZone: true,
      vacationResumeDate: true,
      calorieGoalMode: true,
      birthDate: true,
      sex: true,
      heightCm: true,
      activityLevel: true,
      trainingGoal: true,
      trainingStyle: true,
      trainingSplit: true,
      workoutGoalPerCycle: true,
      workCycleEnabled: true,
      onboardingCompletedAt: true,
      googleHealthConnection: { select: { googleAccount: true } },
      garminConnection: { select: { userId: true } },
      stravaConnection: { select: { id: true } },
      whoopConnection: { select: { id: true } },
    },
  })
  if (!user) throw new UserError("User not found.", 404)

  const goal = await findBodyweightGoal(userId)
  const weightUnit = weightUnitOf(goal?.unit ?? DEFAULT_WEIGHT_UNIT)
  const entries = goal
    ? await prisma.longGoalEntry.findMany({
        where: { goalId: goal.id, value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE },
        orderBy: { date: "asc" },
        select: { date: true, value: true },
      })
    : []
  const weighIns = entries.filter((entry) => isPlausibleWeighIn(entry.value, weightUnit))
  const latest = weighIns.at(-1) ?? null
  const logsLb: WeightLog[] = weighIns.map((entry) => ({
    date: utcCalendarDayKeyFromIso(entry.date),
    value: weighInToLb(entry.value, weightUnit),
  }))

  const [measured, avgDailySteps, targets, suggestedCalorieGoalMode, anyFood, anyWorkout] =
    await Promise.all([
      loadMeasuredMaintenance(userId, logsLb, {
        timeZone: user.timeZone,
        vacationResumeDate: user.vacationResumeDate,
      }),
      loadAverageSteps(userId, user.timeZone),
      loadPlanTargets(userId),
      loadCalorieGoalMode(userId),
      prisma.calorieEntry.findFirst({ where: { userId }, select: { id: true } }),
      prisma.workoutSession.findFirst({ where: { userId }, select: { id: true } }),
    ])

  const today = localCalendarDayKey(new Date(), user.timeZone)
  const others: string[] = []
  if (user.whoopConnection) others.push("Whoop")
  if (user.stravaConnection) others.push("Strava")

  return {
    name: user.name,
    completedAt: user.onboardingCompletedAt?.toISOString() ?? null,
    returning: latest != null || anyFood != null || anyWorkout != null,
    calorieGoalMode: parseCalorieGoalMode(user.calorieGoalMode),
    suggestedCalorieGoalMode,
    weightUnit,
    weight: latest
      ? {
          value: Math.round(latest.value * 10) / 10,
          date: utcCalendarDayKeyFromIso(latest.date),
        }
      : null,
    sex: parseSex(user.sex),
    heightCm: user.heightCm != null && user.heightCm > 0 ? user.heightCm : null,
    ageYears: ageYearsFromBirthDate(user.birthDate, today),
    activityLevel: parseActivityLevel(user.activityLevel),
    avgDailySteps,
    measured,
    targets,
    trainingGoal: parseTrainingGoal(user.trainingGoal),
    trainingStyle: normalizeTrainingStyle(user.trainingStyle),
    trainingSplit: normalizeTrainingSplit(user.trainingSplit),
    trainingDays: user.workoutGoalPerCycle,
    workCycleEnabled: user.workCycleEnabled,
    wearables: {
      googleHealth: {
        configured: isGoogleHealthConfigured(),
        connected: user.googleHealthConnection != null,
        account: user.googleHealthConnection?.googleAccount ?? null,
      },
      garmin: { connected: user.garminConnection != null },
      others,
    },
  }
}

/**
 * Commits the wizard: profile fields, the confirmed weigh-in, and the calorie and macro
 * targets. Returns the completion time.
 */
export async function saveOnboarding(
  userId: string,
  submission: OnboardingSubmission,
): Promise<{ completedAt: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { birthDate: true, vacationResumeDate: true, trainingStyle: true },
  })
  if (!user) throw new UserError("User not found.", 404)

  let goal = await findBodyweightGoal(userId)
  if (!goal) {
    goal = await prisma.longGoal.create({
      data: {
        name: "Bodyweight",
        category: "bodyweight",
        target: 0,
        unit: DEFAULT_WEIGHT_UNIT,
        direction: submission.calorieGoalMode === "bulk" ? "up" : "down",
        active: true,
        userId,
      },
    })
  }
  const checked = validateWeighIn(submission.weight, goal.unit)
  if (!checked.ok) throw new UserError(checked.error, 400)

  // Keep a stored birth date unless the age the user confirmed disagrees with it.
  const storedAge = ageYearsFromBirthDate(user.birthDate, submission.today)
  const birthDate =
    storedAge === submission.ageYears && user.birthDate
      ? user.birthDate
      : birthDateForAge(submission.ageYears, submission.today)

  const completedAt = new Date()
  const { targets } = submission
  const goalRows = [
    {
      category: "calories",
      // "down" is a ceiling and "up" a floor wherever the mode itself is not read.
      direction: submission.calorieGoalMode === "bulk" ? "up" : "down",
      target: targets.calories,
      unit: "cal",
    },
    { category: "protein", direction: "up", target: targets.protein, unit: "g" },
    { category: "carbs", direction: "up", target: targets.carbs, unit: "g" },
    { category: "fat", direction: "up", target: targets.fat, unit: "g" },
  ].filter((row) => row.target > 0)

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        calorieGoalMode: submission.calorieGoalMode,
        sex: submission.sex,
        heightCm: submission.heightCm,
        birthDate,
        activityLevel: submission.activityLevel,
        trainingGoal: submission.trainingGoal,
        trainingStyle: resolveStyleForGoal(
          submission.trainingGoal,
          normalizeTrainingStyle(user.trainingStyle),
        ),
        trainingSplit: submission.trainingSplit,
        workoutGoalPerCycle: clampTrainingDays(submission.trainingDays),
        onboardingCompletedAt: completedAt,
      },
    }),
    prisma.goal.updateMany({
      where: { userId, active: true, category: { in: [...MACRO_CATEGORIES] } },
      data: { active: false },
    }),
    ...goalRows.map((row) =>
      prisma.goal.create({ data: { ...row, goalType: "daily", active: true, userId } }),
    ),
  ])

  // The confirmed weight becomes today's weigh-in only when it says something new.
  const latest = await prisma.longGoalEntry.findFirst({
    where: { goalId: goal.id, value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE },
    orderBy: { date: "desc" },
    select: { value: true },
  })
  const changed = !latest || Math.abs(latest.value - checked.value) >= 0.05
  if (changed && !isVacationBlockingCalendarDay(user.vacationResumeDate, submission.today)) {
    const day = parseYyyyMmDdToStoredDate(submission.today)
    const existing = await prisma.longGoalEntry.findFirst({
      where: { goalId: goal.id, date: day },
      select: { id: true },
    })
    if (existing) {
      await prisma.longGoalEntry.update({ where: { id: existing.id }, data: { value: checked.value } })
    } else {
      await prisma.longGoalEntry.create({
        data: { goalId: goal.id, date: day, value: checked.value, notes: null },
      })
    }
    await considerBodyweightRecordLow(goal.id, checked.value, day)
  }

  return { completedAt: completedAt.toISOString() }
}
