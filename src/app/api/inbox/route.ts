import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { dismissInboxItem, loadInbox } from "@/lib/week-plan-server"

const headers = { "Cache-Control": "private, no-store" }

function failed(err: unknown, label: string, fallback: string) {
  if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status, headers })
  console.error(label, err)
  return NextResponse.json({ error: fallback }, { status: 500, headers })
}

/** The bell's planning items for the signed-in profile (invites come from /api/communities). */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    return NextResponse.json(await loadInbox(userId), { headers })
  } catch (err) {
    return failed(err, "[inbox GET]", "Could not load your notifications.")
  }
}

/** `{ dismiss: "plan-week:<periodStart>" }` ("Not this week") or `"plan-next:<periodStart>"` ("Not now"). */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => ({}))) as { dismiss?: unknown }
    await dismissInboxItem(userId, body.dismiss)
    return NextResponse.json(await loadInbox(userId), { headers })
  } catch (err) {
    return failed(err, "[inbox POST]", "Could not update your notifications.")
  }
}
