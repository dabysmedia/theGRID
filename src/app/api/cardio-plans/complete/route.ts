import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { parseYyyyMmDdToStoredDate, utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import { DEFAULT_STEPS_TIMEZONE, resolveStepsTimezone, stepsRefDayKey } from "@/lib/steps-day"
import { isFuturePlanDay } from "@/lib/workouts/plan-day"

function noStore<T>(body: T, init?: ResponseInit) {
  return NextResponse.json(body, {
    ...init,
    headers: { "Cache-Control": "no-store, must-revalidate" },
  })
}

/**
 * Complete a planned cardio session: log it as a real (manual) CardioEntry on its day
 * and remove the plan, atomically. Only from that day onward — a future plan can't be
 * completed early. Body: `{ id }`. This is the only way planned cardio ever counts.
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => ({}))) as { id?: unknown }
    const id = typeof body.id === "string" ? body.id.trim() : ""
    if (!id) return noStore({ error: "Plan ID is required." }, { status: 400 })

    const [plan, user] = await Promise.all([
      prisma.plannedCardio.findFirst({ where: { id, userId } }),
      prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } }),
    ])
    if (!plan) return noStore({ error: "Planned cardio not found." }, { status: 404 })

    const timeZone = resolveStepsTimezone(user?.timeZone ?? DEFAULT_STEPS_TIMEZONE)
    const planDay = utcCalendarDayKeyFromIso(plan.date)
    const now = new Date()
    if (isFuturePlanDay(planDay, now, timeZone)) {
      return noStore({ error: "This cardio is planned for a future day." }, { status: 409 })
    }

    // Same day bucketing and clock anchoring as a manual log from the Cardio tracker.
    const dayKey = stepsRefDayKey(planDay, now, timeZone)
    const [session] = await prisma.$transaction([
      prisma.cardioEntry.create({
        data: {
          date: parseYyyyMmDdToStoredDate(dayKey),
          startTime: new Date(now.getTime() - plan.minutes * 60_000),
          endTime: now,
          activityType: "cardio",
          minutes: plan.minutes,
          userId,
        },
        select: { id: true, activityType: true, minutes: true, date: true },
      }),
      prisma.plannedCardio.delete({ where: { id: plan.id } }),
    ])
    return noStore(session, { status: 201 })
  } catch (error) {
    if (error instanceof UserError) {
      return noStore({ error: error.message }, { status: error.status })
    }
    console.error("[cardio-plans complete]", error)
    return noStore({ error: "Failed to log planned cardio." }, { status: 500 })
  }
}
