import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isCommunityMonth, memberMonthFromCommunity } from "@/lib/community"
import { loadCommunityMonth } from "@/lib/community-month"

const headers = { "Cache-Control": "private, no-store" }

/**
 * GET /api/community/member-month?userId=…&month=yyyy-MM — one member's month, read-only.
 * Built by the same serializer and weight-privacy pass as `/api/community` (today's member
 * cards), so it exposes nothing those cards don't.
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
    const data = await loadCommunityMonth(viewerId, month, { memberId })
    const result = data && memberMonthFromCommunity(data, memberId, month)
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
