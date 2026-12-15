/**
 * The fasting tracker on the server: reads and writes FastingPlan and FastEntry
 * for /api/fasting. Every call first writes down what the schedule did since
 * the last one (src/lib/fasting-cycle.ts: fasts closed at their goal, new fasts
 * started as eating windows closed), so what is stored matches what the app
 * counted down. Everything answers with the whole state, as GET does.
 */
import "server-only"

import {
  advanceSchedule,
  clampFastHours,
  DAY_MS,
  DEFAULT_FASTING_PLAN,
  eatHoursFor,
  fastTimesProblem,
  MIN_FAST_MS,
  type FastRecord,
  type FastingPlanState,
} from "@/lib/fasting-cycle"
import { prisma } from "@/lib/prisma"

/** How far back the app is sent fasts: the week chart, the streak and the recent list. */
const HISTORY_DAYS = 45
const HISTORY_LIMIT = 60

export class FastingError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

type FastRow = { id: string; startedAt: Date; endedAt: Date | null; goalHours: number; extended: boolean }

const toRecord = (row: FastRow): FastRecord => ({
  id: row.id,
  startedAt: row.startedAt.getTime(),
  endedAt: row.endedAt ? row.endedAt.getTime() : null,
  goalHours: row.goalHours,
  extended: row.extended,
})

const SELECT = { id: true, startedAt: true, endedAt: true, goalHours: true, extended: true } as const

export interface FastingPayload {
  plan: { fastHours: number; eatHours: number; running: boolean }
  /** Newest first. */
  fasts: Array<{ id: string; startedAt: string; endedAt: string | null; goalHours: number; extended: boolean }>
  /** The server's clock, so the app can allow for its own being off. */
  now: string
}

async function loadPlan(userId: string): Promise<FastingPlanState> {
  const row = await prisma.fastingPlan.findUnique({ where: { userId }, select: { fastHours: true, running: true } })
  return row ? { fastHours: clampFastHours(row.fastHours), running: row.running } : DEFAULT_FASTING_PLAN
}

async function latestRow(userId: string): Promise<FastRow | null> {
  return prisma.fastEntry.findFirst({ where: { userId }, orderBy: { startedAt: "desc" }, select: SELECT })
}

async function savePlan(userId: string, patch: Partial<FastingPlanState>): Promise<void> {
  await prisma.fastingPlan.upsert({
    where: { userId },
    create: { userId, fastHours: patch.fastHours ?? DEFAULT_FASTING_PLAN.fastHours, running: patch.running ?? false },
    update: patch,
  })
}

/** Writes down what the schedule did since the last look; returns the plan as it now stands. */
async function catchUp(userId: string, now: number): Promise<FastingPlanState> {
  const plan = await loadPlan(userId)
  const latest = await latestRow(userId)
  const advance = advanceSchedule(plan, latest ? toRecord(latest) : null, now)
  if (latest && advance.closeLatestAt != null) {
    // Only if it is still open: a request alongside may have closed it already.
    await prisma.fastEntry.updateMany({
      where: { id: latest.id, endedAt: null },
      data: { endedAt: new Date(advance.closeLatestAt) },
    })
  }
  for (const fast of advance.created) {
    // Keyed by start, so two requests at once never start the same fast twice.
    await prisma.fastEntry.upsert({
      where: { userId_startedAt: { userId, startedAt: new Date(fast.startedAt) } },
      create: {
        userId,
        startedAt: new Date(fast.startedAt),
        endedAt: fast.endedAt != null ? new Date(fast.endedAt) : null,
        goalHours: fast.goalHours,
      },
      update: fast.endedAt != null ? { endedAt: new Date(fast.endedAt) } : {},
    })
  }
  if (advance.lapsed) {
    await savePlan(userId, { running: false })
    return { ...plan, running: false }
  }
  return plan
}

export async function fastingPayload(userId: string, now = Date.now()): Promise<FastingPayload> {
  const plan = await catchUp(userId, now)
  const rows = await prisma.fastEntry.findMany({
    where: { userId, OR: [{ endedAt: null }, { endedAt: { gte: new Date(now - HISTORY_DAYS * DAY_MS) } }] },
    orderBy: { startedAt: "desc" },
    take: HISTORY_LIMIT,
    select: SELECT,
  })
  return {
    plan: { fastHours: plan.fastHours, eatHours: eatHoursFor(plan.fastHours), running: plan.running },
    fasts: rows.map((row) => ({
      id: row.id,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt ? row.endedAt.toISOString() : null,
      goalHours: row.goalHours,
      extended: row.extended,
    })),
    now: new Date(now).toISOString(),
  }
}

/** An instant from the request (ISO text or epoch ms); undefined when it was left out. */
export function parseInstant(value: unknown, what: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined
  const ms = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : Number.NaN
  if (!Number.isFinite(ms)) throw new FastingError(`That ${what} time isn't valid.`)
  return Math.round(ms)
}

function check(problem: string | null) {
  if (problem) throw new FastingError(problem)
}

/** Starts a fast now, or at the time given (done eating a while ago); the schedule runs from it. */
export async function startFast(userId: string, now: number, startedAtInput?: number): Promise<void> {
  const plan = await catchUp(userId, now)
  const latest = await latestRow(userId)
  if (latest && latest.endedAt == null) throw new FastingError("A fast is already under way.", 409)
  const startedAt = Math.min(startedAtInput ?? now, now)
  check(
    fastTimesProblem({
      startedAt,
      endedAt: null,
      previousEnd: latest?.endedAt ? latest.endedAt.getTime() : null,
      nextStart: null,
      now,
    }),
  )
  await prisma.$transaction([
    prisma.fastingPlan.upsert({
      where: { userId },
      create: { userId, fastHours: plan.fastHours, running: true },
      update: { running: true },
    }),
    prisma.fastEntry.create({ data: { userId, startedAt: new Date(startedAt), goalHours: plan.fastHours } }),
  ])
}

