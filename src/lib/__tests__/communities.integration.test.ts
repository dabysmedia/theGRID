import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { localCalendarDayKey } from "@/lib/steps-day"

// Opt in with a freshly initialized scratch database, as for garmin.integration:
//   DATABASE_PATH=/tmp/x.db npx prisma db push && COMMUNITIES_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run …
const enabled = process.env.COMMUNITIES_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "migrates everyone into the crew, scopes every crew surface to a community, and leaving revokes both ways",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")
    const communities = await import("@/app/api/communities/route")
    const active = await import("@/app/api/communities/active/route")
    const detail = await import("@/app/api/communities/[id]/route")
    const invites = await import("@/app/api/communities/[id]/invites/route")
    const respond = await import("@/app/api/communities/invites/[inviteId]/route")
    const members = await import("@/app/api/communities/[id]/members/[userId]/route")
    const users = await import("@/app/api/users/route")
    const { GET: getCommunity } = await import("@/app/api/community/route")
    const { GET: getToday } = await import("@/app/api/community/today/route")
    const { GET: getMemberMonth } = await import("@/app/api/community/member-month/route")
    const { GET: getJournal } = await import("@/app/api/journal/route")
    const image = await import("@/app/api/communities/[id]/image/route")
    const uploads = await import("@/app/api/uploads/[...path]/route")

    const cookies = new Map<string, string>()
    const cookieFor = async (id: string) => {
      if (!cookies.has(id))
        cookies.set(id, USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token)
      return cookies.get(id)!
    }
    const call = async (
      handler: (req: NextRequest, ctx: never) => Promise<Response>,
      as: string,
      path: string,
      init: { method?: string; body?: unknown; params?: Record<string, string> } = {},
    ) => {
      const req = new NextRequest(new URL(path, "http://0.0.0.0:8080"), {
        method: init.method ?? "GET",
        headers: { cookie: await cookieFor(as), "Content-Type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      })
      const res = await handler(req, { params: Promise.resolve(init.params ?? {}) } as never)
      return { status: res.status, json: await res.json() }
    }
    const month = localCalendarDayKey(new Date(), "UTC").slice(0, 7)
    const ids = (payload: { members: { id: string }[] }) => payload.members.map((m) => m.id).sort()

    // Three profiles from before communities existed.
    const ana = await prisma.user.create({
      data: { name: "Ana", timeZone: "UTC", createdAt: new Date("2026-01-01T00:00:00Z") },
    })
    const ben = await prisma.user.create({ data: { name: "Ben", timeZone: "UTC" } })
    const cy = await prisma.user.create({ data: { name: "Cy", timeZone: "UTC" } })
    await prisma.journalEntry.create({
      data: { userId: cy.id, date: new Date(), content: "cy-private-note", images: "[]", attachedStats: "[]" },
    })

    // First request after the deploy: everyone lands in the crew, oldest profile organizes,
    // and the crew looks exactly as before.
    const first = await call(communities.GET, ben.id, "/api/communities")
    expect(first.status).toBe(200)
    expect(first.json.activeCommunityId).toBe("crew")
    expect(first.json.communities).toMatchObject([
      { id: "crew", isDefault: true, autoJoin: true, role: "member", memberCount: 3 },
    ])
    const anaRole = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: "crew", userId: ana.id } },
    })
    expect(anaRole?.role).toBe("organizer")
    expect(anaRole?.joinedAt.toISOString()).toBe(ana.createdAt.toISOString())
    expect(ids((await call(getCommunity, ben.id, "/api/community?month=" + month)).json)).toEqual(
      [ana.id, ben.id, cy.id].sort(),
    )

    // A new profile joins the crew automatically, as every profile always has.
    const created = await users.POST(
      new NextRequest(new URL("/api/users", "http://0.0.0.0:8080"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Dee", pin: "1234" }),
      }),
    )
    const dee = (await created.json()) as { id: string }
    expect(
      await prisma.communityMember.count({ where: { communityId: "crew", userId: dee.id } }),
    ).toBe(1)

    // Ben starts a gym community and invites Cy by name; Cy isn't visible there until accepting.
    const gym = await call(communities.POST, ben.id, "/api/communities", {
      method: "POST",
      body: { name: "  Iron   Temple " },
    })
    expect(gym.status).toBe(201)
    expect(gym.json).toMatchObject({ name: "Iron Temple", role: "organizer", memberCount: 1 })
    const gymId = gym.json.id as string

    // Organizer-only image upload, served publicly like avatars.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
      "base64",
    )
    const upload = async (as: string) => {
      const form = new FormData()
      form.set("file", new File([png], "x.png", { type: "image/png" }))
      const res = await image.POST(
        new NextRequest(new URL(`/api/communities/${gymId}/image`, "http://0.0.0.0:8080"), {
          method: "POST",
          headers: { cookie: await cookieFor(as) },
          body: form,
        }),
        { params: Promise.resolve({ id: gymId }) },
      )
      return { status: res.status, json: await res.json() }
    }
    const serve = async (url: string) =>
      (
        await uploads.GET(new NextRequest(new URL(url, "http://0.0.0.0:8080")), {
          params: Promise.resolve({ path: url.split("/").slice(2) }),
        })
      ).status
    expect((await upload(cy.id)).status).toBe(404)
    const uploaded = await upload(ben.id)
    expect(uploaded.status).toBe(201)
    const imageUrl = uploaded.json.imageUrl as string
    expect(imageUrl).toMatch(/^\/uploads\/communities\/.+\.png$/)
    expect(await serve(imageUrl)).toBe(200)
    const search = await call(invites.GET, ben.id, `/api/communities/${gymId}/invites?q=c`, {
      params: { id: gymId },
    })
    expect(search.json.candidates).toEqual([]) // one letter is too short
    const found = await call(invites.GET, ben.id, `/api/communities/${gymId}/invites?q=cy`, {
      params: { id: gymId },
    })
    expect(found.json.candidates.map((c: { id: string }) => c.id)).toEqual([cy.id])
    // Only organizers invite.
    expect((await call(invites.GET, cy.id, `/api/communities/${gymId}/invites?q=be`, { params: { id: gymId } })).status).toBe(404)

    const invited = await call(invites.POST, ben.id, `/api/communities/${gymId}/invites`, {
      method: "POST",
      body: { userId: cy.id },
      params: { id: gymId },
    })
    expect(invited.status).toBe(201)
    expect(invited.json.pendingInvites).toHaveLength(1)
    // Not a member yet: Cy can't open the gym, and the gym's board doesn't show Cy.
    expect((await call(detail.GET, cy.id, `/api/communities/${gymId}`, { params: { id: gymId } })).status).toBe(404)
    expect(
      (await call(getCommunity, cy.id, `/api/community?month=${month}&community=${gymId}`)).status,
    ).toBe(404)
    expect(ids((await call(getCommunity, ben.id, `/api/community?month=${month}&community=${gymId}`)).json)).toEqual([ben.id])

    const cyInvites = await call(communities.GET, cy.id, "/api/communities")
    expect(cyInvites.json.invites).toMatchObject([{ community: { id: gymId, name: "Iron Temple" }, invitedBy: "Ben" }])
    const accepted = await call(respond.POST, cy.id, "/api/communities/invites/x", {
      method: "POST",
      body: { action: "accept" },
      params: { inviteId: cyInvites.json.invites[0].id },
    })
    expect(accepted.status).toBe(200)
    expect(accepted.json.invites).toEqual([])
    expect(accepted.json.communities.map((c: { id: string }) => c.id)).toEqual(["crew", gymId])

    // Switching Ben's hub to the gym scopes the month, today's board, member months and journal.
    const switched = await call(active.PUT, ben.id, "/api/communities/active", {
      method: "PUT",
      body: { communityId: gymId },
    })
    expect(switched.json.activeCommunityId).toBe(gymId)
    expect(ids((await call(getCommunity, ben.id, "/api/community?month=" + month)).json)).toEqual(
      [ben.id, cy.id].sort(),
    )
    const today = await call(getToday, ben.id, "/api/community/today")
    expect(today.status).toBe(200)
    expect(
      (await call(getMemberMonth, ben.id, `/api/community/member-month?userId=${ana.id}&month=${month}`)).status,
    ).toBe(404)
    expect(
      (await call(getMemberMonth, ben.id, `/api/community/member-month?userId=${cy.id}&month=${month}`)).status,
    ).toBe(200)
    const journal = await call(getJournal, ben.id, "/api/journal")
    expect(JSON.stringify(journal.json)).toContain("cy-private-note")

    // Cy leaves the gym: gone from Ben's gym board and Ben gone from Cy's, at once.
    const left = await call(members.DELETE, cy.id, `/api/communities/${gymId}/members/${cy.id}`, {
      method: "DELETE",
      params: { id: gymId, userId: cy.id },
    })
    expect(left.status).toBe(200)
    expect(ids((await call(getCommunity, ben.id, "/api/community?month=" + month)).json)).toEqual([ben.id])
    expect(
      (await call(getMemberMonth, ben.id, `/api/community/member-month?userId=${cy.id}&month=${month}`)).status,
    ).toBe(404)
    expect(
      (await call(getCommunity, cy.id, `/api/community?month=${month}&community=${gymId}`)).status,
    ).toBe(404)
    expect(JSON.stringify((await call(getJournal, ben.id, "/api/journal")).json)).not.toContain("cy-private-note")
    // They still share the crew.
    expect(ids((await call(getCommunity, cy.id, "/api/community?month=" + month)).json)).toContain(ben.id)

    // Leaving the crew too: Cy is in no community and sees only themself; the crew no longer shows Cy.
    await call(members.DELETE, cy.id, `/api/communities/crew/members/${cy.id}`, {
      method: "DELETE",
      params: { id: "crew", userId: cy.id },
    })
    expect(ids((await call(getCommunity, cy.id, "/api/community?month=" + month)).json)).toEqual([cy.id])
    expect(ids((await call(getCommunity, ana.id, "/api/community?month=" + month)).json)).not.toContain(cy.id)
    // And is never put back by the crew's one-time migration.
    await call(communities.GET, ana.id, "/api/communities")
    expect(await prisma.communityMember.count({ where: { userId: cy.id } })).toBe(0)

    // The last organizer leaving hands over to the longest-standing member; the crew can't be deleted.
    await call(members.DELETE, ana.id, `/api/communities/crew/members/${ana.id}`, {
      method: "DELETE",
      params: { id: "crew", userId: ana.id },
    })
    const crewNow = await prisma.communityMember.findMany({ where: { communityId: "crew" } })
    expect(crewNow.find((m) => m.userId === ben.id)?.role).toBe("organizer")
    expect((await call(detail.DELETE, ben.id, "/api/communities/crew", { method: "DELETE", params: { id: "crew" } })).status).toBe(400)

    // A member who isn't an organizer can't rename or remove anyone.
    expect(
      (await call(detail.PATCH, dee.id, "/api/communities/crew", { method: "PATCH", body: { name: "Mine" }, params: { id: "crew" } })).status,
    ).toBe(403)
    expect(
      (await call(members.DELETE, dee.id, `/api/communities/crew/members/${ben.id}`, { method: "DELETE", params: { id: "crew", userId: ben.id } })).status,
    ).toBe(403)

    // The gym's last member leaving deletes it.
    await call(members.DELETE, ben.id, `/api/communities/${gymId}/members/${ben.id}`, {
      method: "DELETE",
      params: { id: gymId, userId: ben.id },
    })
    expect(await prisma.community.findUnique({ where: { id: gymId } })).toBeNull()
    // ...and its image file with it.
    expect(await serve(imageUrl)).toBe(404)
  },
  60_000,
)
