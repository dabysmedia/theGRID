import { describe, expect, it } from "vitest"
import { inviteNeedsApproval } from "@/lib/communities/rules"
import { buildFriendsResponse, personFriendsAsSeen, relationOf, type FriendshipRow } from "@/lib/friends-directory"

const person = (id: string, name = id.toUpperCase()) => ({ id, name, avatarColor: "#22c55e", avatarUrl: null })
const row = (communityId: string, communityName: string, id: string, name?: string) => ({
  communityId,
  communityName,
  person: person(id, name),
})
const link = (
  id: string,
  from: string,
  to: string,
  status: "pending" | "accepted",
  at: string,
): FriendshipRow => ({
  id,
  requesterId: from,
  addresseeId: to,
  status,
  createdAt: new Date(at),
  respondedAt: status === "accepted" ? new Date(at) : null,
  requester: person(from),
  addressee: person(to),
})

describe("relationOf", () => {
  it("tells friends, both directions of a request, strangers and yourself apart", () => {
    expect(relationOf("me", "me", null)).toBe("self")
    expect(relationOf("me", "ana", null)).toBe("none")
    expect(relationOf("me", "ana", { requesterId: "ana", status: "accepted" })).toBe("friend")
    expect(relationOf("me", "ana", { requesterId: "me", status: "pending" })).toBe("outgoing")
    expect(relationOf("me", "ana", { requesterId: "ana", status: "pending" })).toBe("incoming")
  })
})

describe("buildFriendsResponse", () => {
  const memberships = [
    row("crew", "Crew", "me"),
    row("crew", "Crew", "ana", "Ana"),
    row("crew", "Crew", "ben", "Ben"),
    row("crew", "Crew", "cy", "Cy"),
    row("crew", "Crew", "dee", "Dee"),
    row("gym", "Iron Temple", "me"),
    row("gym", "Iron Temple", "ben", "Ben"),
  ]

  it("splits friends, requests each way and suggestions, newest first", () => {
    const result = buildFriendsResponse("me", memberships, [
      link("1", "me", "ana", "accepted", "2026-12-01T00:00:00Z"),
      link("2", "zed", "me", "accepted", "2026-12-05T00:00:00Z"), // a friend outside every community
      link("3", "cy", "me", "pending", "2026-12-06T00:00:00Z"),
      link("4", "me", "ben", "pending", "2026-12-07T00:00:00Z"),
    ])
    expect(result.friends.map((p) => p.id)).toEqual(["zed", "ana"])
    expect(result.friends[0].groups).toEqual([])
    expect(result.friends[1]).toMatchObject({ groups: ["Crew"], since: "2026-12-01T00:00:00.000Z" })
    expect(result.incoming.map((r) => [r.id, r.person.id])).toEqual([["3", "cy"]])
    expect(result.outgoing.map((r) => [r.id, r.person.id])).toEqual([["4", "ben"]])
    expect(result.outgoing[0].person.groups).toEqual(["Crew", "Iron Temple"])
    // Only people with nothing between them are suggested.
    expect(result.suggestions.map((p) => p.id)).toEqual(["dee"])
  })

  it("gives each community up to three faces, never the viewer's", () => {
    const result = buildFriendsResponse("me", [...memberships, row("solo", "Solo", "me")], [])
    expect(result.faces.crew.map((p) => p.id)).toEqual(["ana", "ben", "cy"])
    expect(result.faces.gym.map((p) => p.id)).toEqual(["ben"])
    expect(result.faces.solo).toEqual([])
  })
})

describe("personFriendsAsSeen", () => {
  const person = (id: string, name: string) => ({ id, name, avatarColor: "#123456", avatarUrl: null })
  it("marks where the viewer stands with each of someone's friends, and whom they may open", () => {
    const result = personFriendsAsSeen(
      "me",
      [person("zed", "Zed"), person("me", "Me"), person("ana", "Ana"), person("cy", "Cy"), person("dee", "Dee")],
      [
        { id: "1", requesterId: "me", addresseeId: "ana", status: "accepted" },
        { id: "2", requesterId: "cy", addresseeId: "me", status: "pending" },
      ],
      new Set(["dee"]),
    )
    expect(result.map((p) => [p.id, p.relation, p.requestId, p.canOpen])).toEqual([
      ["ana", "friend", null, true],
      ["cy", "incoming", "2", true],
      ["dee", "none", null, true], // shares a community with the viewer
      ["me", "self", null, true],
      ["zed", "none", null, false], // a stranger: add them, but no page
    ])
  })
})

describe("inviteNeedsApproval", () => {
  it("asks organizers only for a member's invite into a community that approves members", () => {
    expect(inviteNeedsApproval("organizer", true)).toBe(false)
    expect(inviteNeedsApproval("member", true)).toBe(true)
    expect(inviteNeedsApproval(null, true)).toBe(true)
    expect(inviteNeedsApproval("member", false)).toBe(false)
  })
})
