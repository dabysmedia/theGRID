import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { addDaysToYmd, localCalendarDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for garmin.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && WEIGHT_PRIVACY_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.WEIGHT_PRIVACY_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "strips a weight-private member's weigh-ins from /api/community and shows their 30-day trend",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { GET: getCommunity } = await import("@/app/api/community/route")
    const privacy = await import("@/app/api/user/weight-privacy/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const today = localCalendarDayKey(new Date(), "UTC")
    const noon = (day: string) => new Date(day + "T12:00:00.000Z")
    const cookieFor = async (id: string) =>
      USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token
    const request = (path: string, cookie: string, init?: { method: string; body: string }) =>
      new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
        method: init?.method ?? "GET",
        headers: { cookie, "Content-Type": "application/json" },
        body: init?.body,
      })

    const viewer = await prisma.user.create({ data: { name: "Viewer", timeZone: "UTC" } })
    const subject = await prisma.user.create({ data: { name: "Subject", timeZone: "UTC" } })
    const sparse = await prisma.user.create({ data: { name: "Sparse", timeZone: "UTC" } })
    // Distinctive values so a leak is easy to spot in the serialized payload.
    const subjectWeights = [
      [addDaysToYmd(today, -40), 199.7],
      [addDaysToYmd(today, -20), 193.3],
      [addDaysToYmd(today, -2), 190.9],
    ] as const
    await prisma.longGoal.create({
      data: {
        userId: subject.id,
        category: "bodyweight",
        name: "Weight",
        target: 180,
        direction: "down",
        unit: "lbs",
        entries: { create: subjectWeights.map(([day, value]) => ({ date: noon(day), value })) },
      },
    })
    await prisma.longGoal.create({
      data: {
        userId: sparse.id,
        category: "bodyweight",
        name: "Weight",
        target: 180,
        direction: "down",
        unit: "lbs",
        entries: { create: [{ date: noon(addDaysToYmd(today, -1)), value: 171.3 }] },
      },
    })

    const month = today.slice(0, 7)
    const viewerCookie = await cookieFor(viewer.id)
    const load = async () => {
      const response = await getCommunity(request("/api/community?month=" + month, viewerCookie))
      expect(response.status).toBe(200)
      return { text: await response.clone().text(), json: await response.json() }
    }

    // Setting off (the default): the payload carries the real numbers and no trend fields.
    const before = await load()
    const subjectBefore = before.json.members.find((m: { id: string }) => m.id === subject.id)
    expect(subjectBefore.weightPrivate).toBeUndefined()
    expect(subjectBefore.weightTrend).toBeUndefined()
    expect(before.text).toContain("190.9")

    // The subject turns weight privacy on through the settings route.
    for (const user of [subject, sparse]) {
      const saved = await privacy.PATCH(
        request("/api/user/weight-privacy", await cookieFor(user.id), {
          method: "PATCH",
          body: JSON.stringify({ weightPrivate: true }),
        }),
      )
      expect(await saved.json()).toEqual({ weightPrivate: true })
    }

    const after = await load()
    for (const [, value] of subjectWeights) expect(after.text).not.toContain(String(value))
    expect(after.text).not.toContain("171.3")
    const subjectAfter = after.json.members.find((m: { id: string }) => m.id === subject.id)
    expect(subjectAfter.previousWeights).toEqual([])
    expect(subjectAfter.weightPrivate).toBe(true)
    // Only the two weigh-ins inside the last 30 days count: 193.3 → 190.9.
    expect(subjectAfter.weightTrend).toMatchObject({ change: -2.4, unit: "lbs" })
    const sparseAfter = after.json.members.find((m: { id: string }) => m.id === sparse.id)
    expect(sparseAfter.weightTrend).toBeNull()

    // The subject still sees their own real weight on Community.
    const own = await getCommunity(request("/api/community?month=" + month, await cookieFor(subject.id)))
    expect(await own.text()).toContain("190.9")
  },
)
