import "server-only"

import { prisma } from "@/lib/prisma"
import { buildUserContext } from "@/lib/coach/context"
import {
  buildAgentPeriodRollups,
  buildAgentRangeRollup,
  type AgentPeriodRollups,
  type AgentRangeRollup,
  type AgentRawData,
} from "@/lib/agent/period-rollups"
import { shouldIncludeHeartRateSamples, type AgentRange } from "@/lib/agent/ranges"
import { resolveAgentTimezone } from "@/lib/agent/timezone"
import { toAgentJson } from "@/lib/agent/serialize"
import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { mergeVitalRowsByDay } from "@/lib/vitals-merge"
import { withoutWalkingCardio } from "@/lib/cardio"
import { withPlausibleBodyweightEntries } from "@/lib/entry-limits"

export interface AgentProfileExport {
  exportedAt: string
  profile: {
    id: string
    name: string
    avatarColor: string
    avatarUrl: string | null
    vacationResumeDate: string | null
    timeZone: string | null
    protocolEnabled: boolean
    createdAt: string
    updatedAt: string
  }
  /** Recent-state narrative (same snapshot the in-app AI coach uses). */
  contextSummary: string
  /** TODAY / THIS WEEK / THIS MONTH totals, entries, and narrative. */
  periods: AgentPeriodRollups
  counts: Record<string, number>
  data: Record<string, unknown>
  /** FatSecret's attribution, present when the export holds FatSecret foods. */
  attribution?: typeof FATSECRET_ATTRIBUTION
}

type FatSecretLinked = { fatsecretFoodId?: string | null }

/** FatSecret's attribution when any logged food, saved food or recipe ingredient came from FatSecret. */
function fatSecretAttribution(rows: {
  calorieEntries: FatSecretLinked[]
  savedMeals: FatSecretLinked[]
  recipes: { ingredients: FatSecretLinked[] }[]
}): { attribution?: typeof FATSECRET_ATTRIBUTION } {
  const linked = (list: FatSecretLinked[]) => list.some((row) => row.fatsecretFoodId)
  return linked(rows.calorieEntries) || linked(rows.savedMeals) || rows.recipes.some((recipe) => linked(recipe.ingredients))
    ? { attribution: FATSECRET_ATTRIBUTION }
    : {}
}

/** Window of raw heart-rate buckets carried by the full profile export. */
const DEFAULT_HR_SAMPLE_DAYS = 8

/** Day-key bounds for the raw heart-rate query, or null to skip it entirely. */
type HrSampleWindow = { fromDay: string; toDay: string } | null

/** Day keys are stored UTC-noon (see dateStorage.ts), so bound on that instant. */
function dayKeyToStoredDate(dayKey: string): Date {
  return new Date(`${dayKey}T12:00:00.000Z`)
}

function lastNDaysWindow(days: number): HrSampleWindow {
  const now = new Date()
  const to = now.toISOString().slice(0, 10)
  const from = new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10)
  return { fromDay: from, toDay: to }
}

