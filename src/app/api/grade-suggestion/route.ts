import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { loadProgression } from "@/lib/progression-data"
import { emptyDayValues } from "@/lib/grid-progress"
import { suggestGradeBoost } from "@/lib/grade-suggestion"
import { stepsDayKey } from "@/lib/steps-day"

const headers = { "Cache-Control": "private, no-store" }

/**
 * The signed-in user's private "Suggested" preview for their own today. Owner-only by
 * construction: it takes no member id and only ever scores the requesting user, so it can
 * never leak into another member's view, the Crew Board, the leaderboard or any community
 * payload. Read-only: nothing is stored and the real grade is untouched.
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const profile = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, timeZone: true },
    })
    if (!profile) throw new UserError("Unknown profile.", 404)
    const day = stepsDayKey(new Date(), profile.timeZone)
    const log = (await loadProgression([profile], day, day)).get(userId)
    const suggestion = log
      ? suggestGradeBoost(
          day,
          log.days.get(day) ?? emptyDayValues(),
          log.goalsOn(day),
          log.enabledTracks,
        )
      : null
    return NextResponse.json({ day, suggestion }, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[grade-suggestion GET]", err)
    return NextResponse.json({ error: "Could not load the suggestion." }, { status: 500, headers })
  }
}
