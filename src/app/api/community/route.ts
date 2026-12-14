import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { isCommunityMonth } from "@/lib/community"
import { loadCommunityMonth } from "@/lib/community-month"
import { communityParam, communityScope } from "@/lib/communities/scope"

const headers = { "Cache-Control": "private, no-store" }

/** GET ?month=yyyy-MM[&community=id] → the month for the viewer's active (or named) community. */
export async function GET(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const month = req.nextUrl.searchParams.get("month")
    if (!isCommunityMonth(month)) {
      return NextResponse.json(
        { error: "Choose a valid calendar month." },
        { status: 400, headers },
      )
    }
    const { memberIds } = await communityScope(viewerId, communityParam(req))
    return NextResponse.json(await loadCommunityMonth(viewerId, month, { memberIds }), { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community GET]", err)
    return NextResponse.json(
      { error: "Could not load community activity." },
      { status: 500, headers },
    )
  }
}
