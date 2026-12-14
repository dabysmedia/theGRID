import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import {
  syncWearables,
  WEARABLE_SYNC_DEFAULT_DAYS,
  WEARABLE_SYNC_MAX_DAYS,
} from "@/lib/wearables/server"

const headers = { "Cache-Control": "private, no-store" }

/**
 * POST { days?: 1..7 } → { providers, results }: syncs every wearable connected
 * to the signed-in profile (pull-to-refresh, the hub's sync button). Providers
 * already syncing or synced under a minute ago come back "skipped". Not a
 * tracking route, so agent keys are refused (as for /api/community).
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => null)) as { days?: unknown } | null
    const days = body?.days ?? WEARABLE_SYNC_DEFAULT_DAYS
    if (
      typeof days !== "number" ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > WEARABLE_SYNC_MAX_DAYS
    ) {
      return NextResponse.json(
        { error: `days must be a whole number from 1 to ${WEARABLE_SYNC_MAX_DAYS}.` },
        { status: 400, headers },
      )
    }
    return NextResponse.json(await syncWearables(userId, { days }), { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[wearables sync POST]", err)
    return NextResponse.json({ error: "Could not sync wearables." }, { status: 500, headers })
  }
}
