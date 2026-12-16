import "server-only"

import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import { normalizeCommunityRole } from "@/lib/communities/rules"
import { friendshipBetween, personSelect, viewerMemberships } from "@/lib/friends"
import {
  personFriendsAsSeen,
  relationOf,
  type InviteTarget,
  type PersonCommunity,
  type PersonFriend,
  type PersonProfile,
} from "@/lib/friends-directory"
import { loadUserProgress, progressSnapshotFor } from "@/lib/progress-snapshot-server"
import { resolveShowcase, TROPHIES } from "@/lib/trophies"

/** Most of someone's friends their page lists. */
const FRIENDS_SHOWN = 200
const KNOWN_TROPHIES = new Set(TROPHIES.map((trophy) => trophy.id))

const communityCard = {
  id: true,
  name: true,
  imageUrl: true,
  color: true,
  approveMembers: true,
  _count: { select: { members: true } },
} as const

/**
 * Another profile's page. Who may open it: friends, people the viewer shares a community with,
 * and anyone with a friend request pending between the two (so you can see who is asking).
 * Everyone else gets 404 (a profile's existence isn't confirmed to strangers). A friend's
 * communities are listed with where the viewer stands in each; nobody else's are.
 */
export async function personProfile(viewerId: string, personId: string): Promise<PersonProfile> {
  if (!personId || personId.length > 128) throw new UserError("Profile not found.", 404)
  const [person, link, theirs, mine, awards] = await Promise.all([
    prisma.user.findUnique({
      where: { id: personId },
      select: { ...personSelect, coverPreset: true, coverUrl: true, bio: true, createdAt: true },
    }),
    friendshipBetween(viewerId, personId),
    prisma.communityMember.findMany({
      where: { userId: personId },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      select: { community: { select: communityCard } },
    }),
    prisma.communityMember.findMany({
      where: { userId: viewerId },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      select: { role: true, community: { select: communityCard } },
    }),
    prisma.trophyAward.findMany({
      where: { userId: personId },
      select: { trophyId: true, earnedAt: true, showcaseSlot: true },
    }),
  ])
  if (!person) throw new UserError("Profile not found.", 404)
  const relation = relationOf(viewerId, personId, link)
  const mineIds = new Set(mine.map((row) => row.community.id))
  const shared = theirs.filter((row) => mineIds.has(row.community.id)).map((row) => row.community.name)
  if (relation === "none" && shared.length === 0) throw new UserError("Profile not found.", 404)
  const friend = relation === "friend" || relation === "self"

  const [friendCount, friends, level] = await Promise.all([
    prisma.friendship.count({
      where: { status: "accepted", OR: [{ requesterId: personId }, { addresseeId: personId }] },
    }),
    friend ? theirFriends(viewerId, personId) : Promise.resolve(null),
    levelOf(personId),
  ])

  let communities: PersonCommunity[] | null = null
  if (friend) {
    const ids = theirs.map((row) => row.community.id)
    const [invites, requests] = await Promise.all([
      prisma.communityInvite.findMany({
        where: { userId: viewerId, communityId: { in: ids } },
        select: { id: true, communityId: true },
      }),
      prisma.communityJoinRequest.findMany({
        where: { userId: viewerId, communityId: { in: ids } },
        select: { communityId: true },
      }),
    ])
    communities = theirs.map(({ community }) => {
      const invite = invites.find((row) => row.communityId === community.id)
      const status: PersonCommunity["status"] = mineIds.has(community.id)
        ? "member"
        : invite
          ? "invited"
          : requests.some((row) => row.communityId === community.id)
            ? "requested"
            : "none"
      return {
        id: community.id,
        name: community.name,
        imageUrl: community.imageUrl,
        color: community.color,
        memberCount: community._count.members,
        approveMembers: community.approveMembers,
        status,
        inviteId: invite?.id ?? null,
      }
    })
  }

  // Communities the viewer could ask them into: as a friend any of theirs, otherwise those they organize.
  let inviteTargets: InviteTarget[] = []
  if (relation !== "self") {
    const theirIds = new Set(theirs.map((row) => row.community.id))
    const candidates = mine.filter(
      (row) => !theirIds.has(row.community.id) && (relation === "friend" || normalizeCommunityRole(row.role) === "organizer"),
    )
    if (candidates.length) {
      const [invited, asked] = await Promise.all([
        prisma.communityInvite.findMany({
          where: { userId: personId, communityId: { in: candidates.map((row) => row.community.id) } },
          select: { communityId: true },
        }),
        prisma.communityJoinRequest.findMany({
          where: { userId: personId, communityId: { in: candidates.map((row) => row.community.id) } },
          select: { communityId: true },
        }),
      ])
      inviteTargets = candidates
        .filter((row) => !asked.some((request) => request.communityId === row.community.id))
        .map(({ role, community }) => ({
          id: community.id,
          name: community.name,
          imageUrl: community.imageUrl,
          color: community.color,
          memberCount: community._count.members,
          invited: invited.some((invite) => invite.communityId === community.id),
          needsApproval: normalizeCommunityRole(role) !== "organizer" && community.approveMembers,
        }))
    }
  }

  const showcase = resolveShowcase(
    awards.map((award) => ({ ...award, earnedAt: award.earnedAt.toISOString() })),
  )
  return {
    person: {
      id: person.id,
      name: person.name,
      avatarColor: person.avatarColor,
      avatarUrl: person.avatarUrl,
      coverPreset: person.coverPreset,
      coverUrl: person.coverUrl,
      bio: person.bio,
      joinedAt: person.createdAt.toISOString(),
    },
    relation,
    requestId: link && link.status === "pending" ? link.id : null,
    friendsSince: link && link.status === "accepted" ? (link.respondedAt ?? link.createdAt).toISOString() : null,
    sharedCommunities: shared,
    communities,
    level,
    friendCount,
    friends,
    trophies: {
      earned: awards.filter((award) => KNOWN_TROPHIES.has(award.trophyId)).length,
      showcase: showcase.ids,
      pinned: showcase.pinned,
      won: awards
        .filter((award) => KNOWN_TROPHIES.has(award.trophyId))
        .map((award) => ({ id: award.trophyId, earnedAt: award.earnedAt.toISOString() })),
    },
    inviteTargets,
  }
}

