import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { syncTrophyCase } from "@/lib/trophies-server"

const headers = { "Cache-Control": "private, no-store" }

/** The signed-in profile's trophy case: every trophy's state and the showcase. Records new ones. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json(await syncTrophyCase(userId), { headers })
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    console.error("[trophies] GET", error)
    return NextResponse.json({ error: "Could not load your trophies." }, { status: 500, headers })
  }
}
