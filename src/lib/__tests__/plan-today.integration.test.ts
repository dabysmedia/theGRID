import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { localCalendarDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for planned-cardio.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && PLANNED_CARDIO_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.PLANNED_CARDIO_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "swaps and clears today's plans, but never a started/completed workout or logged cardio",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const cardioPlans = await import("@/app/api/cardio-plans/route")
    const complete = await import("@/app/api/cardio-plans/complete/route")
    const workoutPlans = await import("@/app/api/workout-plans/route")
    const sessions = await import("@/app/api/workout-sessions/[id]/route")
    const { replacePlannedDay, WORKOUT_PLAN_LOCKED_MESSAGE } = await import(
      "@/lib/workouts/plan-day"
    )
    const { setPlannedCardio } = await import("@/lib/cardio-plan")
    const { trainingSplitFocuses } = await import("@/lib/workouts/training-split")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const user = await prisma.user.create({ data: { name: "Today planner", timeZone: "UTC" } })
    const cookie = USER_SESSION_COOKIE + "=" + (await createUserSession(user.id)).token
    const routes: Record<string, Record<string, (req: NextRequest) => Promise<Response>>> = {
      "/api/cardio-plans": cardioPlans,
      "/api/cardio-plans/complete": complete,
      "/api/workout-plans": workoutPlans,
    }
    const fetcher = async (input: string, init?: RequestInit) => {
      const url = new URL(input, "http://0.0.0.0:8080")
      const handler = routes[url.pathname]?.[init?.method ?? "GET"]
      if (!handler) throw new Error("No route for " + input)
      return handler(
        new NextRequest(url, {
          method: init?.method ?? "GET",
          headers: { cookie, "Content-Type": "application/json" },
          body: init?.body as string | undefined,
        }),
      )
    }
    const today = localCalendarDayKey(new Date(), "UTC")
    const listWorkouts = async () =>
      ((await (await fetcher(`/api/workout-plans?from=${today}&to=${today}`)).json()) as {
        plans: { id: string; name: string; date: string }[]
      }).plans
    const [push, pull, legs] = trainingSplitFocuses("push_pull_legs")

    // Plan today, swap it, then clear it: the day ends up unplanned.
    const first = await replacePlannedDay({
      date: today,
      existing: [],
      choice: { kind: "focus", focus: push! },
      templates: [],
      fetcher,
    })
    const swapped = await replacePlannedDay({
      date: today,
      existing: [first!],
      choice: { kind: "focus", focus: pull! },
      templates: [],
      fetcher,
    })
    expect((await listWorkouts()).map((plan) => plan.name)).toEqual([pull!.label])
    await replacePlannedDay({ date: today, existing: [swapped!], choice: null, templates: [], fetcher })
    expect(await listWorkouts()).toEqual([])
    expect(await prisma.workoutSession.count({ where: { userId: user.id } })).toBe(0)

    // Start a plan (same PUT the hub uses): it is history now and can't be swapped or deleted.
    const started = await replacePlannedDay({
      date: today,
      existing: [],
      choice: { kind: "focus", focus: legs! },
      templates: [],
      fetcher,
    })
    const put = await sessions.PUT(
      new NextRequest(new URL(`/api/workout-sessions/${started!.id}`, "http://0.0.0.0:8080"), {
        method: "PUT",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "active", startedAt: new Date().toISOString() }),
      }),
      { params: Promise.resolve({ id: started!.id }) },
    )
    expect(put.status).toBe(200)
    await expect(
      replacePlannedDay({
        date: today,
        existing: [started!],
        choice: { kind: "focus", focus: push! },
        templates: [],
        fetcher,
      }),
    ).rejects.toThrow(WORKOUT_PLAN_LOCKED_MESSAGE)
    const del = await fetcher(`/api/workout-plans?id=${started!.id}`, { method: "DELETE" })
    expect(del.status).toBe(409)
    // Completed: still refused.
    await prisma.workoutSession.update({ where: { id: started!.id }, data: { status: "completed" } })
    expect((await fetcher(`/api/workout-plans?id=${started!.id}`, { method: "DELETE" })).status).toBe(409)
    expect(await prisma.workoutSession.findMany({ where: { userId: user.id } })).toEqual([
      expect.objectContaining({ id: started!.id, status: "completed", name: legs!.label }),
    ])

    // Today's cardio: change minutes, remove, and a logged one is never touched.
    const cardio = await setPlannedCardio({ date: today, existing: null, minutes: 30, fetcher })
    const changed = await setPlannedCardio({ date: today, existing: cardio, minutes: 50, fetcher })
    expect(changed).toMatchObject({ id: cardio!.id, minutes: 50 })
    expect(await setPlannedCardio({ date: today, existing: changed, minutes: null, fetcher })).toBeNull()
    expect(await prisma.plannedCardio.count({ where: { userId: user.id } })).toBe(0)

    const toLog = await setPlannedCardio({ date: today, existing: null, minutes: 20, fetcher })
    const done = await fetcher("/api/cardio-plans/complete", {
      method: "POST",
      body: JSON.stringify({ id: toLog!.id }),
    })
    expect(done.status).toBe(201)
    // A stale panel still holding the plan tries to remove it: no-op, the log survives.
    expect(await setPlannedCardio({ date: today, existing: toLog, minutes: null, fetcher })).toBeNull()
    expect(await prisma.cardioEntry.findMany({ where: { userId: user.id } })).toEqual([
      expect.objectContaining({ minutes: 20 }),
    ])
  },
)
