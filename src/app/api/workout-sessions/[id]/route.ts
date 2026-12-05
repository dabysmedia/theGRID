import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { normalizeRoutineCoverUrl } from "@/lib/routine-cover-url"
import { resolveUserId, UserError } from "@/lib/current-user"
import { normalizeWorkoutSessionExercises } from "@/lib/workouts/session-exercises"
import { liveSessionDateForStatusChange } from "@/lib/workouts/session-date"
import { findTemplateForPlannedWorkout } from "@/lib/workouts/planned-workout-match"
import { applySlotSubstitutesToPlan } from "@/lib/workouts/slot-substitution"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await resolveUserId(req)
    const { id } = await params
    const session = await prisma.workoutSession.findFirst({ where: { id, userId } })
    if (!session)
      return NextResponse.json(
        { error: "Not found" },
        { status: 404, headers: { "Cache-Control": "no-store, must-revalidate" } },
      )
    return NextResponse.json(session, {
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

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await resolveUserId(req)
    const { id } = await params
    const existing = await prisma.workoutSession.findFirst({ where: { id, userId } })
    if (!existing)
      return NextResponse.json(
        { error: "Not found" },
        { status: 404, headers: { "Cache-Control": "no-store, must-revalidate" } },
      )

    const body = await req.json()
    const data: Record<string, unknown> = {}

    if (body.name !== undefined) data.name = String(body.name).trim()
    if (body.notes !== undefined) data.notes = body.notes || null
    if (body.status !== undefined) data.status = body.status
    if (body.startedAt !== undefined) {
      const startedAt = new Date(body.startedAt)
      if (Number.isFinite(startedAt.getTime())) data.startedAt = startedAt
    }
    if (body.duration !== undefined) data.duration = body.duration ? Number(body.duration) : null
    if (body.finishedAt !== undefined)
      data.finishedAt = body.finishedAt ? new Date(body.finishedAt) : null
    if (body.exercises !== undefined)
      data.exercises = JSON.stringify(Array.isArray(body.exercises) ? body.exercises : [])
    else if (
      String(body.status ?? "").trim().toLowerCase() === "active" &&
      String(existing.status).trim().toLowerCase() !== "active"
    ) {
      // Planned sessions contain routine-template `setRows`. Convert them at
      // the status boundary so every newly active workout has live `sets`,
      // starting each slot on the movement the user last swapped it for.
      const routines = await prisma.workoutTemplate.findMany({
        where: { userId },
        select: { id: true, name: true, exercises: true },
      })
      const routine = findTemplateForPlannedWorkout(existing, routines)
      data.exercises = JSON.stringify(
        applySlotSubstitutesToPlan(
          normalizeWorkoutSessionExercises(existing.exercises),
          routine?.exercises,
        ),
      )
    }
    if (Object.prototype.hasOwnProperty.call(body, "bodyWeightLb")) {
      const raw = body.bodyWeightLb
      if (raw === null || raw === "" || raw === undefined) {
        data.bodyWeightLb = null
      } else {
        const n = Number(raw)
        data.bodyWeightLb = Number.isFinite(n) && n > 0 ? n : null
      }
    }
    if (Object.prototype.hasOwnProperty.call(body, "coverImageUrl")) {
      data.coverImageUrl = normalizeRoutineCoverUrl(body.coverImageUrl) ?? null
    }

    // Starting a plan, or finishing a live session, files it on the tracking day
    // it was started in the user's timezone, not the day it was scheduled for.
    if (data.status !== undefined) {
      const profile = await prisma.user.findUnique({
        where: { id: userId },
        select: { timeZone: true },
      })
      const pinnedDate = liveSessionDateForStatusChange({
        previousStatus: String(existing.status),
        nextStatus: String(data.status),
        startedAt: data.startedAt,
        existingStartedAt: existing.startedAt,
        now: new Date(),
        timeZone: profile?.timeZone,
      })
      if (pinnedDate) data.date = pinnedDate
    }

    const startsSelectedSession =
      body.supersedeActive === true &&
      String(data.status ?? "").trim().toLowerCase() === "active"
    const session = startsSelectedSession
      ? await prisma.$transaction(async (tx) => {
          await tx.workoutSession.updateMany({
            where: { userId, status: "active", id: { not: id } },
            data: { status: "superseded" },
          })
          return tx.workoutSession.update({ where: { id }, data })
        })
      : await prisma.workoutSession.update({ where: { id }, data })
    return NextResponse.json(session, {
      headers: { "Cache-Control": "no-store, must-revalidate" },
    })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json(
      { error: "Failed to update" },
      { status: 500, headers: { "Cache-Control": "no-store, must-revalidate" } },
    )
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await resolveUserId(req)
    const { id } = await params
    const { count } = await prisma.workoutSession.deleteMany({ where: { id, userId } })
    if (!count)
      return NextResponse.json(
        { error: "Not found" },
        { status: 404, headers: { "Cache-Control": "no-store, must-revalidate" } },
      )
    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store, must-revalidate" } },
    )
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json(
      { error: "Failed to delete" },
      { status: 500, headers: { "Cache-Control": "no-store, must-revalidate" } },
    )
  }
}
