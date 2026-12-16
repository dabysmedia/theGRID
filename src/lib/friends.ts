import "server-only"

import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import { ensureDefaultCommunity } from "@/lib/communities/scope"
import { normalizeSearchQuery, rankNameMatches } from "@/lib/communities/rules"
import {
  buildFriendsResponse,
  PEOPLE_SEARCH_LIMIT,
  relationOf,
  sharedGroups,
  type FriendsResponse,
  type FriendshipRow,
  type MembershipRow,
  type PersonSearchResult,
} from "@/lib/friends-directory"
import { announceFriendAccepted, announceFriendRequest, announceFriendsChanged } from "@/lib/realtime/social"

export const personSelect = { id: true, name: true, avatarColor: true, avatarUrl: true } as const
const friendshipSelect = {
  id: true,
  requesterId: true,
  addresseeId: true,
  status: true,
  createdAt: true,
  respondedAt: true,
  requester: { select: personSelect },
  addressee: { select: personSelect },
} as const

/** Most requests one profile may have waiting on others at once. */
const OUTGOING_MAX = 100

/** The one friendship row between two profiles (either direction), if any. */
export async function friendshipBetween(a: string, b: string) {
  return prisma.friendship.findFirst({
    where: {
      OR: [
        { requesterId: a, addresseeId: b },
        { requesterId: b, addresseeId: a },
      ],
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }], // "accepted" sorts before "pending"
    select: { id: true, requesterId: true, addresseeId: true, status: true, createdAt: true, respondedAt: true },
  })
}

export async function areFriends(a: string, b: string): Promise<boolean> {
  if (a === b) return false
  const row = await friendshipBetween(a, b)
  return row?.status === "accepted"
}

/** Ids of everyone the viewer is friends with. */
export async function friendIdsOf(viewerId: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { status: "accepted", OR: [{ requesterId: viewerId }, { addresseeId: viewerId }] },
    select: { requesterId: true, addresseeId: true },
  })
  return rows.map((row) => (row.requesterId === viewerId ? row.addresseeId : row.requesterId))
}

/** Every membership row of the viewer's communities (communities in listing order, members in join order). */
export async function viewerMemberships(viewerId: string): Promise<MembershipRow[]> {
  await ensureDefaultCommunity()
  const memberships = await prisma.communityMember.findMany({
    where: { userId: viewerId },
    orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    select: {
      community: {
        select: {
          id: true,
          name: true,
          members: { orderBy: [{ joinedAt: "asc" }, { id: "asc" }], select: { user: { select: personSelect } } },
        },
      },
    },
  })
  return memberships.flatMap(({ community }) =>
    community.members.map(({ user }) => ({ communityId: community.id, communityName: community.name, person: user })),
  )
}

/** The viewer's friends, requests both ways, and people from their communities to add. */
export async function friendsOverview(viewerId: string): Promise<FriendsResponse> {
  const [memberships, friendships] = await Promise.all([
    viewerMemberships(viewerId),
    prisma.friendship.findMany({
      where: { OR: [{ requesterId: viewerId }, { addresseeId: viewerId }] },
      orderBy: [{ status: "asc" }, { createdAt: "asc" }],
      select: friendshipSelect,
    }),
  ])
  return buildFriendsResponse(viewerId, memberships, friendships as FriendshipRow[])
}

/**
 * Asks `targetId` to be friends; it waits in their bell, and their open apps hear of it at once.
 * Asking someone who already asked you accepts their request instead. Asking again while yours
 * waits changes nothing.
 */
export async function sendFriendRequest(viewerId: string, rawTargetId: unknown): Promise<FriendsResponse> {
  if (typeof rawTargetId !== "string" || !rawTargetId || rawTargetId.length > 128)
    throw new UserError("Choose someone to add.", 400)
  const targetId = rawTargetId
  if (targetId === viewerId) throw new UserError("That's you.", 400)
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true } })
  if (!target) throw new UserError("That profile no longer exists.", 404)
  const existing = await friendshipBetween(viewerId, targetId)
  if (existing?.status === "accepted") throw new UserError("You're already friends.", 409)
  if (existing && existing.requesterId === targetId) {
    await prisma.friendship.update({
      where: { id: existing.id },
      data: { status: "accepted", respondedAt: new Date() },
    })
    await announceFriendAccepted(viewerId, targetId)
  } else if (!existing) {
    const waiting = await prisma.friendship.count({ where: { requesterId: viewerId, status: "pending" } })
    if (waiting >= OUTGOING_MAX) throw new UserError("Too many requests are waiting. Cancel some first.", 429)
    await prisma.friendship.create({ data: { requesterId: viewerId, addresseeId: targetId } })
    await announceFriendRequest(viewerId, targetId)
  }
  return friendsOverview(viewerId)
}

