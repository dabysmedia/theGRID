import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { loadDayPlan, saveDayPlan } from "@/lib/week-plan-server"

const headers = { "Cache-Control": "private, no-store" }

function failed(err: unknown, label: string, fallback: string) {
  if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status, headers })
  console.error(label, err)
  return NextResponse.json({ error: fallback }, { status: 500, headers })
}

/** One day, as the hub's calendar plans it in place: `?date=YYYY-MM-DD`. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json(await loadDayPlan(userId, req.nextUrl.searchParams.get("date")), { headers })
  } catch (err) {
    return failed(err, "[week-plan/day GET]", "Could not load that day.")
  }
}

/** Saves one day, or turns the repeating week on or off (see `DayPlanSave` in src/lib/week-plan.ts). */
export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json().catch(() => null)
    return NextResponse.json(await saveDayPlan(userId, body), { headers })
  } catch (err) {
    return failed(err, "[week-plan/day PUT]", "Could not save that day.")
  }
}
