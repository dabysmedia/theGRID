import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import type { CommunityPrsResponse } from "@/lib/community-prs"
import { loadPrLiftBoards } from "@/lib/community-prs-data"
import { communityParam, communityScope } from "@/lib/communities/scope"

const headers = { "Cache-Control": "private, no-store" }

/** All-time PR podiums for the curated lifts, within the viewer's active (or ?community=) community. */
export async function GET(req: NextRequest) {
  try {
    const viewerId = await resolveUserId(req)
    const { memberIds } = await communityScope(viewerId, communityParam(req))
    // This board replaced Community's old monthly "Personal records" list.
    const data: CommunityPrsResponse = { lifts: await loadPrLiftBoards(memberIds) }
    return NextResponse.json(data, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community prs GET]", err)
    return NextResponse.json({ error: "Could not load PRs." }, { status: 500, headers })
  }
}
