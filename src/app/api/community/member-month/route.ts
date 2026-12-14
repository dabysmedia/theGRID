import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isCommunityMonth, memberMonthFromCommunity } from "@/lib/community"
import { loadCommunityMonth } from "@/lib/community-month"
import { memberPrPlacements } from "@/lib/community-prs"
import { loadPrLiftBoards } from "@/lib/community-prs-data"
import { communityParam, communityScope } from "@/lib/communities/scope"
import { normalizeTrainingSplit, trainingSplitFocuses } from "@/lib/workouts/training-split"

const headers = { "Cache-Control": "private, no-store" }

/**
 * GET /api/community/member-month?userId=…&month=yyyy-MM[&community=id] — one member's month,
 * read-only. The member must be in the viewer's active (or named) community, else 404.
 * Days come from the same serializer and weight-privacy pass as `/api/community` (today's
 * member cards), so they expose nothing those cards don't. On top: the member's Leaderboard
 * standing, their PR board placements and their plans (planned workout names / cardio
 * minutes) — activity, grades, ranks and plans only.
 */
export async function GET(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const memberId = req.nextUrl.searchParams.get("userId")?.trim()
    const month = req.nextUrl.searchParams.get("month")
    if (!isCommunityMonth(month)) {
      return NextResponse.json(
        { error: "Choose a valid calendar month." },
        { status: 400, headers },
      )
    }
    if (!memberId || memberId.length > 128) {
      return NextResponse.json({ error: "Choose a member." }, { status: 400, headers })
    }
    const { memberIds } = await communityScope(viewerId, communityParam(req))
    if (!memberIds.includes(memberId)) {
      return NextResponse.json({ error: "Member not found." }, { status: 404, headers })
    }
    const [data, lifts, split] = await Promise.all([
      loadCommunityMonth(viewerId, month, { memberIds, memberId }),
      loadPrLiftBoards(memberIds),
      // Only to label planned days like the member's own calendar; never sent.
      prisma.user.findUnique({ where: { id: memberId }, select: { trainingSplit: true } }),
    ])
    const result =
      data &&
      memberMonthFromCommunity(data, memberId, month, {
        focuses: trainingSplitFocuses(normalizeTrainingSplit(split?.trainingSplit)),
        prs: memberPrPlacements(lifts, memberId),
      })
    if (!result) {
      return NextResponse.json({ error: "Member not found." }, { status: 404, headers })
    }
    return NextResponse.json(result, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community member-month GET]", err)
    return NextResponse.json(
      { error: "Could not load this member's month." },
      { status: 500, headers },
    )
  }
}
