import { NextRequest, NextResponse } from "next/server"
import { subDays } from "date-fns"
import { prisma } from "@/lib/prisma"
import {
  parseYyyyMmDdToStoredDate,
  utcCalendarDayRangeInclusive,
  utcRangeWhereForCalendarDay,
} from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import {
  qualityToScore,
  scoreToLegacyQuality,
} from "@/lib/sleep-score"
import { formatDate, parseLocalDate } from "@/lib/utils"
import { validateSleepEntry } from "@/lib/entry-limits"

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const dateParam = searchParams.get("date")
    const rawDays = Number(searchParams.get("days") ?? 1)
    const requestedDays = Number.isFinite(rawDays)
      ? Math.max(1, Math.min(45, Math.floor(rawDays)))
      : 1

    const where: Record<string, unknown> = { userId }
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      where.date =
        requestedDays > 1
          ? utcCalendarDayRangeInclusive(
              formatDate(subDays(parseLocalDate(dateParam), requestedDays - 1)),
              dateParam,
            )
          : utcRangeWhereForCalendarDay(dateParam)
    }

    const entries = await prisma.sleepEntry.findMany({
      where,
      orderBy: { createdAt: "desc" },
    })
    return NextResponse.json(entries)
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to fetch" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json()

    const bedtime = new Date(body.bedtime)
    const wakeTime = new Date(body.wakeTime)
    const sleepError = validateSleepEntry(bedtime, wakeTime)
    if (sleepError) return NextResponse.json({ error: sleepError }, { status: 400 })

    let score: number | null =
      body.score != null && Number.isFinite(Number(body.score))
        ? Math.max(0, Math.min(100, Math.round(Number(body.score))))
        : null
    let quality: number =
      body.quality != null && Number.isFinite(Number(body.quality))
        ? Math.max(1, Math.min(5, Math.round(Number(body.quality))))
        : 3

    if (score != null) {
      quality = scoreToLegacyQuality(score)
    } else if (body.quality != null) {
      score = qualityToScore(quality)
    }
    // Neither score nor quality: the entry stays unscored (score null). Quality keeps its
    // placeholder 3 only because the column is required; readers must not treat it as a score.

    const entry = await prisma.sleepEntry.create({
      data: {
        date: parseYyyyMmDdToStoredDate(String(body.date)),
        bedtime,
        wakeTime,
        quality,
        score,
        notes: body.notes || null,
        userId,
      },
    })
    return NextResponse.json(entry, { status: 201 })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to create" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 })

    const { count } = await prisma.sleepEntry.deleteMany({ where: { id, userId } })
    if (!count) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 })
  }
}
