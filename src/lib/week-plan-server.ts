import "server-only"

import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import { withoutWalkingCardio } from "@/lib/cardio"
import {
  parseYyyyMmDdToStoredDate,
  utcCalendarDayKeyFromIso,
  utcCalendarDayRangeInclusive,
  utcRangeWhereForCalendarDay,
} from "@/lib/dateStorage"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"
import { getTrackingPeriod, type TrackingPeriod } from "@/lib/work-cycle"
import { normalizeTrainingSplit, trainingSplitFocuses } from "@/lib/workouts/training-split"
import {
  findMissed,
  focusForName,
  moveTargets,
  normalizeCardioPlacement,
  normalizePlanMode,
  normalizeSlot,
  parseSlots,
  periodDayLabel,
  REST_SLOT,
  periodWord,
  planNextKey,
  planNextPromptFrom,
  planWeekKey,
  reconcileDay,
  suggestTrainingDays,
  templateFill,
  unplannedWorkouts,
  type DayPlanResponse,
  type InboxItem,
  type InboxResponse,
  type MissedAction,
  type PlanMode,
  type PlanSlotWorkout,
  type WeekPlanDay,
  type WeekPlanResponse,
  type WeekPlanSave,
  type WeekPlanSlot,
} from "@/lib/week-plan"
import { workoutFromName } from "@/lib/week-plan-draft"

/**
 * The server half of week planning (see src/lib/week-plan.ts): the wizard's week, saving it,
 * the repeating week, the bell's items and the missed-day answers. Every read is bounded by
 * the member's own tracking period; writes only ever touch rows that are still plans
 * (`planned` sessions and PlannedCardio), never a started or finished workout.
 */

const profileSelect = {
  id: true,
  timeZone: true,
  trainingSplit: true,
  planMode: true,
  workCycleEnabled: true,
  workCycleAnchorDate: true,
  workCycleLength: true,
  workCyclePatternJson: true,
  workoutGoalPerCycle: true,
} as const

/** How far back the split's last-trained focus is looked for. */
const FOCUS_HISTORY_DAYS = 42

type PlanProfile = NonNullable<Awaited<ReturnType<typeof loadProfile>>>

async function loadProfile(userId: string) {
  const profile = await prisma.user.findUnique({ where: { id: userId }, select: profileSelect })
  if (!profile) throw new UserError("Unknown profile.", 404)
  return profile
}

function periodOf(profile: PlanProfile, day: string): TrackingPeriod {
  return getTrackingPeriod(day, {
    enabled: profile.workCycleEnabled,
    anchorDate: profile.workCycleAnchorDate,
    length: profile.workCycleLength,
    patternJson: profile.workCyclePatternJson,
    goal: profile.workoutGoalPerCycle,
  })
}

type Logged = Map<string, { workouts: string[]; cardioMinutes: number }>

/** What was logged on each day: completed workouts (sessions and synced entries) and cardio. */
async function loggedDays(userId: string, from: string, to: string): Promise<Logged> {
  const date = utcCalendarDayRangeInclusive(from, to)
  const [sessions, entries, cardio, runs] = await Promise.all([
    prisma.workoutSession.findMany({ where: { userId, status: "completed", date }, select: { date: true, name: true } }),
    prisma.workoutEntry.findMany({ where: { userId, date }, select: { date: true, name: true } }),
    prisma.cardioEntry
      .findMany({
        where: { userId, date, deletedAt: null },
        select: { date: true, minutes: true, source: true, displayName: true },
      })
      .then(withoutWalkingCardio),
    prisma.runEntry.findMany({ where: { userId, date }, select: { date: true, duration: true } }),
  ])
  const days: Logged = new Map()
  const day = (stored: Date) => {
    const key = utcCalendarDayKeyFromIso(stored)
    let record = days.get(key)
    if (!record) days.set(key, (record = { workouts: [], cardioMinutes: 0 }))
    return record
  }
  for (const row of [...sessions, ...entries]) day(row.date).workouts.push(row.name)
  for (const row of cardio) day(row.date).cardioMinutes += row.minutes ?? 0
  // A run with no recorded duration still counts as cardio that day.
  for (const row of runs) day(row.date).cardioMinutes += row.duration ?? 1
  return days
}

