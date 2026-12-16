import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { createSseParser, type SseMessage } from "@/lib/realtime/sse"
import type { LiveEvent } from "@/lib/realtime/types"

// Opt in with a freshly initialized scratch database, as for communities.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && COMMUNITIES_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.COMMUNITIES_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

/** One open `/api/events` stream, read message by message. */
function readStream(response: Response) {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  const queue: SseMessage[] = []
  const parser = createSseParser((message) => queue.push(message))
  // A read that outlived a timed-out wait is kept for the next one, so no chunk is dropped.
  let pending: ReturnType<typeof reader.read> | null = null
  return {
    /** The next message (waits up to `ms`). */
    async next(ms = 2000): Promise<SseMessage> {
      const deadline = Date.now() + ms
      while (queue.length === 0) {
        const left = deadline - Date.now()
        if (left <= 0) throw new Error("no message in time")
        pending ??= reader.read()
        const chunk = await Promise.race([
          pending,
          new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), left)),
        ])
        if (chunk === "timeout") throw new Error("no message in time")
        pending = null
        if (chunk.done) throw new Error("stream ended")
        parser.push(decoder.decode(chunk.value, { stream: true }))
      }
      return queue.shift()!
    },
    async live(): Promise<LiveEvent> {
      const message = await this.next()
      expect(message.event).toBe("live")
      return JSON.parse(message.data) as LiveEvent
    },
    /** Nothing more arrives for a moment. */
    async quiet(ms = 150) {
      await expect(this.next(ms)).rejects.toThrow("no message in time")
    },
    cancel: () => reader.cancel(),
  }
}

it.skipIf(!enabled)("tells the other profile's open app about friend requests and invites the moment they happen", async () => {
  const { prisma } = await import("@/lib/prisma")
  const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")
  const { liveStreamCount } = await import("@/lib/realtime/bus")
  const events = await import("@/app/api/events/route")
  const friends = await import("@/app/api/friends/route")
  const requests = await import("@/app/api/friends/requests/route")
  const answer = await import("@/app/api/friends/requests/[requestId]/route")
  const communities = await import("@/app/api/communities/route")
  const invites = await import("@/app/api/communities/[id]/invites/route")

  const cookies = new Map<string, string>()
  const cookieFor = async (id: string) => {
    if (!cookies.has(id)) cookies.set(id, USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token)
    return cookies.get(id)!
  }
  const request = async (as: string, path: string, init: { method?: string; body?: unknown } = {}) =>
    new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
      method: init.method ?? "GET",
      headers: { cookie: await cookieFor(as), "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  const call = async (
    handler: (req: NextRequest, ctx: never) => Promise<Response>,
    as: string,
    path: string,
    init: { method?: string; body?: unknown; params?: Record<string, string> } = {},
  ) => {
    const res = await handler(await request(as, path, init), { params: Promise.resolve(init.params ?? {}) } as never)
    return { status: res.status, json: await res.json() }
  }
  const open = async (as: string) => {
    const res = await events.GET(await request(as, "/api/events"))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    expect(res.headers.get("cache-control")).toContain("no-transform")
    const stream = readStream(res)
    expect((await stream.next()).event).toBe("ready")
    return stream
  }

  // Signed out: no stream.
  const anonymous = await events.GET(new NextRequest(new URL("/api/events", "http://0.0.0.0:8080")))
  expect(anonymous.status).toBe(401)

  const ana = await prisma.user.create({ data: { name: "Ana Live", timeZone: "UTC" } })
  const ben = await prisma.user.create({ data: { name: "Ben Live", timeZone: "UTC" } })

  const benApp = await open(ben.id)
  const anaApp = await open(ana.id)
  expect(liveStreamCount(ben.id)).toBe(1)

  // Ana asks: Ben's app hears it with who asked; Ana's own app (her other devices) just refreshes.
  const sent = await call(requests.POST, ana.id, "/api/friends/requests", { method: "POST", body: { userId: ben.id } })
  expect(sent.status).toBe(201)
  const heard = await benApp.live()
  expect(heard.topics).toContain("friends")
  expect(heard.note).toEqual({
    kind: "friend-request",
    from: { id: ana.id, name: "Ana Live", avatarColor: expect.any(String), avatarUrl: null },
  })
  expect((await anaApp.live()).note).toBeUndefined()
  const benFriends = await call(friends.GET, ben.id, "/api/friends")
  expect(benFriends.json.incoming).toHaveLength(1)

  // Asking again while it waits changes nothing, and says nothing.
  await call(requests.POST, ana.id, "/api/friends/requests", { method: "POST", body: { userId: ben.id } })
  await benApp.quiet()
  await anaApp.quiet()

  // Ben accepts: Ana's app hears who accepted.
  const requestId = benFriends.json.incoming[0].id as string
  const accepted = await call(answer.POST, ben.id, `/api/friends/requests/${requestId}`, {
    method: "POST",
    body: { action: "accept" },
    params: { requestId },
  })
  expect(accepted.status).toBe(200)
  expect((await anaApp.live()).note).toMatchObject({ kind: "friend-accepted", from: { id: ben.id, name: "Ben Live" } })
  expect((await benApp.live()).note).toBeUndefined()

  // Ana invites her friend into her community: Ben's app hears who and where.
  const made = await call(communities.POST, ana.id, "/api/communities", { method: "POST", body: { name: "Live Crew" } })
  expect(made.status).toBe(201)
  const communityId = made.json.id as string
  const invited = await call(invites.POST, ana.id, `/api/communities/${communityId}/invites`, {
    method: "POST",
    body: { userId: ben.id },
    params: { id: communityId },
  })
  expect(invited.status).toBe(201)
  expect(await benApp.live()).toEqual({
    topics: ["communities"],
    note: {
      kind: "community-invite",
      from: { id: ana.id, name: "Ana Live", avatarColor: expect.any(String), avatarUrl: null },
      community: { id: communityId, name: "Live Crew" },
    },
  })
  expect((await anaApp.live()).note).toBeUndefined()

  // Closing the app's stream lets go of its listener.
  await benApp.cancel()
  await anaApp.cancel()
  expect(liveStreamCount(ben.id)).toBe(0)
  expect(liveStreamCount(ana.id)).toBe(0)
})
