import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { appleHealthStatus, disconnectAppleHealth } from "@/lib/apple-health/ingest"

const NO_STORE = { "Cache-Control": "no-store" }

/** GET /api/apple-health — whether the app syncs Apple Health, when it last did, and what it fills. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json(await appleHealthStatus(userId), { headers: NO_STORE })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[apple-health status]", e)
    return NextResponse.json({ error: "Could not load Apple Health." }, { status: 500 })
  }
}

/** DELETE /api/apple-health — stop syncing. What was already filed stays, like every other source. */
export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    await disconnectAppleHealth(userId)
    return NextResponse.json(await appleHealthStatus(userId), { headers: NO_STORE })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[apple-health disconnect]", e)
    return NextResponse.json({ error: "Could not turn Apple Health off." }, { status: 500 })
  }
}
