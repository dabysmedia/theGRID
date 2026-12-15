import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { markTrophiesSeen } from "@/lib/trophies-server"

const headers = { "Cache-Control": "private, no-store" }

/** `{ ids }`: earned trophies the member has opened, so they stop showing as new. */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null
    await markTrophiesSeen(userId, body?.ids)
    return NextResponse.json({ ok: true }, { headers })
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    console.error("[trophies seen] POST", error)
    return NextResponse.json({ error: "Could not update your trophies." }, { status: 500, headers })
  }
}
