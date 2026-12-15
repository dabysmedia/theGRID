import { NextRequest, NextResponse } from "next/server"
import { endOfMonth, format, startOfMonth } from "date-fns"
import { resolveUserId, UserError } from "@/lib/current-user"
import { prisma } from "@/lib/prisma"
import { loadCommunityStandings } from "@/lib/community-rankings"
import { mondayOnOrBefore } from "@/lib/grid-progress"
import { stepsDayKey } from "@/lib/steps-day"
import { loadLifetimeStats } from "@/lib/lifetime-stats"
import { parseLocalDate } from "@/lib/utils"
import { communityScope } from "@/lib/communities/scope"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    // The member's own 5 AM tracking day, not the server clock's.
    const viewer = await prisma.user.findUnique({
      where: { id: userId },
      select: { timeZone: true },
    })
    const today = stepsDayKey(new Date(), viewer?.timeZone)
    const date = parseLocalDate(today)
    // Ranks are within the community the hub shows.
    const { memberIds } = await communityScope(userId)
    const [members, lifetime] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: memberIds } },
        select: { id: true, createdAt: true, timeZone: true },
      }),
      loadLifetimeStats(userId, today),
    ])
    // The longest run is the trophies'; the Stats tab shows the rest.
    const { records: _records, ...stats } = lifetime
    const board = await loadCommunityStandings(
      members,
      format(startOfMonth(date), "yyyy-MM-dd"),
      format(endOfMonth(date), "yyyy-MM-dd"),
      today,
    )

    return NextResponse.json(
      {
        joinedAt: members.find((member) => member.id === userId)?.createdAt.toISOString(),
        stats,
        // Alone (in no community, or the only member): nobody to rank against.
        ranks:
          memberIds.length > 1
            ? {
                day: board.daily[today]?.[userId]?.rank ?? null,
                week: board.weeks[mondayOnOrBefore(today)]?.[userId]?.rank ?? null,
                month: board.month[userId]?.rank ?? null,
                season: board.accountRanks?.[userId] ?? null,
              }
            : { day: null, week: null, month: null, season: null },
      },
      { headers },
    )
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    console.error("[profile overview] GET", error)
    return NextResponse.json(
      { error: "Could not load your profile stats." },
      { status: 500, headers },
    )
  }
}