/**
 * Ends the fast under way, now or at the time given; its eating window opens
 * then. A fast ended within a minute of starting was a slip: it goes, and the
 * schedule stops with it (it would otherwise start one again from the fast before).
 */
export async function endFast(userId: string, now: number, endedAtInput?: number): Promise<void> {
  await catchUp(userId, now)
  const latest = await latestRow(userId)
  if (!latest || latest.endedAt != null) throw new FastingError("No fast is under way.", 409)
  const endedAt = Math.min(endedAtInput ?? now, now)
  if (endedAtInput === undefined && endedAt - latest.startedAt.getTime() < MIN_FAST_MS) {
    await prisma.fastEntry.delete({ where: { id: latest.id } })
    await savePlan(userId, { running: false })
    return
  }
  check(
    fastTimesProblem({ startedAt: latest.startedAt.getTime(), endedAt, previousEnd: null, nextStart: null, now }),
  )
  await prisma.fastEntry.update({ where: { id: latest.id }, data: { endedAt: new Date(endedAt) } })
}

/** "Still fasting": the last fast never ended after all. It goes on past its goal until it is ended by hand. */
export async function resumeFast(userId: string, now: number): Promise<void> {
  const plan = await catchUp(userId, now)
  const latest = await latestRow(userId)
  if (!latest || latest.endedAt == null) throw new FastingError("No fast to keep going.", 409)
  const closesAt = latest.endedAt.getTime() + eatHoursFor(plan.fastHours) * 3_600_000
  if (!plan.running || now >= closesAt) throw new FastingError("That eating window has closed.", 409)
  await prisma.$transaction([
    prisma.fastEntry.update({ where: { id: latest.id }, data: { endedAt: null, extended: true } }),
    prisma.fastingPlan.update({ where: { userId }, data: { running: true } }),
  ])
}

/** Stops the schedule: a fast under way ends now (or goes, if it only just began), and none starts after. */
export async function stopFasting(userId: string, now: number): Promise<void> {
  await catchUp(userId, now)
  const latest = await latestRow(userId)
  if (latest && latest.endedAt == null) {
    if (now - latest.startedAt.getTime() < MIN_FAST_MS) await prisma.fastEntry.delete({ where: { id: latest.id } })
    else await prisma.fastEntry.update({ where: { id: latest.id }, data: { endedAt: new Date(now) } })
  }
  await savePlan(userId, { running: false })
}

/** A new ratio. A fast under way takes the new goal at once. */
export async function setFastingPlan(userId: string, now: number, fastHoursInput: unknown): Promise<void> {
  if (fastHoursInput === undefined || !Number.isFinite(Number(fastHoursInput))) {
    throw new FastingError("Pick how many hours to fast.")
  }
  const fastHours = clampFastHours(fastHoursInput)
  await catchUp(userId, now)
  const latest = await latestRow(userId)
  await savePlan(userId, { fastHours })
  if (latest && latest.endedAt == null) {
    await prisma.fastEntry.update({ where: { id: latest.id }, data: { goalHours: fastHours } })
  }
}

/** Moves a fast's start, or a finished fast's end. */
export async function editFast(
  userId: string,
  now: number,
  id: string,
  times: { startedAt?: number; endedAt?: number },
): Promise<void> {
  await catchUp(userId, now)
  const row = await prisma.fastEntry.findFirst({ where: { id, userId }, select: SELECT })
  if (!row) throw new FastingError("That fast isn't there any more.", 404)
  if (row.endedAt == null && times.endedAt !== undefined) throw new FastingError("End the fast to set when it ended.")
  if (times.startedAt === undefined && times.endedAt === undefined) return
  const [previous, next] = await Promise.all([
    prisma.fastEntry.findFirst({
      where: { userId, startedAt: { lt: row.startedAt } },
      orderBy: { startedAt: "desc" },
      select: SELECT,
    }),
    prisma.fastEntry.findFirst({
      where: { userId, startedAt: { gt: row.startedAt } },
      orderBy: { startedAt: "asc" },
      select: SELECT,
    }),
  ])
  const startedAt = times.startedAt ?? row.startedAt.getTime()
  const endedAt = row.endedAt == null ? null : (times.endedAt ?? row.endedAt.getTime())
  check(
    fastTimesProblem({
      startedAt,
      endedAt,
      previousEnd: previous ? (previous.endedAt ?? previous.startedAt).getTime() : null,
      nextStart: next ? next.startedAt.getTime() : null,
      now,
    }),
  )
  await prisma.fastEntry.update({
    where: { id: row.id },
    data: { startedAt: new Date(startedAt), endedAt: endedAt != null ? new Date(endedAt) : null },
  })
}

/**
 * Removes a fast logged by mistake. Removing the latest stops the schedule:
 * it would otherwise start a fast again from the one before.
 */
export async function deleteFast(userId: string, id: string): Promise<void> {
  const row = await prisma.fastEntry.findFirst({ where: { id, userId }, select: { id: true, startedAt: true } })
  if (!row) throw new FastingError("That fast isn't there any more.", 404)
  const later = await prisma.fastEntry.count({ where: { userId, startedAt: { gt: row.startedAt } } })
  await prisma.fastEntry.delete({ where: { id: row.id } })
  if (later === 0) {
    const plan = await prisma.fastingPlan.findUnique({ where: { userId }, select: { id: true } })
    if (plan) await prisma.fastingPlan.update({ where: { userId }, data: { running: false } })
  }
}
