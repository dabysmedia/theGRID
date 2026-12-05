import { afterAll, afterEach, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

// Opt in with a freshly initialized scratch database, as for planned-cardio.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && WORKOUT_SESSION_DATE_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.WORKOUT_SESSION_DATE_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterEach(() => {
  vi.useRealTimers()
})
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "files live sessions on the day performed in the user's timezone, even when started from tomorrow's plan",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const list = await import("@/app/api/workout-sessions/route")
    const one = await import("@/app/api/workout-sessions/[id]/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const user = await prisma.user.create({ data: { name: "Lifter", timeZone: "America/New_York" } })
    const cookie = USER_SESSION_COOKIE + "=" + (await createUserSession(user.id)).token
    const req = (path: string, method: string, body?: unknown) =>
      new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
        method,
        headers: { cookie, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const day = (d: { date: string }) => String(d.date).slice(0, 10)

    vi.useFakeTimers({ toFake: ["Date"] })

    // 3pm ET Sat Dec 5, with the hub browsing Dec 6: the client sends the browsed day.
    vi.setSystemTime(new Date("2026-12-05T20:00:00Z"))
    const created = await (await list.POST(req("/api/workout-sessions", "POST", {
      name: "Back workout",
      date: "2026-12-06",
      exercises: [],
    }))).json()
    expect(day(created)).toBe("2026-12-05")

    vi.setSystemTime(new Date("2026-12-05T21:07:00Z"))
    const params = (id: string) => ({ params: Promise.resolve({ id }) })
    const done = await (await one.PUT(req(`/api/workout-sessions/${created.id}`, "PUT", {
      status: "completed",
      finishedAt: new Date().toISOString(),
    }), params(created.id))).json()
    expect(day(done)).toBe("2026-12-05")

    // Starting tomorrow's planned shell today re-files it on today.
    const plan = await prisma.workoutSession.create({
      data: { name: "Back workout", date: new Date("2026-12-06T12:00:00Z"), status: "planned", userId: user.id },
    })
    vi.setSystemTime(new Date("2026-12-05T20:00:00Z"))
    const started = await (await one.PUT(req(`/api/workout-sessions/${plan.id}`, "PUT", {
      status: "active",
      startedAt: new Date().toISOString(),
      supersedeActive: true,
    }), params(plan.id))).json()
    expect(day(started)).toBe("2026-12-05")

    // A session started 11:30pm and finished 12:45am stays on the earlier tracking day.
    vi.setSystemTime(new Date("2026-12-06T04:30:00Z"))
    const late = await (await list.POST(req("/api/workout-sessions", "POST", { name: "Late", date: "2026-12-06" }))).json()
    vi.setSystemTime(new Date("2026-12-06T05:45:00Z"))
    const lateDone = await (await one.PUT(req(`/api/workout-sessions/${late.id}`, "PUT", { status: "completed" }), params(late.id))).json()
    expect(day(lateDone)).toBe("2026-12-05")
  },
)
