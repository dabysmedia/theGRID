import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import type { CommunityPrsResponse } from "@/lib/community-prs"
import { loadPrLiftBoards } from "@/lib/community-prs-data"

const headers = { "Cache-Control": "private, no-store" }

/** All-time group PR podiums for Community's curated lifts. Read-only. */
export async function GET(req: NextRequest) {
  try {
    await resolveUserId(req)
    // This board replaced Community's old monthly "Personal records" list.
    const data: CommunityPrsResponse = { lifts: await loadPrLiftBoards() }
    return NextResponse.json(data, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community prs GET]", err)
    return NextResponse.json({ error: "Could not load PRs." }, { status: 500, headers })
  }
}
