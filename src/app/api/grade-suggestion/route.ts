import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { loadGradeSuggestion } from "@/lib/grade-suggestion-context"

const headers = { "Cache-Control": "private, no-store" }

/**
 * The signed-in user's private "Next grade" preview for their own today, weighed against
 * their week (see `loadGradeSuggestion`). Owner-only by construction: it takes no member
 * id and only ever scores the requesting user, so it can never leak into another member's
 * view, the Crew Board, the leaderboard or any community payload. Read-only: nothing is
 * stored and the real grade is untouched.
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const result = await loadGradeSuggestion(userId)
    if (!result) throw new UserError("Unknown profile.", 404)
    return NextResponse.json(result, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[grade-suggestion GET]", err)
    return NextResponse.json({ error: "Could not load the suggestion." }, { status: 500, headers })
  }
}