type Plans = {
  workouts: { id: string; date: string; name: string }[]
  cardio: { id: string; date: string; minutes: number; placement: ReturnType<typeof normalizeCardioPlacement> }[]
}

async function plansIn(userId: string, from: string, to: string): Promise<Plans> {
  const date = utcCalendarDayRangeInclusive(from, to)
  const [workouts, cardio] = await Promise.all([
    prisma.workoutSession.findMany({
      where: { userId, status: "planned", date },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: { id: true, date: true, name: true },
    }),
    prisma.plannedCardio.findMany({
      where: { userId, date },
      orderBy: { date: "asc" },
      select: { id: true, date: true, minutes: true, placement: true },
    }),
  ])
  return {
    workouts: workouts.map((row) => ({ id: row.id, date: utcCalendarDayKeyFromIso(row.date), name: row.name })),
    cardio: cardio.map((row) => ({
      id: row.id,
      date: utcCalendarDayKeyFromIso(row.date),
      minutes: row.minutes,
      placement: normalizeCardioPlacement(row.placement),
    })),
  }
}

/** Unstarted plans from before this period: a missed plan quietly goes once its week is over. */
async function dropStalePlans(userId: string, periodStart: string) {
  const before = { lt: utcRangeWhereForCalendarDay(periodStart).gte }
  await prisma.$transaction([
    prisma.workoutSession.deleteMany({ where: { userId, status: "planned", date: before } }),
    prisma.plannedCardio.deleteMany({ where: { userId, date: before } }),
  ])
}

type Routine = { id: string; name: string; exercises: string; coverImageUrl: string | null }

async function routinesOf(userId: string): Promise<Routine[]> {
  return prisma.workoutTemplate.findMany({
    where: { userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, exercises: true, coverImageUrl: true },
  })
}

/** A planned session's row: a copy of its routine, as `/api/workout-plans` makes one. */
function sessionRow(userId: string, date: string, workout: PlanSlotWorkout, routines: readonly Routine[]) {
  const routine = workout.templateId ? routines.find((row) => row.id === workout.templateId) : undefined
  const stored = parseYyyyMmDdToStoredDate(date)
  return {
    name: workout.name,
    date: stored,
    startedAt: stored,
    status: "planned",
    exercises: routine?.exercises ?? "[]",
    coverImageUrl: routine?.coverImageUrl ?? null,
    userId,
  }
}

async function templateOf(userId: string, period: TrackingPeriod) {
  const row = await prisma.weekTemplate.findUnique({ where: { userId } })
  if (!row || row.mode !== period.mode || row.length !== period.length) return null
  return row
}

/**
 * Fills the period in from the repeating week, once: the period is claimed first, inside the
 * same transaction, so two requests landing together can't fill it twice, and a plan the
 * member deletes afterwards stays deleted. True when anything was added.
 */
async function applyTemplate(userId: string, period: TrackingPeriod, today: string): Promise<boolean> {
  const template = await templateOf(userId, period)
  if (!template || (template.appliedThrough != null && template.appliedThrough >= period.startDate)) return false
  const [plans, logged, routines] = await Promise.all([
    plansIn(userId, period.startDate, period.endDate),
    loggedDays(userId, period.startDate, period.endDate),
    routinesOf(userId),
  ])
  const fill = templateFill({
    slots: parseSlots(template.slotsJson, period.length),
    dates: period.dates,
    today,
    plannedWorkoutDays: new Set(plans.workouts.map((row) => row.date)),
    trainedDays: new Set([...logged].filter(([, day]) => day.workouts.length > 0).map(([date]) => date)),
    plannedCardioDays: new Set(plans.cardio.map((row) => row.date)),
  })
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.weekTemplate.updateMany({
      where: { id: template.id, OR: [{ appliedThrough: null }, { appliedThrough: { lt: period.startDate } }] },
      data: { appliedThrough: period.startDate },
    })
    if (claimed.count === 0) return false
    for (const day of fill) {
      for (const workout of day.workouts) {
        await tx.workoutSession.create({ data: sessionRow(userId, day.date, workout, routines) })
      }
      if (day.cardio) {
        await tx.plannedCardio.create({
          data: {
            userId,
            date: parseYyyyMmDdToStoredDate(day.date),
            minutes: day.cardio.minutes,
            placement: day.cardio.placement,
          },
        })
      }
    }
    return fill.length > 0
  })
}

