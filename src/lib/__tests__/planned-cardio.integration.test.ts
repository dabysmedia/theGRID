import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { addDaysToYmd, localCalendarDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for garmin.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && PLANNED_CARDIO_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.PLANNED_CARDIO_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "plans cardio next to a workout, keeps them independent, shows it on Community without counting it, and completes it only on the day",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const cardioPlans = await import("@/app/api/cardio-plans/route")
    const complete = await import("@/app/api/cardio-plans/complete/route")
    const workoutPlans = await import("@/app/api/workout-plans/route")
    const { GET: getCommunity } = await import("@/app/api/community/route")
    const { trainingTotals } = await import("@/lib/community")
    const { replacePlannedDay } = await import("@/lib/workouts/plan-day")
    const { setPlannedCardio } = await import("@/lib/cardio-plan")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const user = await prisma.user.create({ data: { name: "Planner", timeZone: "UTC" } })
    const cookie = USER_SESSION_COOKIE + "=" + (await createUserSession(user.id)).token
    const routes: Record<string, Record<string, (req: NextRequest) => Promise<Response>>> = {
      "/api/cardio-plans": cardioPlans,
      "/api/cardio-plans/complete": complete,
      "/api/workout-plans": workoutPlans,
    }
    // A fetcher that dispatches to the real route handlers, like apiFetch would over HTTP.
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
    const day = addDaysToYmd(today, 2)
    const listCardio = async () =>
      ((await (await fetcher(`/api/cardio-plans?from=${day}&to=${day}`)).json()) as {
        plans: { id: string; minutes: number }[]
      }).plans

    // Plan a workout and cardio for the same future day.
    const { trainingSplitFocuses } = await import("@/lib/workouts/training-split")
    const workout = await replacePlannedDay({
      date: day,
      existing: [],
      choice: { kind: "focus", focus: trainingSplitFocuses("upper_lower")[0]! },
      templates: [],
      fetcher,
    })
    expect(workout).not.toBeNull()
    const cardio = await setPlannedCardio({ date: day, existing: null, minutes: 45, fetcher })
    expect(cardio?.minutes).toBe(45)
    // Re-planning upserts: still one row for the day.
    const replanned = await setPlannedCardio({ date: day, existing: cardio, minutes: 20, fetcher })
    expect(await listCardio()).toEqual([expect.objectContaining({ id: replanned!.id, minutes: 20 })])

    // Clearing the workout leaves the cardio; the cardio stays planned.
    await replacePlannedDay({ date: day, existing: [workout!], choice: null, templates: [], fetcher })
    expect(await listCardio()).toHaveLength(1)

    // Community shows it for the day, but it never becomes cardio minutes.
    const month = day.slice(0, 7)
    const community = (await (
      await getCommunity(
        new NextRequest(new URL("/api/community?month=" + month, "http://0.0.0.0:8080"), {
          headers: { cookie },
        }),
      )
    ).json()) as { days: Record<string, Record<string, Parameters<typeof trainingTotals>[0][number]>> }
    const entry = community.days[day]?.[user.id]
    expect(entry?.plannedCardioMinutes).toBe(20)
    expect(entry?.cardio).toEqual([])
    expect(trainingTotals([entry])).toEqual({ workouts: 0, cardioMinutes: 0 })
    expect(await prisma.cardioEntry.count({ where: { userId: user.id } })).toBe(0)

    // Can't complete early.
    const early = await fetcher("/api/cardio-plans/complete", {
      method: "POST",
      body: JSON.stringify({ id: replanned!.id }),
    })
    expect(early.status).toBe(409)

    // On the day (simulate by moving the plan to today), completing logs real cardio.
    await prisma.plannedCardio.update({
      where: { id: replanned!.id },
      data: { date: new Date(today + "T12:00:00.000Z") },
    })
    const done = await fetcher("/api/cardio-plans/complete", {
      method: "POST",
      body: JSON.stringify({ id: replanned!.id }),
    })
    expect(done.status).toBe(201)
    expect(await prisma.plannedCardio.count({ where: { userId: user.id } })).toBe(0)
    const logged = await prisma.cardioEntry.findMany({ where: { userId: user.id } })
    expect(logged).toEqual([expect.objectContaining({ minutes: 20, activityType: "cardio", source: null })])

    // Unplan via toggle on a fresh plan, then delete of a missing plan is a 404.
    const again = await setPlannedCardio({ date: day, existing: null, minutes: 30, fetcher })
    expect(await setPlannedCardio({ date: day, existing: again, minutes: 30, fetcher })).toBeNull()
    expect(await listCardio()).toEqual([])
    expect((await fetcher(`/api/cardio-plans?id=${again!.id}`, { method: "DELETE" })).status).toBe(404)
  },
)
