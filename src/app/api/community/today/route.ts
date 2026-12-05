import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { loadCrewDayGrades } from "@/lib/community-rankings"
import { stepsDayKey } from "@/lib/steps-day"

const headers = { "Cache-Control": "private, no-store" }

/** Today's community grades for the hub's Crew Board tile teaser. */
export async function GET(req: NextRequest) {
  try {
    await resolveUserId(req)
    // Same "today" the Community panel's daily standings use.
    const day = stepsDayKey()
    const profiles = await prisma.user.findMany({
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, timeZone: true },
    })
    const grades = await loadCrewDayGrades(profiles, day)
    return NextResponse.json({ day, grades }, { headers })
  } catch (err) {
    if (err instanceof UserError)
      return NextResponse.json({ error: err.message }, { status: err.status, headers })
    console.error("[community today GET]", err)
    return NextResponse.json(
      { error: "Could not load today's community grades." },
      { status: 500, headers },
    )
  }
}