/** Completed workouts in the period up to today. */
function doneIn(period: TrackingPeriod, today: string, logged: Logged): number {
  return period.dates
    .filter((date) => date <= today)
    .reduce((sum, date) => sum + (logged.get(date)?.workouts.length ?? 0), 0)
}

/* ── The wizard ──────────────────────────────────────────────────────────── */

export async function loadWeekPlan(
  userId: string,
  which: "current" | "next" = "current",
  now: Date = new Date(),
): Promise<WeekPlanResponse> {
  const profile = await loadProfile(userId)
  const today = stepsDayKey(now, profile.timeZone)
  const current = periodOf(profile, today)
  const period = which === "next" ? periodOf(profile, current.nextStartDate) : current
  if (which === "current") await applyTemplate(userId, period, today)

  const focuses = trainingSplitFocuses(normalizeTrainingSplit(profile.trainingSplit))
  const [plans, logged, routines, template, history] = await Promise.all([
    plansIn(userId, period.startDate, period.endDate),
    loggedDays(userId, period.startDate, period.endDate),
    routinesOf(userId),
    templateOf(userId, period),
    prisma.workoutSession.findMany({
      where: {
        userId,
        status: "completed",
        date: utcCalendarDayRangeInclusive(addDaysToYmd(today, -FOCUS_HISTORY_DAYS), today),
      },
      orderBy: [{ date: "desc" }, { startedAt: "desc" }],
      select: { name: true },
      take: 30,
    }),
  ])

  const days: WeekPlanDay[] = period.dates.map((date) => {
    const cardio = plans.cardio.find((row) => row.date === date)
    return {
      date,
      label: periodDayLabel(period, date),
      past: date < today,
      today: date === today,
      done: logged.get(date) ?? { workouts: [], cardioMinutes: 0 },
      plan: {
        workouts: plans.workouts.filter((row) => row.date === date).map(({ id, name }) => ({ id, name })),
        cardio: cardio ? { id: cardio.id, minutes: cardio.minutes, placement: cardio.placement } : null,
      },
    }
  })
  const done = doneIn(period, today, logged)
  const plannedAhead = plans.workouts.some((row) => row.date >= today)
  const lastFocus = history.map((row) => focusForName(row.name, focuses)).find((focus) => focus != null)

  return {
    today,
    period: {
      startDate: period.startDate,
      endDate: period.endDate,
      mode: period.mode,
      length: period.length,
      goal: period.goal,
      which,
    },
    days,
    done,
    repeat: template ? { slots: parseSlots(template.slotsJson, period.length) } : null,
    suggestedDays: plannedAhead ? [] : suggestTrainingDays({ period, today, goal: period.goal, done }),
    routines: routines.map(({ id, name }) => ({ id, name })),
    split: normalizeTrainingSplit(profile.trainingSplit),
    lastFocusId: lastFocus?.id ?? null,
    planMode: normalizePlanMode(profile.planMode),
  }
}

