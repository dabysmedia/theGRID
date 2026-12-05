import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isStravaConfigured } from "@/lib/strava/config"
import { recordStravaSyncError, syncStravaForUser } from "@/lib/strava/sync"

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
  if (!isStravaConfigured()) {
    return NextResponse.json({ error: "Strava is not configured on the server." }, { status: 503 })
  }
  const conn = await prisma.stravaConnection.findUnique({ where: { userId }, select: { id: true } })
  if (!conn) return NextResponse.json({ error: "Connect Strava first." }, { status: 400 })

  const body = (await req.json().catch(() => ({}))) as { days?: unknown }
  const days = Number(body?.days ?? 30)
  try {
    const result = await syncStravaForUser(userId, { days: Number.isFinite(days) ? days : 30 })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    const message = await recordStravaSyncError(userId, e)
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
