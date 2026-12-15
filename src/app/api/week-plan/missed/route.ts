import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { resolveMissed } from "@/lib/week-plan-server"

const headers = { "Cache-Control": "private, no-store" }

/** Move, swap or drop a plan that didn't happen. Answers with the bell's items afterwards. */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json().catch(() => null)
    return NextResponse.json(await resolveMissed(userId, body), { headers })
  } catch (err) {
    if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[week-plan missed POST]", err)
    return NextResponse.json({ error: "Could not change that plan." }, { status: 500, headers })
  }
}
