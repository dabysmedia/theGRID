import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"

// Opt in with a freshly initialized scratch database, as for garmin.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && FASTING_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.FASTING_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

type Payload = {
  plan: { fastHours: number; eatHours: number; running: boolean }
  fasts: Array<{ id: string; startedAt: string; endedAt: string | null; goalHours: number; extended: boolean }>
  error?: string
}

const HOUR = 3_600_000

it.skipIf(!enabled)(
  "starts, counts, ends, keeps going, re-plans, edits, writes down the schedule and removes fasts",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const route = await import("@/app/api/fasting/route")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")

    const user = await prisma.user.create({ data: { name: "Faster", timeZone: "UTC" } })
    const cookie = USER_SESSION_COOKIE + "=" + (await createUserSession(user.id)).token
    const call = async (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown, query = "") => {
      const handler = route[method] as (req: NextRequest) => Promise<Response>
      const res = await handler(
        new NextRequest(`http://0.0.0.0:8080/api/fasting${query}`, {
          method,
          headers: { cookie, "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      )
      return { status: res.status, body: (await res.json()) as Payload }
    }

    // Nothing yet: the default plan, not running.
    let res = await call("GET")
    expect(res.status).toBe(200)
    expect(res.body.plan).toEqual({ fastHours: 16, eatHours: 8, running: false })
    expect(res.body.fasts).toEqual([])

    // Pick 18:6, then start a fast that began three hours ago.
    res = await call("PUT", { fastHours: 18 })
    expect(res.body.plan).toEqual({ fastHours: 18, eatHours: 6, running: false })
    const threeHoursAgo = Date.now() - 3 * HOUR
    res = await call("POST", { action: "start", startedAt: new Date(threeHoursAgo).toISOString() })
    expect(res.status).toBe(200)
    expect(res.body.plan.running).toBe(true)
    expect(res.body.fasts).toHaveLength(1)
    expect(res.body.fasts[0]).toMatchObject({ endedAt: null, goalHours: 18, extended: false })

    // A second start is refused while one is under way.
    expect((await call("POST", { action: "start" })).status).toBe(409)

    // A new ratio moves the goal of the fast under way.
    res = await call("PUT", { fastHours: 16 })
    expect(res.body.fasts[0].goalHours).toBe(16)

    // End it now: its eating window opens. Then keep going after all.
    res = await call("POST", { action: "end" })
    expect(res.body.fasts[0].endedAt).not.toBeNull()
    res = await call("POST", { action: "resume" })
    expect(res.body.fasts[0]).toMatchObject({ endedAt: null, extended: true })
    res = await call("POST", { action: "end" })
    const firstId = res.body.fasts[0].id

    // Move its start an hour later; a start in the future is refused.
    const moved = threeHoursAgo + HOUR
    res = await call("PATCH", { id: firstId, startedAt: moved })
    expect(Date.parse(res.body.fasts[0].startedAt)).toBe(moved)
    const refused = await call("PATCH", { id: firstId, startedAt: Date.now() + 2 * HOUR })
    expect(refused.status).toBe(400)
    expect(refused.body.error).toMatch(/future/)

    // The schedule, written down on the next look: a fast whose goal has passed is closed at it,
    // and once its window has closed the next one starts.
    await prisma.fastEntry.deleteMany({ where: { userId: user.id } })
    const longAgo = Date.now() - 26 * HOUR // goal 16h → closed 10h ago; the 8h window closed 2h ago
    await prisma.fastEntry.create({ data: { userId: user.id, startedAt: new Date(longAgo), goalHours: 16 } })
    res = await call("GET")
    expect(res.body.fasts).toHaveLength(2)
    const [next, done] = res.body.fasts
    expect(Date.parse(done.endedAt!)).toBe(longAgo + 16 * HOUR)
    expect(Date.parse(next.startedAt)).toBe(longAgo + 24 * HOUR)
    expect(next.endedAt).toBeNull()
    // Looking again writes nothing twice.
    expect((await call("GET")).body.fasts).toHaveLength(2)

    // Removing the latest stops the schedule, so it doesn't start one again from the one before.
    res = await call("DELETE", undefined, `?id=${next.id}`)
    expect(res.body.plan.running).toBe(false)
    expect(res.body.fasts.map((fast) => fast.id)).toEqual([done.id])

    // Stop ends a fast under way.
    res = await call("POST", { action: "start" })
    await prisma.fastEntry.updateMany({
      where: { userId: user.id, endedAt: null },
      data: { startedAt: new Date(Date.now() - 2 * HOUR) },
    })
    res = await call("POST", { action: "stop" })
    expect(res.body.plan.running).toBe(false)
    expect(res.body.fasts.every((fast) => fast.endedAt != null)).toBe(true)

    // Another profile's fast can't be touched.
    const other = await prisma.user.create({ data: { name: "Other", timeZone: "UTC" } })
    const theirs = await prisma.fastEntry.create({
      data: { userId: other.id, startedAt: new Date(Date.now() - 5 * HOUR), goalHours: 16 },
    })
    expect((await call("DELETE", undefined, `?id=${theirs.id}`)).status).toBe(404)
    expect((await call("PATCH", { id: theirs.id, startedAt: Date.now() - 6 * HOUR })).status).toBe(404)
  },
)
