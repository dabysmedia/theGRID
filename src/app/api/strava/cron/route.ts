import { NextRequest, NextResponse } from "next/server"
import { isStravaConfigured } from "@/lib/strava/config"
import { syncStravaForAllUsers } from "@/lib/strava/sync"

/**
 * Periodic Strava pull, protected by CRON_SECRET (same pattern as
 * /api/google-health/cron). Backup to the in-process scheduler.
 *   POST https://<app>/api/strava/cron?secret=CRON_SECRET
 */
function authorize(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET
  if (!expected) return false
  if ((req.headers.get("authorization") ?? "") === `Bearer ${expected}`) return true
  return new URL(req.url).searchParams.get("secret") === expected
}

async function run(req: NextRequest) {
  if (!authorize(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isStravaConfigured()) {
    return NextResponse.json({ skipped: true, reason: "Strava is not configured" })
  }
  const daysParam = Number(new URL(req.url).searchParams.get("days") ?? "3")
  try {
    const result = await syncStravaForAllUsers({ days: Number.isFinite(daysParam) ? daysParam : 3 })
    return NextResponse.json({ success: true, ...result })
  } catch (e) {
    console.error("[strava cron]", e)
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cron sync failed" },
      { status: 500 },
    )
  }
}

export const GET = run
export const POST = run
