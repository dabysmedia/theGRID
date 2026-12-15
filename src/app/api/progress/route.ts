import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { loadUserProgress, progressSnapshotFor } from "@/lib/progress-snapshot-server"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(req: NextRequest) {
  try {
    const id = await resolveUserId(req)
    const progress = await loadUserProgress(id)
    const requested = req.nextUrl.searchParams.get("d") ?? progress.currentDay
    const parsed = new Date(requested + "T12:00:00Z")
    if (utcCalendarDayKeyFromIso(parsed) !== requested) {
      return NextResponse.json({ error: "Choose a valid date." }, { status: 400, headers })
    }
    return NextResponse.json(progressSnapshotFor(progress, requested), { headers })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status, headers })
    }
    console.error("[progress] GET failed:", e)
    return NextResponse.json({ error: "Failed to load progression" }, { status: 500, headers })
  }
}