/** The asked profile accepts (they become friends) or declines (the request goes, unannounced). */
export async function answerFriendRequest(
  viewerId: string,
  requestId: string,
  action: unknown,
): Promise<FriendsResponse> {
  if (action !== "accept" && action !== "decline") throw new UserError("Choose accept or decline.", 400)
  const row = await prisma.friendship.findUnique({
    where: { id: requestId },
    select: { requesterId: true, addresseeId: true, status: true },
  })
  if (!row || row.addresseeId !== viewerId || row.status !== "pending")
    throw new UserError("Friend request not found.", 404)
  if (action === "accept") {
    await prisma.$transaction([
      prisma.friendship.update({ where: { id: requestId }, data: { status: "accepted", respondedAt: new Date() } }),
      // Both asked at once: one row is enough.
      prisma.friendship.deleteMany({ where: { requesterId: viewerId, addresseeId: row.requesterId } }),
    ])
    await announceFriendAccepted(viewerId, row.requesterId)
  } else {
    await prisma.friendship.delete({ where: { id: requestId } })
    await announceFriendsChanged([viewerId, row.requesterId])
  }
  return friendsOverview(viewerId)
}

/** The sender takes back a request that hasn't been answered. */
export async function cancelFriendRequest(viewerId: string, requestId: string): Promise<FriendsResponse> {
  const row = await prisma.friendship.findFirst({
    where: { id: requestId, requesterId: viewerId, status: "pending" },
    select: { addresseeId: true },
  })
  if (row) {
    await prisma.friendship.deleteMany({ where: { id: requestId, requesterId: viewerId, status: "pending" } })
    // It leaves their bell as it came: at once.
    await announceFriendsChanged([viewerId, row.addresseeId])
  }
  return friendsOverview(viewerId)
}

/** Ends a friendship (either friend may). */
export async function removeFriend(viewerId: string, otherId: string): Promise<FriendsResponse> {
  const { count } = await prisma.friendship.deleteMany({
    where: {
      status: "accepted",
      OR: [
        { requesterId: viewerId, addresseeId: otherId },
        { requesterId: otherId, addresseeId: viewerId },
      ],
    },
  })
  if (count > 0) await announceFriendsChanged([viewerId, otherId])
  return friendsOverview(viewerId)
}

/** People on theGRID matched by name, with where each stands with the viewer. */
export async function searchPeople(viewerId: string, rawQuery: unknown): Promise<PersonSearchResult[]> {
  const query = normalizeSearchQuery(rawQuery)
  if (!query) return []
  // SQLite LIKE is case-insensitive for ASCII; rankNameMatches re-checks and orders.
  const [rows, memberships] = await Promise.all([
    prisma.user.findMany({
      where: { name: { contains: query }, id: { not: viewerId } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: 100,
      select: personSelect,
    }),
    viewerMemberships(viewerId),
  ])
  const matches = rankNameMatches(rows, query, PEOPLE_SEARCH_LIMIT)
  const links = await prisma.friendship.findMany({
    where: {
      OR: [
        { requesterId: viewerId, addresseeId: { in: matches.map((m) => m.id) } },
        { addresseeId: viewerId, requesterId: { in: matches.map((m) => m.id) } },
      ],
    },
    select: { id: true, requesterId: true, addresseeId: true, status: true },
  })
  const groups = sharedGroups(viewerId, memberships)
  return matches.map((person) => {
    const link = links.find((row) => row.requesterId === person.id || row.addresseeId === person.id) ?? null
    const relation = relationOf(viewerId, person.id, link) as PersonSearchResult["relation"]
    return {
      ...person,
      groups: groups.get(person.id) ?? [],
      relation,
      requestId: link && link.status === "pending" ? link.id : null,
    }
  })
}
