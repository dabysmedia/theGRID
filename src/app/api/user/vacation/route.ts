import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { stepsDayKey } from "@/lib/steps-day"
import { dayAfter, dayBefore, type VacationSpan } from "@/lib/vacation-mode"
import { loadUserVacations, setVacation } from "@/lib/vacation-server"

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The trip a client edits: the one under way or planned (`startDate` = first day away,
 * `endDate` = last day away, both inclusive), or null.
 */
async function reply(userId: string, spans: VacationSpan[]) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timeZone: true, vacationResumeDate: true },
  })
  const today = stepsDayKey(new Date(), user?.timeZone)
  const open = spans.find((span) => span.until > today) ?? null
  return NextResponse.json({
    today,
    vacationResumeDate: user?.vacationResumeDate ?? null,
    trip: open
      ? { startDate: open.from, endDate: dayBefore(open.until), underway: open.from <= today }
      : null,
    vacations: spans,
  })
}

function day(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim().slice(0, 10) : ""
  return DATE_RE.test(s) ? s : null
}

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return await reply(userId, await loadUserVacations(userId))
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[user vacation GET]", e)
    return NextResponse.json({ error: "Failed to load vacation mode." }, { status: 500 })
  }
}

/**
 * Sets the trip: `{ startDate, endDate }` (first and last day away, yyyy-MM-dd), or the
 * older `{ vacationResumeDate }` (first day back, starting today). `{ off: true }`, or a
 * null / "" `vacationResumeDate`, turns vacation off.
 */
export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json()) as Record<string, unknown>

    if (body.off === true || body.vacationResumeDate === null || body.vacationResumeDate === "") {
      return await reply(userId, await setVacation(userId, null))
    }

    let window: VacationSpan
    if ("startDate" in body || "endDate" in body) {
      const from = day(body.startDate)
      const through = day(body.endDate)
      if (!from || !through) {
        return NextResponse.json({ error: "Pick the first and last day of your trip." }, { status: 400 })
      }
      window = { from, until: dayAfter(through) }
    } else {
      const until = day(body.vacationResumeDate)
      if (!until) return NextResponse.json({ error: "Return date must be yyyy-MM-dd." }, { status: 400 })
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timeZone: true } })
      window = { from: stepsDayKey(new Date(), user.timeZone), until }
    }
    return await reply(userId, await setVacation(userId, window))
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[user vacation PATCH]", e)
    const dev = process.env.NODE_ENV === "development"
    return NextResponse.json(
      { error: dev && e instanceof Error ? e.message : "Failed to update vacation mode. Try again." },
      { status: 500 }
    )
  }
}
