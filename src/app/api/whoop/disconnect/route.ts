import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isWhoopConfigured } from "@/lib/whoop/config"
import { getValidWhoopAccessToken, revokeWhoopAccess } from "@/lib/whoop/tokens"

/**
 * Removes the connection and revokes theGRID's access on Whoop. Already-synced
 * vitals/sleep/cardio/workout rows stay — they are part of the member's history and grades.
 */
export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const conn = await prisma.whoopConnection.findUnique({ where: { userId }, select: { id: true } })
    if (!conn) return NextResponse.json({ ok: true, disconnected: false })
    if (isWhoopConfigured()) {
      const token = await getValidWhoopAccessToken(userId).catch(() => null)
      if (token) await revokeWhoopAccess(token)
    }
    await prisma.whoopConnection.deleteMany({ where: { userId } })
    return NextResponse.json({ ok: true, disconnected: true })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    return NextResponse.json({ error: "Failed to disconnect Whoop" }, { status: 500 })
  }
}
