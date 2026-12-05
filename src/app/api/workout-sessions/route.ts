import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { liveSessionStoredDate } from "@/lib/workouts/session-date"
import { normalizeRoutineCoverUrl } from "@/lib/routine-cover-url"
import { resolveUserId, UserError } from "@/lib/current-user"

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const status = searchParams.get("status")

    const where: Record<string, unknown> = { userId }
    if (status) where.status = status
    const sessions = await prisma.workoutSession.findMany({
      where,
      orderBy: { startedAt: "desc" },
    })
    return NextResponse.json(sessions, {
      headers: { "Cache-Control": "no-store, must-revalidate" },
    })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json(
      { error: "Failed to fetch" },
      { status: 500, headers: { "Cache-Control": "no-store, must-revalidate" } },
    )
  }
}

function prismaErrorMessage(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = String((err as { code: string }).code)
    if (code === "P2021" || code === "P2010") {
      return "Workout tables are missing on the server. Run: npx prisma db push (or redeploy with schema sync)."
    }
  }
  if (err instanceof Error && err.message) {
    const m = err.message
    if (/no such table|does not exist/i.test(m) && /WorkoutSession/i.test(m)) {
      return "Workout tables are missing. Run: npx prisma db push"
    }
    return m.length > 220 ? `${m.slice(0, 220)}…` : m
  }
  return "Failed to create"
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json()
    const { name, exercises, bodyWeightLb } = body
    // POST always creates a live session, so it is filed on the tracking day it
    // starts in the user's timezone, never the day the client happened to be
    // browsing (the hub can sit on tomorrow's plan). The client `date` is ignored.
    const profile = await prisma.user.findUnique({
      where: { id: userId },
      select: { timeZone: true },
    })
    const storedDate = liveSessionStoredDate(new Date(), profile?.timeZone)
    let bw: number | null = null
    if (bodyWeightLb !== undefined && bodyWeightLb !== null && bodyWeightLb !== "") {
      const n = Number(bodyWeightLb)
      if (Number.isFinite(n) && n > 0) bw = n
    }

    const coverImageUrl = normalizeRoutineCoverUrl(body.coverImageUrl)

    const sessionData = {
      name: (name || "Workout").trim(),
      date: storedDate,
      exercises: JSON.stringify(Array.isArray(exercises) ? exercises : []),
      bodyWeightLb: bw,
      status: "active",
      userId,
      ...(coverImageUrl != null ? { coverImageUrl } : {}),
    }

    const session = body.supersedeActive === true
      ? await prisma.$transaction(async (tx) => {
          // An explicit launch replaces the live workout while preserving it
          // as recoverable history. Both writes commit or roll back together.
          await tx.workoutSession.updateMany({
            where: { userId, status: "active" },
            data: { status: "superseded" },
          })
          return tx.workoutSession.create({ data: sessionData })
        })
      : await prisma.workoutSession.create({ data: sessionData })
    return NextResponse.json(session, {
      status: 201,
      headers: { "Cache-Control": "no-store, must-revalidate" },
    })
  } catch (err) {
    if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error("[workout-sessions POST]", err)
    return NextResponse.json(
      { error: prismaErrorMessage(err) },
      { status: 500, headers: { "Cache-Control": "no-store, must-revalidate" } },
    )
  }
}
