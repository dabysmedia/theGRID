import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { utcCalendarDayRangeInclusive } from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import { shiftDayKey } from "@/lib/cardio-summary"
import { WATER_HISTORY_DAYS, waterDayTotals } from "@/lib/water"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Ounces logged on each of the seven days ending on `date`, oldest first. Read-only. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const date = new URL(req.url).searchParams.get("date") ?? ""
    if (!DATE_PATTERN.test(date)) {
      return NextResponse.json({ error: "Valid date required" }, { status: 400 })
    }
    const dayKeys = Array.from({ length: WATER_HISTORY_DAYS }, (_, index) =>
      shiftDayKey(date, index - (WATER_HISTORY_DAYS - 1)),
    )
    const entries = await prisma.waterEntry.findMany({
      where: { userId, date: utcCalendarDayRangeInclusive(dayKeys[0], date) },
      select: { date: true, amountOz: true },
    })
    return NextResponse.json({ days: waterDayTotals(entries, dayKeys) })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: "Failed to fetch water history" }, { status: 500 })
  }
}