/** Their friends, as the viewer stands with each. */
async function theirFriends(viewerId: string, personId: string): Promise<PersonFriend[]> {
  const [rows, viewerLinks, memberships] = await Promise.all([
    prisma.friendship.findMany({
      where: { status: "accepted", OR: [{ requesterId: personId }, { addresseeId: personId }] },
      orderBy: { createdAt: "desc" },
      take: FRIENDS_SHOWN,
      select: { requester: { select: personSelect }, addressee: { select: personSelect } },
    }),
    prisma.friendship.findMany({
      where: { OR: [{ requesterId: viewerId }, { addresseeId: viewerId }] },
      orderBy: [{ status: "asc" }, { createdAt: "asc" }], // "accepted" sorts before "pending"
      select: { id: true, requesterId: true, addresseeId: true, status: true },
    }),
    viewerMemberships(viewerId),
  ])
  const people = rows.map((row) => (row.requester.id === personId ? row.addressee : row.requester))
  const coMembers = new Set(memberships.map((row) => row.person.id))
  return personFriendsAsSeen(viewerId, people, viewerLinks, coMembers)
}

/** Their level today (null if their log can't be read). */
async function levelOf(personId: string): Promise<PersonProfile["level"]> {
  try {
    const progress = await loadUserProgress(personId)
    const { level } = progressSnapshotFor(progress, progress.currentDay)
    return { level: level.level, name: level.name }
  } catch (error) {
    console.error("[people] level", error)
    return null
  }
}
