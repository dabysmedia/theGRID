import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { loadWeekPlan, saveWeekPlan } from "@/lib/week-plan-server"

const headers = { "Cache-Control": "private, no-store" }

function failed(err: unknown, label: string, fallback: string) {
  if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status, headers })
  console.error(label, err)
  return NextResponse.json({ error: fallback }, { status: 500, headers })
}

/** The weekly planning wizard's week: `?period=next` for the one after the current. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const which = req.nextUrl.searchParams.get("period") === "next" ? "next" : "current"
    return NextResponse.json(await loadWeekPlan(userId, which), { headers })
  } catch (err) {
    return failed(err, "[week-plan GET]", "Could not load your week.")
  }
}

/** Saves the week from the wizard (see `WeekPlanSave` in src/lib/week-plan.ts). */
export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json().catch(() => null)
    return NextResponse.json(await saveWeekPlan(userId, body), { headers })
  } catch (err) {
    return failed(err, "[week-plan PUT]", "Could not save your week.")
  }
}
