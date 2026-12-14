import { NextRequest, NextResponse } from "next/server"
import { syncGarminForAllUsers } from "@/lib/garmin/sync"

/**
 * Periodic Garmin pull, protected by CRON_SECRET (same pattern as
 * /api/google-health/cron and /api/strava/cron). Backup to the in-process
 * scheduler; a profile already syncing is skipped. Garmin always pulls its
 * fixed seven-day window, so there is no `days` parameter.
 *   POST https://<app>/api/garmin/cron?secret=CRON_SECRET
 */
function authorize(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET
  if (!expected) return false
  if ((req.headers.get("authorization") ?? "") === `Bearer ${expected}`) return true
  return new URL(req.url).searchParams.get("secret") === expected
}

async function run(req: NextRequest) {
  if (!authorize(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    // Counts only: the workflow prints this body to the Actions log.
    const result = await syncGarminForAllUsers()
    console.log(
      `[garmin cron] synced users=${result.users} ok=${result.ok} failed=${result.failed} skipped=${result.skipped}`,
    )
    return NextResponse.json({ success: true, ...result })
  } catch (e) {
    console.error("[garmin cron]", e)
    return NextResponse.json({ error: "Cron sync failed" }, { status: 500 })
  }
}

export const GET = run
export const POST = run
