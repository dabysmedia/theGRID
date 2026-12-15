import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { setPlanMode } from "@/lib/week-plan-server"

/** `{ planMode: "guide" | "self" }`: whether the hub prompts until the week is planned. */
export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => ({}))) as { planMode?: unknown }
    return NextResponse.json({ planMode: await setPlanMode(userId, body.planMode) })
  } catch (err) {
    if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error("[user plan-mode PATCH]", err)
    return NextResponse.json({ error: "Could not save how you plan." }, { status: 500 })
  }
}