/** One DB round-trip for every tracked model, shared by both export shapes. */
async function loadAgentProfileData(userId: string, hrSampleWindow: HrSampleWindow) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      avatarColor: true,
      avatarUrl: true,
      vacationResumeDate: true,
      timeZone: true,
      protocolEnabled: true,
      trainingSplit: true,
      trainingStyle: true,
      workCycleEnabled: true,
      workCycleAnchorDate: true,
      workCycleLength: true,
      workCyclePatternJson: true,
      workoutGoalPerCycle: true,
      birthDate: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  if (!user) throw new Error("User not found")

  const [
    calorieEntries,
    stepEntries,
    runEntries,
    workoutEntries,
    workoutTemplates,
    workoutSessions,
    sleepEntries,
    peptideEntries,
    peptideDailyEntries,
    goals,
    longGoals,
    habits,
    savedMeals,
    alcoholEntries,
    bowelEntries,
    journalEntries,
    recoveryDailyEntries,
    injuryRecords,
    treatmentLogs,
    cardioEntries,
    vitalEntries,
    heartRateSamples,
    waterEntries,
    recipes,
    heartRateSampleTotal,
  ] = await Promise.all([
    prisma.calorieEntry.findMany({
      where: { userId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.stepEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.runEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.workoutEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.workoutTemplate.findMany({
      where: { userId },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.workoutSession.findMany({
      where: { userId },
      orderBy: { date: "desc" },
    }),
    prisma.sleepEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    user.protocolEnabled
      ? prisma.peptideEntry.findMany({
          where: { userId },
          orderBy: { injectedAt: "desc" },
        })
      : Promise.resolve([]),
    user.protocolEnabled
      ? prisma.peptideDailyEntry.findMany({
          where: { userId },
          orderBy: { date: "desc" },
        })
      : Promise.resolve([]),
    prisma.goal.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.longGoal
      .findMany({
        where: { userId },
        include: { entries: { orderBy: { date: "desc" } } },
        orderBy: { createdAt: "asc" },
      })
      .then(withPlausibleBodyweightEntries),
    prisma.habit.findMany({
      where: { userId },
      include: { completions: { orderBy: { date: "desc" } } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.savedMeal.findMany({
      where: { userId },
      orderBy: { useCount: "desc" },
    }),
    prisma.alcoholEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.bowelEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.journalEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.recoveryDailyEntry.findMany({
      where: { userId },
      orderBy: { date: "desc" },
    }),
    prisma.injuryRecord.findMany({
      where: { userId },
      orderBy: { onsetDate: "desc" },
    }),
    prisma.treatmentLog.findMany({
      where: { userId },
      orderBy: { date: "desc" },
    }),
    // Walks synced as cardio before Dec 7 are not cardio in the export or its rollups.
    prisma.cardioEntry
      .findMany({
        where: { userId, deletedAt: null },
        orderBy: { date: "desc" },
      })
      .then(withoutWalkingCardio),
    // One merged row per day: a day can hold rows from more than one wearable
    // (see vitals-merge), and the agent views list vitals day by day.
    prisma.vitalDailyEntry
      .findMany({ where: { userId }, orderBy: { date: "desc" } })
      .then(mergeVitalRowsByDay),
    // ~288 rows/day — bounded so "all time" exports stay a sane size. Daily
    // min/avg/max for older days still comes through VitalDailyEntry.
    hrSampleWindow
      ? prisma.heartRateSample.findMany({
          where: {
            userId,
            date: {
              gte: dayKeyToStoredDate(hrSampleWindow.fromDay),
              lte: dayKeyToStoredDate(hrSampleWindow.toDay),
            },
          },
          orderBy: { time: "asc" },
        })
      : Promise.resolve([]),
    prisma.waterEntry.findMany({ where: { userId }, orderBy: { date: "desc" } }),
    prisma.recipe.findMany({
      where: { userId },
      include: { ingredients: { orderBy: { sortOrder: "asc" } } },
      orderBy: { useCount: "desc" },
    }),
    // Counted separately: the rows above are window-bounded, but `counts` is
    // advertised as all-time, so a long window must not report zero samples.
    prisma.heartRateSample.count({ where: { userId } }),
  ])

  const agentTz = resolveAgentTimezone(user.timeZone)

  const raw: AgentRawData = {
    calorieEntries,
    stepEntries,
    runEntries,
    workoutEntries,
    workoutSessions,
    workoutTemplates,
    savedMeals,
    sleepEntries,
    peptideEntries,
    peptideDailyEntries,
    alcoholEntries,
    bowelEntries,
    journalEntries,
    recoveryDailyEntries,
    treatmentLogs,
    habits,
    longGoals,
    goals,
    injuryRecords,
    cardioEntries,
    vitalEntries,
    heartRateSamples,
    waterEntries,
    recipes,
    profile: {
      trainingSplit: user.trainingSplit,
      trainingStyle: user.trainingStyle,
      workCycleEnabled: user.workCycleEnabled,
      workCycleAnchorDate: user.workCycleAnchorDate,
      workCycleLength: user.workCycleLength,
      workCyclePatternJson: user.workCyclePatternJson,
      workoutGoalPerCycle: user.workoutGoalPerCycle,
      birthDate: user.birthDate,
    },
  }

  const data = {
    calorieEntries,
    stepEntries,
    runEntries,
    workoutEntries,
    workoutTemplates,
    workoutSessions,
    sleepEntries,
    peptideEntries,
    peptideDailyEntries,
    goals,
    longGoals,
    habits,
    savedMeals,
    alcoholEntries,
    bowelEntries,
    journalEntries,
    recoveryDailyEntries,
    injuryRecords,
    treatmentLogs,
    cardioEntries,
    vitalDailyEntries: vitalEntries,
    heartRateSamples,
    waterEntries,
    recipes,
  }

  const counts: Record<string, number> = {}
  for (const [key, rows] of Object.entries(data)) {
    if (rows == null) {
      counts[key] = 0
    } else if (Array.isArray(rows)) {
      counts[key] = rows.length
    } else {
      counts[key] = 1
    }
  }
  counts.heartRateSamples = heartRateSampleTotal

  return { user, agentTz, raw, data, counts, fatSecret: fatSecretAttribution({ calorieEntries, savedMeals, recipes }) }
}

export async function exportProfileForAgent(userId: string): Promise<AgentProfileExport> {
  const { user, agentTz, raw, data, counts, fatSecret } = await loadAgentProfileData(
    userId,
    lastNDaysWindow(DEFAULT_HR_SAMPLE_DAYS)
  )

  const { text: contextSummary } = await buildUserContext({
    userId,
    clientTimeZone: agentTz,
    includeFasting: false,
  })

  const periods = buildAgentPeriodRollups(raw, user.timeZone)

  return {
    exportedAt: new Date().toISOString(),
    profile: toAgentJson(user),
    contextSummary,
    periods: toAgentJson(periods),
    counts,
    data: toAgentJson(data),
    ...fatSecret,
  }
}

export interface AgentRangeExport {
  exportedAt: string
  profile: AgentProfileExport["profile"]
  /** Recent-state narrative (same snapshot the in-app AI coach uses). */
  contextSummary: string
  rollup: AgentRangeRollup
  /** All-time record counts, so an agent can tell what exists outside this window. */
  counts: Record<string, number>
  /** True when raw heart-rate buckets were omitted because the window is long. */
  heartRateSamplesOmitted: boolean
  /** FatSecret's attribution, present when the profile holds FatSecret foods. */
  attribution?: typeof FATSECRET_ATTRIBUTION
}

/**
 * Snapshot for one arbitrary crawlable window. Raw heart-rate buckets are only
 * loaded for short windows; everything else is complete for the range.
 */
export async function exportRangeForAgent(
  userId: string,
  range: AgentRange
): Promise<AgentRangeExport> {
  const includeHrSamples = shouldIncludeHeartRateSamples(range)
  const { user, agentTz, raw, counts, fatSecret } = await loadAgentProfileData(
    userId,
    // Bound by the requested window, not "recent days", so an explicit past
    // span still returns its own heart-rate buckets.
    includeHrSamples ? { fromDay: range.from, toDay: range.to } : null
  )

  const { text: contextSummary } = await buildUserContext({
    userId,
    clientTimeZone: agentTz,
    includeFasting: false,
  })

  return {
    exportedAt: new Date().toISOString(),
    profile: toAgentJson(user),
    contextSummary,
    rollup: buildAgentRangeRollup(raw, user.timeZone, range),
    counts,
    heartRateSamplesOmitted: !includeHrSamples,
    ...fatSecret,
  }
}
