import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { utcCalendarDayRangeInclusive } from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { withoutWalkingCardio } from "@/lib/cardio"
import { buildCardioSummary, CARDIO_SUMMARY_DAYS, shiftDayKey } from "@/lib/cardio-summary"
import { loadCardioSessionReadings, loadCardioZoneBands } from "@/lib/cardio-intensity-load"
import { DEFAULT_STEPS_TIMEZONE, resolveStepsTimezone, stepsRefDayKey } from "@/lib/steps-day"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Cardio over the four weeks ending on `date` (see `buildCardioSummary`). Read-only. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const date = new URL(req.url).searchParams.get("date") ?? ""
    if (!DATE_PATTERN.test(date)) {
      return NextResponse.json({ error: "Valid date required" }, { status: 400 })
    }

    const profile = await prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } })
    const timeZone = resolveStepsTimezone(profile?.timeZone ?? DEFAULT_STEPS_TIMEZONE)
    // Same tracking day the day view uses, so "today" matches the cardio tile.
    const dayKey = stepsRefDayKey(date, new Date(), timeZone)

    const [rows, cardioGoal] = await Promise.all([
      prisma.cardioEntry
        .findMany({
          where: {
            userId,
            deletedAt: null,
            date: utcCalendarDayRangeInclusive(shiftDayKey(dayKey, -(CARDIO_SUMMARY_DAYS - 1)), dayKey),
          },
          orderBy: { startTime: "desc" },
          select: {
            id: true,
            userId: true,
            date: true,
            startTime: true,
            endTime: true,
            source: true,
            activityType: true,
            displayName: true,
            minutes: true,
            calories: true,
            distanceMeters: true,
            avgHeartRate: true,
            activeZoneMinutes: true,
          },
        })
        // Plain walks are steps, not cardio — same rule as the day view.
        .then(withoutWalkingCardio),
      prisma.goal.findFirst({
        where: { userId, category: "cardio", goalType: "daily", active: true },
        orderBy: { createdAt: "desc" },
        select: { target: true },
      }),
    ])
    const goalMinutes =
      cardioGoal && Number.isFinite(cardioGoal.target) && cardioGoal.target > 0
        ? cardioGoal.target
        : TRACKING_TARGET_DEFAULTS.cardio

    // Each session's type (LISS, tempo, HIIT, …) and time in zone, read from its heart rate.
    const [readings, zoneBands] = await Promise.all([loadCardioSessionReadings(rows), loadCardioZoneBands(userId, dayKey)])
    const read = rows.map((row) => {
      const reading = readings.get(row.id)
      return { ...row, intensity: reading?.intensity ?? null, zoneMinutes: reading?.zones ?? [] }
    })
    return NextResponse.json(
      buildCardioSummary(read, {
        dayKey,
        goalMinutes,
        zoneBands: zoneBands.map(({ key, label, color, minBpm }) => ({ key, label, color, minBpm })),
      }),
    )
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: "Failed to fetch cardio summary" }, { status: 500 })
  }
}