function readSave(raw: unknown): WeekPlanSave {
  if (!raw || typeof raw !== "object") throw new UserError("Send the week to plan.", 400)
  const body = raw as Record<string, unknown>
  const periodStart = typeof body.periodStart === "string" ? body.periodStart : ""
  if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart)) throw new UserError("Pick the week to plan.", 400)
  const days = (Array.isArray(body.days) ? body.days : []).flatMap((entry) => {
    const row = entry as Record<string, unknown> | null
    const date = typeof row?.date === "string" ? row.date : ""
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? [{ date, slot: normalizeSlot(row?.slot) }] : []
  })
  let repeat: WeekPlanSave["repeat"]
  if (body.repeat === null) repeat = null
  else if (body.repeat && typeof body.repeat === "object") {
    const slots = (body.repeat as { slots?: unknown }).slots
    if (!Array.isArray(slots)) throw new UserError("Send every day of the repeating week.", 400)
    repeat = { slots: slots.map(normalizeSlot) }
  }
  return { periodStart, days, repeat }
}

/** Only the member's own routines are copied; anything else plans by name alone. */
function ownRoutines(slot: WeekPlanSlot, routines: readonly Routine[]): WeekPlanSlot {
  return {
    ...slot,
    workouts: slot.workouts.map((workout) =>
      workout.templateId && !routines.some((row) => row.id === workout.templateId)
        ? { ...workout, templateId: null }
        : workout,
    ),
  }
}

/**
 * Saves the week from the wizard in one transaction: every day from today to the period's end
 * gets exactly the plans sent (rest when left out); past days are never touched. A planned
 * session the day still wants is kept as it is, so exercises edited into it survive. The week's
 * "plan your week" prompt is answered, and the repeating week is saved, stopped or left alone;
 * left alone, it no longer fills this period in (the member just planned it by hand).
 */
export async function saveWeekPlan(userId: string, raw: unknown, now: Date = new Date()): Promise<WeekPlanResponse> {
  const body = readSave(raw)
  const profile = await loadProfile(userId)
  const today = stepsDayKey(now, profile.timeZone)
  const current = periodOf(profile, today)
  const which = body.periodStart === current.startDate ? "current" : body.periodStart === current.nextStartDate ? "next" : null
  if (!which) throw new UserError("Only this week or the next can be planned.", 400)
  const period = which === "current" ? current : periodOf(profile, current.nextStartDate)
  if (body.repeat && body.repeat.slots.length !== period.length) {
    throw new UserError(`The repeating ${period.mode === "rotation" ? "rotation" : "week"} needs all ${period.length} days.`, 400)
  }

  const open = period.dates.filter((date) => date >= today)
  const [routines, plans] = await Promise.all([
    routinesOf(userId),
    open.length ? plansIn(userId, open[0]!, open[open.length - 1]!) : Promise.resolve<Plans>({ workouts: [], cardio: [] }),
  ])
  const sent = new Map(body.days.map((day) => [day.date, ownRoutines(day.slot, routines)]))

  await prisma.$transaction(async (tx) => {
    const remove: string[] = []
    for (const date of open) {
      const slot = sent.get(date) ?? REST_SLOT
      const day = reconcileDay(
        plans.workouts.filter((row) => row.date === date),
        slot.workouts,
      )
      remove.push(...day.remove)
      for (const workout of day.create) {
        await tx.workoutSession.create({ data: sessionRow(userId, date, workout, routines) })
      }
      const cardio = plans.cardio.find((row) => row.date === date)
      if (cardio && !slot.cardio) await tx.plannedCardio.deleteMany({ where: { id: cardio.id, userId } })
      else if (cardio && slot.cardio) {
        await tx.plannedCardio.updateMany({
          where: { id: cardio.id, userId },
          data: { minutes: slot.cardio.minutes, placement: slot.cardio.placement },
        })
      } else if (slot.cardio) {
        await tx.plannedCardio.create({
          data: {
            userId,
            date: parseYyyyMmDdToStoredDate(date),
            minutes: slot.cardio.minutes,
            placement: slot.cardio.placement,
          },
        })
      }
    }
    // Only rows still plans: one started meanwhile is left alone.
    if (remove.length) await tx.workoutSession.deleteMany({ where: { id: { in: remove }, userId, status: "planned" } })
    const key = planWeekKey(period.startDate)
    await tx.inboxDismissal.upsert({ where: { userId_key: { userId, key } }, create: { userId, key }, update: {} })
    if (body.repeat) {
      const data = {
        mode: period.mode,
        length: period.length,
        slotsJson: JSON.stringify(body.repeat.slots.map((slot) => ownRoutines(slot, routines))),
        // This period was just planned by hand; the template takes over from the next one.
        appliedThrough: period.startDate,
      }
      await tx.weekTemplate.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    } else if (body.repeat === null) {
      await tx.weekTemplate.deleteMany({ where: { userId } })
    } else {
      await tx.weekTemplate.updateMany({
        where: { userId, OR: [{ appliedThrough: null }, { appliedThrough: { lt: period.startDate } }] },
        data: { appliedThrough: period.startDate },
      })
    }
  })
  return loadWeekPlan(userId, which, now)
}

