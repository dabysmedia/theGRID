import { afterAll, expect, it } from "vitest"
import { NextRequest } from "next/server"

// Opt in with a freshly initialized scratch database:
//   DATABASE_PATH=/tmp/x.db npx prisma db push &&
//   SOCIAL_INTEGRATION=1 DATABASE_PATH=/tmp/x.db npx vitest run src/lib/__tests__/social.integration.test.ts
const enabled = process.env.SOCIAL_INTEGRATION === "1" && !!process.env.DATABASE_PATH
afterAll(async () => {
  if (enabled) await (await import("@/lib/prisma")).prisma.$disconnect()
})

it.skipIf(!enabled)(
  "friend requests, friends' profiles and communities, join requests and members inviting friends",
  async () => {
    const { prisma } = await import("@/lib/prisma")
    const { createUserSession, USER_SESSION_COOKIE } = await import("@/lib/user-session")
    const friends = await import("@/app/api/friends/route")
    const unfriend = await import("@/app/api/friends/[userId]/route")
    const requests = await import("@/app/api/friends/requests/route")
    const request = await import("@/app/api/friends/requests/[requestId]/route")
    const search = await import("@/app/api/friends/search/route")
    const people = await import("@/app/api/people/[id]/route")
    const communities = await import("@/app/api/communities/route")
    const detail = await import("@/app/api/communities/[id]/route")
    const invites = await import("@/app/api/communities/[id]/invites/route")
    const respond = await import("@/app/api/communities/invites/[inviteId]/route")
    const join = await import("@/app/api/communities/[id]/join/route")
    const answerJoin = await import("@/app/api/communities/join-requests/[requestId]/route")

    const cookies = new Map<string, string>()
    const cookieFor = async (id: string) => {
      if (!cookies.has(id)) cookies.set(id, USER_SESSION_COOKIE + "=" + (await createUserSession(id)).token)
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
    const ids = (list: { id: string }[]) => list.map((item) => item.id)
    const memberIds = async (as: string, id: string) =>
      ids((await call(detail.GET, as, "/x", { params: { id } })).json.members).sort()

    // Ana organizes the crew; Ben is in it. Zoe is on theGRID but in no community of theirs.
    const ana = await prisma.user.create({ data: { name: "Ana", timeZone: "UTC", createdAt: new Date("2026-01-01T00:00:00Z") } })
    const ben = await prisma.user.create({ data: { name: "Ben", timeZone: "UTC" } })
    expect((await call(communities.GET, ana.id, "/api/communities")).json.communities[0]).toMatchObject({
      id: "crew",
      role: "organizer",
      approveMembers: true,
    })
    const zoe = await prisma.user.create({ data: { name: "Zoe", timeZone: "UTC" } })
    // Zoe runs her own club.
    const club = (await call(communities.POST, zoe.id, "/api/communities", { method: "POST", body: { name: "Zoe Club" } })).json
    expect(club.approveMembers).toBe(true)

    // A stranger's profile isn't shown; a name search finds her.
    expect((await call(people.GET, ben.id, "/x", { params: { id: zoe.id } })).status).toBe(404)
    const found = await call(search.GET, ben.id, "/api/friends/search?q=zo")
    expect(found.json.people).toMatchObject([{ id: zoe.id, relation: "none", requestId: null }])
    expect((await call(search.GET, ben.id, "/api/friends/search?q=z")).json.people).toEqual([])

    // Ben asks Zoe: it waits in her list (and bell) until she answers.
    const asked = await call(requests.POST, ben.id, "/x", { method: "POST", body: { userId: zoe.id } })
    expect(asked.status).toBe(201)
    expect(ids(asked.json.outgoing.map((r: { person: { id: string } }) => r.person))).toEqual([zoe.id])
    expect(asked.json.friends).toEqual([])
    const zoeSide = (await call(friends.GET, zoe.id, "/api/friends")).json
    expect(zoeSide.incoming).toHaveLength(1)
    const requestId = zoeSide.incoming[0].id as string
    // A pending request lets each see the other's page, but not their communities.
    const pendingPage = await call(people.GET, zoe.id, "/x", { params: { id: ben.id } })
    expect(pendingPage.json).toMatchObject({ relation: "incoming", requestId, communities: null })
    expect((await call(requests.POST, ben.id, "/x", { method: "POST", body: { userId: ben.id } })).status).toBe(400)
    // Only Zoe can answer it; Ben can only take it back.
    expect((await call(request.POST, ben.id, "/x", { method: "POST", body: { action: "accept" }, params: { requestId } })).status).toBe(404)

    // Zoe accepts: they're friends without sharing a community.
    const accepted = await call(request.POST, zoe.id, "/x", { method: "POST", body: { action: "accept" }, params: { requestId } })
    expect(ids(accepted.json.friends)).toEqual([ben.id])
    expect(accepted.json.friends[0].groups).toEqual([])
    expect((await call(requests.POST, ben.id, "/x", { method: "POST", body: { userId: zoe.id } })).status).toBe(409)

    // Ben opens Zoe's page and sees her club, which he can ask to join.
    const page = (await call(people.GET, ben.id, "/x", { params: { id: zoe.id } })).json
    expect(page).toMatchObject({ relation: "friend", sharedCommunities: [] })
    expect(page.communities).toMatchObject([{ id: club.id, status: "none", approveMembers: true }])
    expect(page.inviteTargets).toMatchObject([{ id: "crew", invited: false, needsApproval: true }])
    // Laid out like a profile: her friends (Ben himself), her count, her case.
    expect(page.friendCount).toBe(1)
    expect(page.friends).toMatchObject([{ id: ben.id, relation: "self", canOpen: true }])
    expect(page.trophies).toMatchObject({ earned: 0, showcase: [], pinned: false, won: [] })
    expect(page.level === null || typeof page.level.level === "number").toBe(true)
    // Not friends: no friends list.
    const anaPage = (await call(people.GET, ana.id, "/x", { params: { id: ben.id } })).json
    expect(anaPage.friends ?? null).toBeNull()

    // Ana (not a friend of anyone in the club) can't ask to join it.
    expect((await call(join.POST, ana.id, "/x", { method: "POST", params: { id: club.id } })).status).toBe(404)
    // Ben asks: it waits for Zoe, the organizer, in her bell.
    expect((await call(join.POST, ben.id, "/x", { method: "POST", params: { id: club.id } })).json).toEqual({ status: "requested" })
    expect((await call(people.GET, ben.id, "/x", { params: { id: zoe.id } })).json.communities[0].status).toBe("requested")
    const zoeBell = (await call(communities.GET, zoe.id, "/api/communities")).json.joinRequests
    expect(zoeBell).toMatchObject([{ community: { id: club.id }, user: { id: ben.id }, invitedBy: null }])
    // A member who isn't an organizer can't answer it.
    expect(
      (await call(answerJoin.POST, ben.id, "/x", { method: "POST", body: { action: "approve" }, params: { requestId: zoeBell[0].id } })).status,
    ).toBe(404)
    const approved = await call(answerJoin.POST, zoe.id, "/x", {
      method: "POST",
      body: { action: "approve" },
      params: { requestId: zoeBell[0].id },
    })
    expect(approved.json.joinRequests).toEqual([])
    expect(await memberIds(zoe.id, club.id)).toEqual([ben.id, zoe.id].sort())

    // Ben (a member, not an organizer) invites his friend Ana... no: Ana isn't his friend yet.
    expect((await call(invites.POST, ben.id, "/x", { method: "POST", body: { userId: ana.id }, params: { id: club.id } })).status).toBe(403)
    // They become friends (Ana asks, Ben asking back accepts hers).
    await call(requests.POST, ana.id, "/x", { method: "POST", body: { userId: ben.id } })
    const mutual = await call(requests.POST, ben.id, "/x", { method: "POST", body: { userId: ana.id } })
    expect(ids(mutual.json.friends).sort()).toEqual([ana.id, zoe.id].sort())
    expect(mutual.json.incoming).toEqual([])
    expect(await prisma.friendship.count({ where: { OR: [{ requesterId: ana.id }, { addresseeId: ana.id }] } })).toBe(1)

    // Ben invites Ana into Zoe's club: Ana answers first...
    expect((await call(invites.POST, ben.id, "/x", { method: "POST", body: { userId: ana.id }, params: { id: club.id } })).status).toBe(201)
    const anaInvites = (await call(communities.GET, ana.id, "/api/communities")).json.invites
    expect(anaInvites).toMatchObject([{ community: { id: club.id }, invitedBy: "Ben", needsApproval: true }])
    await call(respond.POST, ana.id, "/x", { method: "POST", body: { action: "accept" }, params: { inviteId: anaInvites[0].id } })
    // ...then Zoe gets "Ben invited Ana, and Ana accepted".
    const second = (await call(communities.GET, zoe.id, "/api/communities")).json.joinRequests
    expect(second).toMatchObject([{ user: { id: ana.id }, invitedBy: "Ben" }])
    expect(await memberIds(zoe.id, club.id)).toEqual([ben.id, zoe.id].sort())
    await call(answerJoin.POST, zoe.id, "/x", { method: "POST", body: { action: "decline" }, params: { requestId: second[0].id } })
    expect(await memberIds(zoe.id, club.id)).toEqual([ben.id, zoe.id].sort())

    // Zoe turns approval off: a member's invite now lets them straight in.
    expect(
      (await call(detail.PATCH, zoe.id, "/x", { method: "PATCH", body: { approveMembers: false }, params: { id: club.id } })).json
        .approveMembers,
    ).toBe(false)
    await call(invites.POST, ben.id, "/x", { method: "POST", body: { userId: ana.id }, params: { id: club.id } })
    const again = (await call(communities.GET, ana.id, "/api/communities")).json.invites
    expect(again[0].needsApproval).toBe(false)
    await call(respond.POST, ana.id, "/x", { method: "POST", body: { action: "accept" }, params: { inviteId: again[0].id } })
    expect(await memberIds(zoe.id, club.id)).toEqual([ana.id, ben.id, zoe.id].sort())

    // An organizer's invite never needs approval, even with it on.
    const cy = await prisma.user.create({ data: { name: "Cy", timeZone: "UTC" } })
    await call(detail.PATCH, ana.id, "/x", { method: "PATCH", body: { approveMembers: true }, params: { id: "crew" } })
    await call(invites.POST, ana.id, "/x", { method: "POST", body: { userId: cy.id }, params: { id: "crew" } })
    const cyInvite = (await call(communities.GET, cy.id, "/api/communities")).json.invites
    expect(cyInvite).toMatchObject([{ needsApproval: false }])
    await call(respond.POST, cy.id, "/x", { method: "POST", body: { action: "accept" }, params: { inviteId: cyInvite[0].id } })
    expect(await memberIds(ana.id, "crew")).toContain(cy.id)

    // Turning approval off lets in whoever was waiting.
    const dee = await prisma.user.create({ data: { name: "Dee", timeZone: "UTC" } })
    await call(requests.POST, dee.id, "/x", { method: "POST", body: { userId: zoe.id } })
    const deeReq = (await call(friends.GET, zoe.id, "/api/friends")).json.incoming[0].id
    await call(request.POST, zoe.id, "/x", { method: "POST", body: { action: "accept" }, params: { requestId: deeReq } })
    await call(detail.PATCH, zoe.id, "/x", { method: "PATCH", body: { approveMembers: true }, params: { id: club.id } })
    expect((await call(join.POST, dee.id, "/x", { method: "POST", params: { id: club.id } })).json.status).toBe("requested")
    // Dee can take it back, and ask again.
    await call(join.DELETE, dee.id, "/x", { method: "DELETE", params: { id: club.id } })
    expect((await call(communities.GET, zoe.id, "/api/communities")).json.joinRequests).toEqual([])
    await call(join.POST, dee.id, "/x", { method: "POST", params: { id: club.id } })
    await call(detail.PATCH, zoe.id, "/x", { method: "PATCH", body: { approveMembers: false }, params: { id: club.id } })
    expect(await memberIds(zoe.id, club.id)).toContain(dee.id)

    // Unfriending ends it both ways, and the page closes again for strangers.
    const ended = await call(unfriend.DELETE, zoe.id, "/x", { method: "DELETE", params: { userId: dee.id } })
    expect(ids(ended.json.friends)).not.toContain(dee.id)
    // (Dee still shares the club with Zoe, so her page stays open, without her communities.)
    expect((await call(people.GET, zoe.id, "/x", { params: { id: dee.id } })).json).toMatchObject({
      relation: "none",
      communities: null,
      sharedCommunities: ["Zoe Club"],
    })

    // Declining a friend request just removes it; cancelling one too.
    await call(requests.POST, cy.id, "/x", { method: "POST", body: { userId: zoe.id } })
    const cyReq = (await call(friends.GET, zoe.id, "/api/friends")).json.incoming[0].id
    await call(request.POST, zoe.id, "/x", { method: "POST", body: { action: "decline" }, params: { requestId: cyReq } })
    expect((await call(friends.GET, cy.id, "/api/friends")).json.outgoing).toEqual([])
    await call(requests.POST, cy.id, "/x", { method: "POST", body: { userId: zoe.id } })
    const cyReq2 = (await call(friends.GET, cy.id, "/api/friends")).json.outgoing[0].id
    await call(request.DELETE, cy.id, "/x", { method: "DELETE", params: { requestId: cyReq2 } })
    expect((await call(friends.GET, zoe.id, "/api/friends")).json.incoming).toEqual([])
  },
  60_000,
)
