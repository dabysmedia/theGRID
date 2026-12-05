import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isStravaConfigured } from "@/lib/strava/config"
import { deauthorizeStrava, getValidStravaAccessToken } from "@/lib/strava/tokens"

/**
 * Removes the connection and revokes theGRID's access on Strava. Already-synced
 * cardio/workout rows stay — they are part of the member's history and grades.
 */
export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const conn = await prisma.stravaConnection.findUnique({ where: { userId }, select: { id: true } })
    if (!conn) return NextResponse.json({ ok: true, disconnected: false })
    if (isStravaConfigured()) {
      const token = await getValidStravaAccessToken(userId).catch(() => null)
      if (token) await deauthorizeStrava(token)
    }
    await prisma.stravaConnection.deleteMany({ where: { userId } })
    return NextResponse.json({ ok: true, disconnected: true })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    return NextResponse.json({ error: "Failed to disconnect Strava" }, { status: 500 })
  }
}