/* ── One day, from the hub's calendar ──────────────────────────────────────── */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function readDay(value: unknown): string {
  if (typeof value !== "string" || !DAY_RE.test(value)) throw new UserError("Pick a day to plan.", 400)
  return value
}

/**
 * Each day of a period as a slot: what's planned, or for a day gone by with nothing planned,
 * what was trained. This is what "Repeat every week" turns into the repeating week.
 */
function livedSlots(
  period: TrackingPeriod,
  today: string,
  plans: Plans,
  logged: Logged,
  options: { split: string; routines: { id: string; name: string }[] },
): WeekPlanSlot[] {
  return period.dates.map((date) => {
    const planned = plans.workouts.filter((row) => row.date === date).map((row) => workoutFromName(row.name, options))
    const done = date < today && planned.length === 0 ? (logged.get(date)?.workouts ?? []).map((name) => workoutFromName(name, options)) : []
    const cardio = plans.cardio.find((row) => row.date === date)
    return normalizeSlot({ workouts: planned.length ? planned : done, cardio: cardio ? { minutes: cardio.minutes, placement: cardio.placement } : null })
  })
}

export async function loadDayPlan(userId: string, rawDate: unknown, now: Date = new Date()): Promise<DayPlanResponse> {
  const date = readDay(rawDate)
  const profile = await loadProfile(userId)
  const today = stepsDayKey(now, profile.timeZone)
  const period = periodOf(profile, date)
  const split = normalizeTrainingSplit(profile.trainingSplit)
  const [plans, logged, routines, template] = await Promise.all([
    plansIn(userId, period.startDate, period.endDate),
    loggedDays(userId, period.startDate, period.endDate),
    routinesOf(userId),
    templateOf(userId, period),
  ])
  const options = { split, routines: routines.map(({ id, name }) => ({ id, name })) }
  const cardio = plans.cardio.find((row) => row.date === date)
  return {
    today,
    date,
    label: periodDayLabel(period, date),
    editable: date >= today,
    slot: normalizeSlot({
      workouts: plans.workouts.filter((row) => row.date === date).map((row) => workoutFromName(row.name, options)),
      cardio: cardio ? { minutes: cardio.minutes, placement: cardio.placement } : null,
    }),
    routines: options.routines,
    split,
    period: {
      startDate: period.startDate,
      endDate: period.endDate,
      mode: period.mode,
      goal: period.goal,
      planned: plans.workouts.filter((row) => row.date >= today).length,
      done: doneIn(period, today, logged),
    },
    repeat: template != null,
  }
}

/**
 * Saves one day from the hub's calendar (today or later): exactly the plans sent, kept where
 * the day still wants them, as the wizard does a whole week. With a repeating week on, that
 * day of it follows. `repeat` turns the repeating week on (as this period is lived and
 * planned) or off.
 */
