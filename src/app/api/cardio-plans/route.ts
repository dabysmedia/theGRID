import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  parseYyyyMmDdToStoredDate,
  utcCalendarDayRangeInclusive,
} from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import { normalizePlannedCardioMinutes } from "@/lib/cardio-plan"

/**
 * Planned cardio (see `src/lib/cardio-plan.ts`). Mirrors `/api/workout-plans`, but rows
 * live in `PlannedCardio`, which no grade/XP/cardio-total query reads.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const select = { id: true, date: true, minutes: true } as const

function noStore<T>(body: T, init?: ResponseInit) {
  return NextResponse.json(body, {
    ...init,
    headers: { "Cache-Control": "no-store, must-revalidate" },
  })
}

function readDate(value: unknown): string | null {
  const date = String(value ?? "").trim()
  if (!DATE_RE.test(date)) return null
  try {
    parseYyyyMmDdToStoredDate(date)
    return date
  } catch {
    return null
  }
}

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const from = readDate(searchParams.get("from"))
    const to = readDate(searchParams.get("to"))
    if (!from || !to || from > to) {
      return noStore({ error: "Valid from/to dates are required." }, { status: 400 })
    }
    const plans = await prisma.plannedCardio.findMany({
      where: { userId, date: utcCalendarDayRangeInclusive(from, to) },
      orderBy: { date: "asc" },
      select,
    })
    return noStore({ plans })
  } catch (error) {
    if (error instanceof UserError) {
      return noStore({ error: error.message }, { status: error.status })
    }
    return noStore({ error: "Failed to load planned cardio." }, { status: 500 })
  }
}

/** Plan (or re-plan) cardio for a day. Body: `{ date, minutes? }` — minutes default to 30. */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => ({}))) as { date?: unknown; minutes?: unknown }
    const date = readDate(body.date)
    if (!date) return noStore({ error: "A valid date is required." }, { status: 400 })
    const minutes = normalizePlannedCardioMinutes(body.minutes)
    if (minutes == null) {
      return noStore({ error: "Planned cardio must be 1–600 minutes." }, { status: 400 })
    }
    const storedDate = parseYyyyMmDdToStoredDate(date)
    const plan = await prisma.plannedCardio.upsert({
      where: { userId_date: { userId, date: storedDate } },
      create: { userId, date: storedDate, minutes },
      update: { minutes },
      select,
    })
    return noStore(plan, { status: 201 })
  } catch (error) {
    if (error instanceof UserError) {
      return noStore({ error: error.message }, { status: error.status })
    }
    console.error("[cardio-plans POST]", error)
    return noStore({ error: "Failed to plan cardio." }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const id = new URL(req.url).searchParams.get("id")?.trim()
    if (!id) return noStore({ error: "Plan ID is required." }, { status: 400 })
    const { count } = await prisma.plannedCardio.deleteMany({ where: { id, userId } })
    if (!count) return noStore({ error: "Planned cardio not found." }, { status: 404 })
    return noStore({ success: true })
  } catch (error) {
    if (error instanceof UserError) {
      return noStore({ error: error.message }, { status: error.status })
    }
    return noStore({ error: "Failed to remove planned cardio." }, { status: 500 })
  }
}
