import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"
import { localCalendarDayKey, stepsDayKey } from "@/lib/steps-day"
import {
  assembleProgressSnapshot,
  COMMUNITY_START,
  DEFAULT_PROGRESS_GOALS,
  TRACK_ORDER,
} from "@/lib/grid-progress"
import { loadProgression } from "@/lib/progression-data"
import { isOnVacation } from "@/lib/vacation-mode"

const headers = { "Cache-Control": "private, no-store" }

export async function GET(req: NextRequest) {
  try {
    const id = await resolveUserId(req)
    const user = await prisma.user.findUniqueOrThrow({
      where: { id },
      select: {
        timeZone: true,
        createdAt: true,
        workCycleEnabled: true,
        workCycleAnchorDate: true,
        workCycleLength: true,
        workCyclePatternJson: true,
        workoutGoalPerCycle: true,
      },
    })
    const { timeZone } = user
    // The member's own 5 AM tracking day, not the server clock's.
    const currentDay = stepsDayKey(new Date(), timeZone)
    const requested = req.nextUrl.searchParams.get("d") ?? currentDay
    const parsed = new Date(requested + "T12:00:00Z")
    if (utcCalendarDayKeyFromIso(parsed) !== requested) {
      return NextResponse.json({ error: "Choose a valid date." }, { status: 400, headers })
    }
    const asOf = requested
    const through = asOf < currentDay ? asOf : currentDay
    const log =
      currentDay >= COMMUNITY_START
        ? (await loadProgression([{ id, timeZone }], COMMUNITY_START, currentDay)).get(id)
        : undefined
    const snapshot = assembleProgressSnapshot({
      asOf,
      through,
      currentDay,
      isCurrent: asOf === currentDay,
      rangeStart: COMMUNITY_START,
      memberStart: localCalendarDayKey(user.createdAt, timeZone),
      days: log?.days ?? new Map(),
      goals: log?.goalsOn ?? DEFAULT_PROGRESS_GOALS,
      enabledTracks: log?.enabledTracks ?? TRACK_ORDER,
      paused: (day) => isOnVacation(log?.vacations, day),
      workCycle: {
        enabled: user.workCycleEnabled,
        anchorDate: user.workCycleAnchorDate,
        length: user.workCycleLength,
        patternJson: user.workCyclePatternJson,
        goal: user.workoutGoalPerCycle,
      },
    })

    return NextResponse.json(snapshot, { headers })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status, headers })
    }
    console.error("[progress] GET failed:", e)
    return NextResponse.json({ error: "Failed to load progression" }, { status: 500, headers })
  }
}