export async function saveDayPlan(userId: string, raw: unknown, now: Date = new Date()): Promise<DayPlanResponse> {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const date = readDay(body.date)
  const profile = await loadProfile(userId)
  const today = stepsDayKey(now, profile.timeZone)
  const period = periodOf(profile, date)
  const hasSlot = body.slot !== undefined
  if (hasSlot && date < today) throw new UserError("Only today or a day ahead can be planned.", 400)
  const repeat = typeof body.repeat === "boolean" ? body.repeat : undefined
  if (!hasSlot && repeat === undefined) throw new UserError("Send the day's plan.", 400)

  const routines = await routinesOf(userId)
  if (hasSlot) {
    const slot = ownRoutines(normalizeSlot(body.slot), routines)
    const plans = await plansIn(userId, date, date)
    const day = reconcileDay(plans.workouts, slot.workouts)
    const cardio = plans.cardio[0]
    const template = await templateOf(userId, period)
    await prisma.$transaction(async (tx) => {
      for (const workout of day.create) await tx.workoutSession.create({ data: sessionRow(userId, date, workout, routines) })
      if (day.remove.length) await tx.workoutSession.deleteMany({ where: { id: { in: day.remove }, userId, status: "planned" } })
      if (cardio && !slot.cardio) await tx.plannedCardio.deleteMany({ where: { id: cardio.id, userId } })
      else if (cardio && slot.cardio) {
        await tx.plannedCardio.updateMany({
          where: { id: cardio.id, userId },
          data: { minutes: slot.cardio.minutes, placement: slot.cardio.placement },
        })
      } else if (slot.cardio) {
        await tx.plannedCardio.create({
          data: { userId, date: parseYyyyMmDdToStoredDate(date), minutes: slot.cardio.minutes, placement: slot.cardio.placement },
        })
      }
      if (template && repeat !== false) {
        const slots = parseSlots(template.slotsJson, period.length)
        slots[period.dates.indexOf(date)] = slot
        await tx.weekTemplate.update({ where: { id: template.id }, data: { slotsJson: JSON.stringify(slots) } })
      }
    })
  }
  if (repeat === false) await prisma.weekTemplate.deleteMany({ where: { userId } })
  else if (repeat === true) {
    const [plans, logged] = await Promise.all([
      plansIn(userId, period.startDate, period.endDate),
      loggedDays(userId, period.startDate, period.endDate),
    ])
    const options = { split: normalizeTrainingSplit(profile.trainingSplit), routines: routines.map(({ id, name }) => ({ id, name })) }
    const data = {
      mode: period.mode,
      length: period.length,
      slotsJson: JSON.stringify(livedSlots(period, today, plans, logged, options).map((slot) => ownRoutines(slot, routines))),
      // This period (and any already planned before it) stays as planned; the next one fills in.
      appliedThrough: period.startDate > periodOf(profile, today).startDate ? period.startDate : periodOf(profile, today).startDate,
    }
    await prisma.weekTemplate.upsert({ where: { userId }, create: { userId, ...data }, update: data })
  }
  return loadDayPlan(userId, date, now)
}

/* ── The bell ────────────────────────────────────────────────────────────── */

/**
 * What waits in the bell: the week's unplanned workouts (until the week is planned, confirmed
 * or dismissed, and never with a repeating week on) and each plan that didn't happen this
 * period, with where it can go. Opening it also tidies up: plans from earlier periods are
 * dropped and a repeating week fills the new period in.
 */
