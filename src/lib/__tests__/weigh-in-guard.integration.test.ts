import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { addDaysToYmd, localCalendarDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for garmin.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && WEIGH_IN_GUARD_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.WEIGH_IN_GUARD_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "rejects an impossible manual weigh-in and keeps a legacy bad row out of the trend",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const weighIn = await import("@/app/api/weigh-in/route")
    const weight = await import("@/app/api/weight/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const user = await prisma.user.create({ data: { name: "Guard", timeZone: "UTC" } })
    const cookie = USER_SESSION_COOKIE + "=" + (await createUserSession(user.id)).token
    const request = (path: string, init?: { method: string; body: string }) =>
      new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
        method: init?.method ?? "GET",
        headers: { cookie, "Content-Type": "application/json" },
        body: init?.body,
      })
    const today = localCalendarDayKey(new Date(), "UTC")

    // Entry side: both manual write paths refuse 219,999 with a message the UI shows.
    for (const [route, path] of [
      [weighIn, "/api/weigh-in"],
      [weight, "/api/weight"],
    ] as const) {
      const res = await route.POST(
        request(path, { method: "POST", body: JSON.stringify({ date: today, value: "219999" }) }),
      )
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: "Weight must be between 50 and 1000 lbs." })
    }
    expect(await prisma.longGoalEntry.count({ where: { goal: { userId: user.id } } })).toBe(0)

    // Real weigh-ins go through.
    for (const [offset, value] of [[-20, 222.4], [-10, 221.2], [0, 220]] as const) {
      const res = await weighIn.POST(
        request("/api/weigh-in", {
          method: "POST",
          body: JSON.stringify({ date: addDaysToYmd(today, offset), value: String(value) }),
        }),
      )
      expect(res.status).toBe(201)
    }

    // Read side: a legacy bad row written straight to the DB (as a sync bug might).
    const goal = await prisma.longGoal.findFirstOrThrow({ where: { userId: user.id, category: "bodyweight" } })
    await prisma.longGoalEntry.create({
      data: { goalId: goal.id, date: new Date(addDaysToYmd(today, -15) + "T12:00:00.000Z"), value: 219999, source: "whoop" },
    })

    const body = await (await weight.GET(request("/api/weight"))).json()
    expect(body.entries.map((e: { value: number }) => e.value)).not.toContain(219999)
    expect(body.stats.allTimeHigh).toBe(222.4)
    expect(body.stats.avg30).toBeLessThan(230)
    for (const point of body.trend.points as { average: number }[]) {
      expect(point.average).toBeLessThan(230)
    }

    const latest = await (await weighIn.GET(request(`/api/weigh-in?d=${today}`))).json()
    expect(latest.recentValues).toEqual([222.4, 221.2, 220])
  },
)
