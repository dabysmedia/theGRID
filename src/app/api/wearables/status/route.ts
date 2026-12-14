import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { wearableStatuses } from "@/lib/wearables/server"

const headers = { "Cache-Control": "private, no-store" }

/**
 * GET → { providers }: each wearable connected to the signed-in profile, primary
 * first. Not a tracking route, so agent keys are refused (as for /api/community).
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json({ providers: await wearableStatuses(userId) }, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[wearables status GET]", err)
    return NextResponse.json(
      { error: "Could not load wearable status." },
      { status: 500, headers },
    )
  }
}