export async function loadInbox(userId: string, now: Date = new Date()): Promise<InboxResponse> {
  const profile = await loadProfile(userId)
  const today = stepsDayKey(now, profile.timeZone)
  const period = periodOf(profile, today)
  await dropStalePlans(userId, period.startDate)
  await applyTemplate(userId, period, today)

  const key = planWeekKey(period.startDate)
  const [plans, logged, template, dismissed] = await Promise.all([
    plansIn(userId, period.startDate, period.endDate),
    loggedDays(userId, period.startDate, period.endDate),
    templateOf(userId, period),
    prisma.inboxDismissal.findUnique({ where: { userId_key: { userId, key } }, select: { id: true } }),
  ])
  const label = (date: string) => periodDayLabel(period, date)
  const items: InboxItem[] = []

  const done = doneIn(period, today, logged)
  const planned = plans.workouts.filter((row) => row.date >= today).length
  const unplanned = unplannedWorkouts({ goal: period.goal, done, planned })
  const openDays = period.dates.some((date) => date >= today)
  if (unplanned > 0 && openDays && !dismissed && !template) {
    items.push({
      kind: "plan-week",
      key,
      periodStart: period.startDate,
      period: periodWord(period),
      goal: period.goal,
      done,
      planned,
      unplanned,
    })
  }

  // Near the end of the period (Sunday, or a rotation's second night shift): is the next one planned?
  if (today >= planNextPromptFrom(period)) {
    const next = periodOf(profile, addDaysToYmd(period.endDate, 1))
    const nextKey = planNextKey(next.startDate)
    const [nextPlans, nextTemplate, nextDismissed] = await Promise.all([
      plansIn(userId, next.startDate, next.endDate),
      templateOf(userId, next),
      prisma.inboxDismissal.findUnique({ where: { userId_key: { userId, key: nextKey } }, select: { id: true } }),
    ])
    const nextUnplanned = unplannedWorkouts({ goal: next.goal, done: 0, planned: nextPlans.workouts.length })
    // A repeating week fills the next one in by itself.
    if (nextUnplanned > 0 && !nextTemplate && !nextDismissed) {
      items.push({
        kind: "plan-next",
        key: nextKey,
        periodStart: next.startDate,
        period: next.mode === "rotation" ? "next rotation" : "next week",
        goal: next.goal,
        planned: nextPlans.workouts.length,
        unplanned: nextUnplanned,
      })
    }
  }

  const missed = findMissed({
    today,
    periodStart: period.startDate,
    workouts: plans.workouts,
    cardio: plans.cardio,
    trainedDays: new Set([...logged].filter(([, day]) => day.workouts.length > 0).map(([date]) => date)),
    cardioDays: new Set([...logged].filter(([, day]) => day.cardioMinutes > 0).map(([date]) => date)),
  })
  const ahead = <T extends { date: string }>(rows: T[]) => rows.filter((row) => row.date >= today)
  const workoutDays = new Set(plans.workouts.map((row) => row.date))
  const cardioDays = new Set(plans.cardio.map((row) => row.date))
  for (const row of missed.workouts) {
    items.push({
      kind: "missed-workout",
      key: `missed-workout:${row.id}`,
      id: row.id,
      date: row.date,
      label: label(row.date),
      name: row.name,
      moveTo: moveTargets({ today, dates: period.dates, taken: workoutDays }).map((date) => ({ date, label: label(date) })),
      swapWith: ahead(plans.workouts).map((other) => ({ id: other.id, date: other.date, label: label(other.date), name: other.name })),
    })
  }
  for (const row of missed.cardio) {
    items.push({
      kind: "missed-cardio",
      key: `missed-cardio:${row.id}`,
      id: row.id,
      date: row.date,
      label: label(row.date),
      minutes: row.minutes,
      placement: row.placement,
      moveTo: moveTargets({ today, dates: period.dates, taken: cardioDays }).map((date) => ({ date, label: label(date) })),
      swapWith: ahead(plans.cardio).map((other) => ({ id: other.id, date: other.date, label: label(other.date), minutes: other.minutes })),
    })
  }
  return { today, planMode: normalizePlanMode(profile.planMode), items }
}

/** "Not this week" / "Not now": the prompt goes until its period comes round again. */
export async function dismissInboxItem(userId: string, key: unknown) {
  if (typeof key !== "string" || !(key.startsWith("plan-week:") || key.startsWith("plan-next:"))) throw new UserError("Nothing to dismiss.", 400)
  await prisma.inboxDismissal.upsert({ where: { userId_key: { userId, key } }, create: { userId, key }, update: {} })
}

