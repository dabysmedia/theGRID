import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { loadPlanTargets } from "@/lib/onboarding/server"

export const dynamic = "force-dynamic"

/** The profile's saved calorie and macro targets, for screens that show intake against them. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json(await loadPlanTargets(userId), {
      headers: { "Cache-Control": "no-store" },
    })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error("[onboarding targets GET]", error)
    return NextResponse.json({ error: "Failed to load targets." }, { status: 500 })
  }
}
