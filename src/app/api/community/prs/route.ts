import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { communityRecords } from "@/lib/community"
import { rankPrLifts, type CommunityPrsResponse } from "@/lib/community-prs"

const headers = { "Cache-Control": "private, no-store" }

/** All-time group PR podiums for Community's curated lifts. Read-only. */
export async function GET(req: NextRequest) {
  try {
    await resolveUserId(req)
    const sessions = await prisma.workoutSession.findMany({
      where: { userId: { not: null }, status: "completed" },
      orderBy: [{ date: "asc" }, { startedAt: "asc" }, { id: "asc" }],
      select: { userId: true, date: true, exercises: true },
    })
    // Same per-user record marks as Community's "Personal records"; an empty first day keeps
    // every mark (all-time) instead of one month's.
    const data: CommunityPrsResponse = {
      lifts: rankPrLifts(communityRecords(sessions, "")),
    }
    return NextResponse.json(data, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community prs GET]", err)
    return NextResponse.json({ error: "Could not load PRs." }, { status: 500, headers })
  }
}