function readMissed(raw: unknown): MissedAction {
  const body = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const kind = body.kind === "cardio" ? "cardio" : body.kind === "workout" ? "workout" : null
  const id = typeof body.id === "string" ? body.id : ""
  if (!kind || !id) throw new UserError("Pick the plan to change.", 400)
  if (body.action === "move" && typeof body.to === "string") return { kind, id, action: "move", to: body.to }
  if (body.action === "swap" && typeof body.withId === "string") return { kind, id, action: "swap", withId: body.withId }
  if (body.action === "drop") return { kind, id, action: "drop" }
  throw new UserError("Move, swap or drop it.", 400)
}

/**
 * Answers a missed plan. Move: to an open day from today to the period's end. Swap: trades
 * days with a plan from today on (the other one takes the missed day and shows as missed in
 * its place). Drop: it's gone. Only plans move; a started or finished workout never does.
 */
export async function resolveMissed(userId: string, raw: unknown, now: Date = new Date()): Promise<InboxResponse> {
  const action = readMissed(raw)
  const profile = await loadProfile(userId)
  const today = stepsDayKey(now, profile.timeZone)
  const period = periodOf(profile, today)
  const plans = await plansIn(userId, period.startDate, period.endDate)
  const rows = action.kind === "workout" ? plans.workouts : plans.cardio
  const row = rows.find((candidate) => candidate.id === action.id)
  if (!row) throw new UserError("That plan has already changed.", 404)

  if (action.action === "drop") {
    if (action.kind === "workout") {
      await prisma.workoutSession.deleteMany({ where: { id: row.id, userId, status: "planned" } })
    } else {
      await prisma.plannedCardio.deleteMany({ where: { id: row.id, userId } })
    }
  } else if (action.action === "move") {
    const open = moveTargets({ today, dates: period.dates, taken: new Set(rows.map((other) => other.date)) })
    if (!open.includes(action.to)) throw new UserError("Pick an open day from today on.", 400)
    const stored = parseYyyyMmDdToStoredDate(action.to)
    if (action.kind === "workout") {
      const { count } = await prisma.workoutSession.updateMany({
        where: { id: row.id, userId, status: "planned" },
        data: { date: stored, startedAt: stored },
      })
      if (!count) throw new UserError("That workout has already started.", 409)
    } else {
      await prisma.plannedCardio.updateMany({ where: { id: row.id, userId }, data: { date: stored } })
    }
  } else {
    const other = rows.find((candidate) => candidate.id === action.withId)
    if (!other || other.id === row.id || other.date < today) throw new UserError("Pick a plan from today on.", 400)
    if (action.kind === "workout") {
      const a = parseYyyyMmDdToStoredDate(row.date)
      const b = parseYyyyMmDdToStoredDate(other.date)
      await prisma.$transaction(async (tx) => {
        const first = await tx.workoutSession.updateMany({
          where: { id: row.id, userId, status: "planned" },
          data: { date: b, startedAt: b },
        })
        const second = await tx.workoutSession.updateMany({
          where: { id: other.id, userId, status: "planned" },
          data: { date: a, startedAt: a },
        })
        if (!first.count || !second.count) throw new UserError("One of those workouts has already started.", 409)
      })
    } else {
      // One cardio plan per day: trade what the two days hold rather than their dates.
      const mine = plans.cardio.find((candidate) => candidate.id === row.id)!
      const theirs = plans.cardio.find((candidate) => candidate.id === other.id)!
      await prisma.$transaction([
        prisma.plannedCardio.update({
          where: { id: mine.id },
          data: { minutes: theirs.minutes, placement: theirs.placement },
        }),
        prisma.plannedCardio.update({
          where: { id: theirs.id },
          data: { minutes: mine.minutes, placement: mine.placement },
        }),
      ])
    }
  }
  return loadInbox(userId, now)
}

export async function setPlanMode(userId: string, value: unknown): Promise<PlanMode> {
  if (value !== "guide" && value !== "self") throw new UserError("Choose Guide me or I'll plan myself.", 400)
  const row = await prisma.user.update({ where: { id: userId }, data: { planMode: value }, select: { planMode: true } })
  return normalizePlanMode(row.planMode)
}
