import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isWhoopConfigured } from "@/lib/whoop/config"

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const conn = await prisma.whoopConnection.findUnique({
      where: { userId },
      select: { memberName: true, lastSyncAt: true, lastSyncError: true, createdAt: true },
    })
    return NextResponse.json(
      {
        configured: isWhoopConfigured(),
        connected: Boolean(conn),
        memberName: conn?.memberName ?? null,
        lastSyncAt: conn?.lastSyncAt?.toISOString() ?? null,
        lastSyncError: conn?.lastSyncError ?? null,
        connectedAt: conn?.createdAt.toISOString() ?? null,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    )
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    return NextResponse.json({ error: "Failed to load Whoop status" }, { status: 500 })
  }
}
