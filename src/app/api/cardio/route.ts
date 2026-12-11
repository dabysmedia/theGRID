import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  parseYyyyMmDdToStoredDate,
  utcRangeWhereForCalendarDay,
} from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isCardioActivity, withoutWalkingCardio } from "@/lib/cardio"
import {
  profileCardioHeartRateZones,
  resolveCardioAgeYears,
} from "@/lib/cardio-heart-rate"
import { cardioSessionZones, summarizeCardioSessionHeartRate } from "@/lib/cardio-session-heart-rate"
import { classifyCardioIntensity } from "@/lib/cardio-intensity"
import { mergeVitalRowsByDay, mergedVitalsForDay, vitalRowDayKey } from "@/lib/vitals-merge"
import {
  DEFAULT_STEPS_TIMEZONE,
  localCalendarDayKey,
  resolveStepsTimezone,
  stepsRefDayKey,
} from "@/lib/steps-day"
import { PLAUSIBLE_WEIGH_IN_VALUE_WHERE } from "@/lib/entry-limits"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_SESSION_MINUTES = 600

async function resolveCardioDayKey(userId: string, requestedDate: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { timeZone: true },
  })
  const timeZone = resolveStepsTimezone(user?.timeZone ?? DEFAULT_STEPS_TIMEZONE)
  return stepsRefDayKey(requestedDate, new Date(), timeZone)
}

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const date = new URL(req.url).searchParams.get("date") ?? ""

    if (!DATE_PATTERN.test(date)) {
      return NextResponse.json({ error: "Valid date required" }, { status: 400 })
    }

    const profile = await prisma.user.findUnique({
      where: { id: userId },
      select: { birthDate: true, timeZone: true },
    })
    const timeZone = resolveStepsTimezone(profile?.timeZone ?? DEFAULT_STEPS_TIMEZONE)
    const dayKey = stepsRefDayKey(date, new Date(), timeZone)

    const [sessions, cardioGoal, weightGoal, vitals] = await Promise.all([
      prisma.cardioEntry.findMany({
        where: { userId, date: utcRangeWhereForCalendarDay(dayKey), deletedAt: null },
        orderBy: { startTime: "desc" },
        select: {
          id: true,
          activityType: true,
          displayName: true,
          minutes: true,
          calories: true,
          distanceMeters: true,
          avgHeartRate: true,
          startTime: true,
          endTime: true,
          source: true,
        },
      })
      // Walks synced as cardio before Dec 7 stay out of the day's cardio list and totals.
      .then(withoutWalkingCardio),
      prisma.goal.findFirst({
        where: { userId, category: "cardio", goalType: "daily", active: true },
        orderBy: { createdAt: "desc" },
        select: { target: true },
      }),
      prisma.longGoal.findFirst({
        where: { userId, category: "bodyweight" },
        select: { id: true },
      }),
      prisma.vitalDailyEntry
        .findMany({
          where: { userId, date: utcRangeWhereForCalendarDay(dayKey) },
          select: { date: true, restingHeartRate: true, updatedAt: true },
        })
        .then((rows) => mergedVitalsForDay(rows, dayKey)),
    ])

    const latestWeight = weightGoal
      ? await prisma.longGoalEntry.findFirst({
          where: { goalId: weightGoal.id, value: PLAUSIBLE_WEIGH_IN_VALUE_WHERE },
          orderBy: { date: "desc" },
          select: { value: true },
        })
      : null

    let samples: Array<{ time: Date; bpm: number; source: string | null }> = []
    if (sessions.length > 0) {
      const windowStart = new Date(
        Math.min(...sessions.map((session) => session.startTime.getTime())),
      )
      const windowEnd = new Date(
        Math.max(...sessions.map((session) => session.endTime.getTime())),
      )
      if (windowEnd > windowStart) {
        samples = await prisma.heartRateSample.findMany({
          where: {
            userId,
            time: { gte: windowStart, lt: windowEnd },
          },
          orderBy: { time: "asc" },
          select: { time: true, bpm: true, source: true },
        })
      }
    }

    const datedSessions = sessions.map((session) => ({
      session,
      date: localCalendarDayKey(session.startTime, timeZone),
    }))
    const sourceDays = [...new Set(datedSessions.filter(({ session }) => session.source)
      .map(({ date }) => date))]
    // Every wearable's vitals (Google Health, Garmin, Whoop), merged per day — not
    // just Google Health's — so a synced session's zones use that day's resting HR.
    const dailyVitals = sourceDays.length > 0
      ? mergeVitalRowsByDay(
          await prisma.vitalDailyEntry.findMany({
            where: {
              userId,
              OR: sourceDays.map((date) => ({ date: utcRangeWhereForCalendarDay(date) })),
            },
            select: { date: true, restingHeartRate: true, thresholdsJson: true, updatedAt: true },
          }),
        )
      : []
    const dailyVitalsByDate = new Map(dailyVitals.map((row) => [vitalRowDayKey(row), row]))
    const sessionsWithHeartRate = datedSessions.map(({ session, date }) => {
      const daily = dailyVitalsByDate.get(date)
      const thresholds = cardioSessionZones({
        date,
        birthDate: profile?.birthDate,
        thresholdsJson: daily?.thresholdsJson,
        restingHeartRate: daily?.restingHeartRate,
      })
      const heartRate = summarizeCardioSessionHeartRate(session, samples, thresholds)
      // Same reading the hub summary and Community cards use (see loadCardioSessionReadings).
      const intensity = classifyCardioIntensity({
        activityType: session.activityType,
        minutes: session.minutes,
        averageBpm: session.avgHeartRate,
        heartRate,
        zones: thresholds,
      })
      return heartRate ? { ...session, heartRate, intensity } : { ...session, intensity }
    })

    const ageYears = resolveCardioAgeYears(profile?.birthDate, dayKey)
    const zones = profileCardioHeartRateZones({
      ageYears,
      weightLb: latestWeight?.value ?? null,
      restingHeartRate: vitals?.restingHeartRate ?? null,
    })

    const totalMinutes =
      Math.round(sessions.reduce((sum, session) => sum + session.minutes, 0) * 10) / 10
    const goalMinutes =
      cardioGoal && Number.isFinite(cardioGoal.target) && cardioGoal.target > 0
        ? cardioGoal.target
        : TRACKING_TARGET_DEFAULTS.cardio

    return NextResponse.json({
      sessions: sessionsWithHeartRate,
      totalMinutes,
      goalMinutes,
      heartRate: {
        samples: samples.map((sample) => ({
          time: sample.time.toISOString(),
          bpm: sample.bpm,
        })),
        restingHeartRate: vitals?.restingHeartRate ?? zones.restingHeartRate,
        thresholds: zones.thresholds,
        profile: {
          ageYears: zones.ageYears,
          weightLb: zones.weightLb,
          maxHr: zones.maxHr,
          method: zones.method,
        },
      },
    })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: "Failed to fetch cardio" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json()
    const date = String(body.date ?? "")
    const minutes = Number(body.minutes)
    const activityType = String(body.activityType ?? "cardio")

    if (
      !DATE_PATTERN.test(date) ||
      !Number.isFinite(minutes) ||
      minutes <= 0 ||
      minutes > MAX_SESSION_MINUTES ||
      !isCardioActivity(activityType)
    ) {
      return NextResponse.json(
        {
          error: `Valid date, known cardio activity, and duration between 0 and ${MAX_SESSION_MINUTES} minutes required`,
        },
        { status: 400 },
      )
    }

    const dayKey = await resolveCardioDayKey(userId, date)
    const roundedMinutes = Math.round(minutes * 10) / 10
    // Manual logs have no real clock times — anchor the session to "now" so the
    // day list still orders sensibly against synced sessions.
    const endTime = new Date()
    const startTime = new Date(endTime.getTime() - roundedMinutes * 60_000)

    const session = await prisma.cardioEntry.create({
      data: {
        date: parseYyyyMmDdToStoredDate(dayKey),
        startTime,
        endTime,
        activityType,
        minutes: roundedMinutes,
        notes: typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null,
        userId,
      },
      select: {
        id: true,
        activityType: true,
        displayName: true,
        minutes: true,
        calories: true,
        distanceMeters: true,
        avgHeartRate: true,
        startTime: true,
        endTime: true,
        source: true,
      },
    })

    return NextResponse.json(session, { status: 201 })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: "Failed to log cardio" }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json()
    const goalMinutes = Number(body.goalMinutes)

    if (!Number.isFinite(goalMinutes) || goalMinutes < 1 || goalMinutes > 600) {
      return NextResponse.json(
        { error: "Cardio goal must be between 1 and 600 minutes" },
        { status: 400 },
      )
    }

    const roundedGoal = Math.round(goalMinutes)
    const existing = await prisma.goal.findFirst({
      where: { userId, category: "cardio", goalType: "daily", active: true },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    })

    if (existing) {
      await prisma.goal.update({
        where: { id: existing.id },
        data: { target: roundedGoal, unit: "min", direction: "up" },
      })
    } else {
      await prisma.goal.create({
        data: {
          category: "cardio",
          goalType: "daily",
          direction: "up",
          target: roundedGoal,
          unit: "min",
          userId,
        },
      })
    }

    return NextResponse.json({ goalMinutes: roundedGoal })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: "Failed to update cardio goal" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const id = new URL(req.url).searchParams.get("id")
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 })

    const entry = await prisma.cardioEntry.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true, externalId: true },
    })
    if (!entry) {
      return NextResponse.json({ error: "Cardio session not found" }, { status: 404 })
    }

    // Synced rows keep a soft-delete tombstone so the next Google Health pull
    // does not recreate them. Manual logs have no external id — hard-delete.
    if (entry.externalId) {
      await prisma.cardioEntry.update({
        where: { id: entry.id },
        data: { deletedAt: new Date() },
      })
    } else {
      await prisma.cardioEntry.delete({ where: { id: entry.id } })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: "Failed to delete cardio session" }, { status: 500 })
  }
}
