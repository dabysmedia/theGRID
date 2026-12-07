import { afterAll, afterEach, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { localCalendarDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for agent-act.integration.
const enabled = process.env.GARMIN_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterEach(() => vi.unstubAllGlobals())
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "connects a personal key, isolates profiles and retries each Garmin record without duplicating it",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { GET, POST, DELETE } = await import("@/app/api/garmin/route")
    const { GET: getCommunity } = await import("@/app/api/community/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")
    const a = await prisma.user.create({ data: { name: "Garmin fixture", timeZone: "UTC" } })
    const b = await prisma.user.create({ data: { name: "Other fixture" } })
    const cookie = async (id: string) =>
      USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token
    const first = await cookie(a.id),
      second = await cookie(b.id)
    function req(cookie: string, body?: object) {
      return new NextRequest("http://localhost/api/garmin", {
        method: body ? "POST" : "GET",
        headers: { cookie, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      })
    }
    const day = localCalendarDayKey(new Date(), "UTC")
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const pathname = new URL(url).pathname
      const headers = new Headers(init.headers)
      if (pathname.endsWith("/token")) {
        expect(headers.get("accept")).toBe("*/*")
        return headers.get("authorization") === "ApiKey fixture-only"
          ? new Response("header.payload.signature")
          : new Response("", { status: 401 })
      }
      expect(headers.get("authorization")).toBe("Bearer header.payload.signature")
      if (pathname.includes("dailysummaries"))
        return Response.json({
          data: [
            {
              calendarDate: day,
              movement: { steps: { value: 1234 } },
              heartRate: { restingValue: 56 },
            },
          ],
        })
      if (pathname.includes("hrv-service"))
        return Response.json({ hrvSummaries: [{ calendarDate: day, lastNightAvg: 41 }] })
      if (pathname.includes("sleep-service"))
        return Response.json([
          {
            calendarDate: day,
            sleepStartTimestampGMT: day + "T00:00:00Z",
            sleepEndTimestampGMT: day + "T08:00:00Z",
            sleepTimeSeconds: 28000,
          },
        ])
      if (pathname.includes("weight-service"))
        return Response.json([{ calendarDate: day, weight: 70 }])
      if (pathname.includes("activitylist"))
        return Response.json(
          // The walk is already in steps: dropped, neither cardio nor a workout.
          ["cycling", "strength_training", "walking"].map((typeKey, i) => ({
            activityId: 10 + i,
            activityType: { typeKey },
            startTimeLocal: day + " 09:00:00",
            startTimeGMT: day + " 09:00:00",
            duration: 1800,
          })),
        )
      throw new Error("Unexpected path")
    })
    expect((await GET(req(""))).status).toBe(401)
    expect((await POST(req(first, { key: "bad" }))).status).toBe(422)
    expect((await POST(req(first, { key: "fixture-only" }))).status).toBe(200)
    expect((await POST(req(second, { key: "fixture-only" }))).status).toBe(409)
    const saved = await prisma.garminConnection.findUniqueOrThrow({ where: { userId: a.id } })
    expect(saved.encryptedKey).not.toContain("fixture-only")
    for (let i = 0; i < 2; i++)
      expect((await POST(req(first, { action: "sync" }))).status).toBe(200)
    const where = { userId: a.id, source: "garmin" }
    expect(await prisma.stepEntry.count({ where })).toBe(1)
    expect(await prisma.sleepEntry.count({ where })).toBe(1)
    expect(await prisma.workoutEntry.count({ where })).toBe(1)
    expect(await prisma.cardioEntry.count({ where })).toBe(1)
    expect(await prisma.vitalDailyEntry.findFirstOrThrow({ where })).toMatchObject({
      hrvMs: 41,
      restingHeartRate: 56,
    })
    expect(
      await prisma.longGoalEntry.findFirstOrThrow({ where: { goal: { userId: a.id } } }),
    ).toMatchObject({ value: 154.3 })
    expect(await (await GET(req(second))).json()).toEqual({ connected: false })
    const community = await getCommunity(
      new NextRequest("http://localhost/api/community?month=" + day.slice(0, 7), {
        headers: { cookie: second },
      }),
    )
    expect(community.status).toBe(200)
    const snapshot = await community.json()
    expect(snapshot.days[day][a.id].steps).toBe(1234)
    expect(snapshot.days[day][a.id].sleepHours).toBe(7.8)
    expect(
      snapshot.members.find((member: { id: string }) => member.id === a.id).wearable,
    ).toMatchObject({ provider: "Garmin", needsAttention: false })
    expect(
      snapshot.members.find((member: { id: string }) => member.id === b.id).wearable,
    ).toBeNull()
    expect(JSON.stringify(snapshot)).not.toContain(saved.encryptedKey)
    expect((await DELETE(req(first))).status).toBe(200)
    expect(await (await GET(req(first))).json()).toEqual({ connected: false })
  },
)
