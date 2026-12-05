import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isWhoopConfigured } from "@/lib/whoop/config"
import { recordWhoopSyncError, syncWhoopForUser, WHOOP_DEFAULT_SYNC_DAYS } from "@/lib/whoop/sync"

export async function POST(req: NextRequest) {
  let userId: string
  try {
    userId = await resolveUserId(req)
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    return NextResponse.json({ error: "Sync failed" }, { status: 500 })
  }
  if (!isWhoopConfigured()) {
    return NextResponse.json({ error: "Whoop is not configured on the server." }, { status: 503 })
  }
  const conn = await prisma.whoopConnection.findUnique({ where: { userId }, select: { id: true } })
  if (!conn) return NextResponse.json({ error: "Connect Whoop first." }, { status: 400 })

  const body = (await req.json().catch(() => ({}))) as { days?: unknown }
  const days = Number(body?.days ?? WHOOP_DEFAULT_SYNC_DAYS)
  try {
    const result = await syncWhoopForUser(userId, { days: Number.isFinite(days) ? days : WHOOP_DEFAULT_SYNC_DAYS })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    const message = await recordWhoopSyncError(userId, e)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
