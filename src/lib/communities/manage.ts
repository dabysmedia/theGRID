import "server-only"

import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import {
  COMMUNITY_COLORS,
  COMMUNITY_PENDING_INVITES_MAX,
  COMMUNITY_SEARCH_LIMIT,
  DEFAULT_COMMUNITY_ID,
  inviteNeedsApproval,
  isCommunityColor,
  normalizeCommunityName,
  normalizeCommunityRole,
  organizerAfterLeaving,
  pickActiveCommunity,
  rankNameMatches,
  wouldRemoveLastOrganizer,
} from "@/lib/communities/rules"
import { ensureDefaultCommunity } from "@/lib/communities/scope"
import { areFriends } from "@/lib/friends"
import {
  announceCommunityChanged,
  announceCommunityInvite,
  announceJoinApproved,
  announceJoinRequest,
} from "@/lib/realtime/social"
import type {
  CommunitiesResponse,
  CommunityDetail,
  CommunityInviteCandidate,
  CommunityJoinRequestEntry,
  CommunityRole,
  CommunitySummary,
} from "@/lib/communities/types"

const personSelect = { id: true, name: true, avatarColor: true, avatarUrl: true } as const

const communitySelect = {
  id: true,
  name: true,
  imageUrl: true,
  color: true,
  autoJoin: true,
  approveMembers: true,
  _count: { select: { members: true } },
} as const

type CommunityRow = {
  id: string
  name: string
  imageUrl: string | null
  color: string
  autoJoin: boolean
  approveMembers: boolean
  _count: { members: number }
}

function summary(community: CommunityRow, role: string, joinedAt: Date): CommunitySummary {
  return {
    id: community.id,
    name: community.name,
    imageUrl: community.imageUrl,
    color: community.color,
    isDefault: community.id === DEFAULT_COMMUNITY_ID,
    autoJoin: community.autoJoin,
    approveMembers: community.approveMembers,
    role: normalizeCommunityRole(role),
    memberCount: community._count.members,
    joinedAt: joinedAt.toISOString(),
  }
}

/** The viewer's membership in `communityId`, or 404 (never confirm a community you are not in). */
async function membership(viewerId: string, communityId: string) {
  const row = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId: viewerId } },
    select: { role: true, joinedAt: true },
  })
  if (!row) throw new UserError("Community not found.", 404)
  return { role: normalizeCommunityRole(row.role), joinedAt: row.joinedAt }
}

export async function requireOrganizer(viewerId: string, communityId: string) {
  const row = await membership(viewerId, communityId)
  if (row.role !== "organizer")
    throw new UserError("Only an organizer can change this community.", 403)
  return row
}

/** The viewer's communities, the one the hub shows, and invites waiting for them. */
export async function listCommunities(viewerId: string): Promise<CommunitiesResponse> {
  await ensureDefaultCommunity()
  const [viewer, memberships, invites, joinRequests] = await Promise.all([
    prisma.user.findUnique({ where: { id: viewerId }, select: { activeCommunityId: true } }),
    prisma.communityMember.findMany({
      where: { userId: viewerId },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      select: { role: true, joinedAt: true, community: { select: communitySelect } },
    }),
    prisma.communityInvite.findMany({
      where: { userId: viewerId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        createdAt: true,
        invitedById: true,
        invitedBy: { select: { name: true } },
        community: { select: communitySelect },
      },
    }),
    prisma.communityJoinRequest.findMany({
      where: { community: { members: { some: { userId: viewerId, role: "organizer" } } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: joinRequestSelect,
    }),
  ])
  const inviterRoles = await rolesOf(invites.map((invite) => ({ communityId: invite.community.id, userId: invite.invitedById })))
  return {
    activeCommunityId: pickActiveCommunity(
      memberships.map((row) => row.community.id),
      viewer?.activeCommunityId,
    ),
    communities: memberships.map((row) => summary(row.community, row.role, row.joinedAt)),
    invites: invites.map((invite) => ({
      id: invite.id,
      community: {
        id: invite.community.id,
        name: invite.community.name,
        imageUrl: invite.community.imageUrl,
        color: invite.community.color,
        memberCount: invite.community._count.members,
      },
      invitedBy: invite.invitedBy?.name ?? null,
      needsApproval: inviteNeedsApproval(
        inviterRoles.get(invite.community.id + ":" + invite.invitedById) ?? null,
        invite.community.approveMembers,
      ),
      createdAt: invite.createdAt.toISOString(),
    })),
    joinRequests: joinRequests.map(joinRequestEntry),
  }
}

const joinRequestSelect = {
  id: true,
  createdAt: true,
  user: { select: personSelect },
  invitedBy: { select: { name: true } },
  community: { select: { id: true, name: true, imageUrl: true, color: true } },
} as const

function joinRequestEntry(row: {
  id: string
  createdAt: Date
  user: { id: string; name: string; avatarColor: string; avatarUrl: string | null }
  invitedBy: { name: string } | null
  community: { id: string; name: string; imageUrl: string | null; color: string }
}): CommunityJoinRequestEntry {
  return {
    id: row.id,
    community: row.community,
    user: row.user,
    invitedBy: row.invitedBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

/** Each (community, user) pair's current role, keyed "communityId:userId". */
async function rolesOf(pairs: { communityId: string; userId: string | null }[]) {
  const wanted = pairs.filter((pair): pair is { communityId: string; userId: string } => pair.userId != null)
  const roles = new Map<string, CommunityRole>()
  if (!wanted.length) return roles
  const rows = await prisma.communityMember.findMany({
    where: { OR: wanted.map(({ communityId, userId }) => ({ communityId, userId })) },
    select: { communityId: true, userId: true, role: true },
  })
  for (const row of rows) roles.set(row.communityId + ":" + row.userId, normalizeCommunityRole(row.role))
  return roles
}

/** A community's page. Members only; pending invites are listed for organizers. */
export async function communityDetail(viewerId: string, communityId: string): Promise<CommunityDetail> {
  const own = await membership(viewerId, communityId)
  const community = await prisma.community.findUnique({
    where: { id: communityId },
    select: {
      ...communitySelect,
      members: {
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
        select: { role: true, joinedAt: true, user: { select: personSelect } },
      },
      invites: {
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: { id: true, createdAt: true, user: { select: personSelect } },
      },
      joinRequests: {
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        select: joinRequestSelect,
      },
    },
  })
  if (!community) throw new UserError("Community not found.", 404)
  return {
    ...summary(community, own.role, own.joinedAt),
    members: community.members.map((row) => ({
      ...row.user,
      role: normalizeCommunityRole(row.role),
      joinedAt: row.joinedAt.toISOString(),
    })),
    pendingInvites:
      own.role === "organizer"
        ? community.invites.map((invite) => ({
            id: invite.id,
            user: invite.user,
            createdAt: invite.createdAt.toISOString(),
          }))
        : [],
    joinRequests: own.role === "organizer" ? community.joinRequests.map(joinRequestEntry) : [],
  }
}

/** Creates a community with the viewer as its organizer. */
export async function createCommunity(viewerId: string, rawName: unknown): Promise<CommunitySummary> {
  const name = normalizeCommunityName(rawName)
  if (!name) throw new UserError("Give the community a name (up to 40 characters).", 400)
  const count = await prisma.communityMember.count({ where: { userId: viewerId } })
  const created = await prisma.community.create({
    data: {
      name,
      color: COMMUNITY_COLORS[count % COMMUNITY_COLORS.length],
      members: { create: { userId: viewerId, role: "organizer" } },
    },
    select: { ...communitySelect, members: { select: { joinedAt: true } } },
  })
  return summary(created, "organizer", created.members[0]?.joinedAt ?? new Date())
}

/** Organizer edits: name, tile colour, whether new profiles join automatically, and approving who joins. */
export async function updateCommunity(
  viewerId: string,
  communityId: string,
  body: { name?: unknown; color?: unknown; autoJoin?: unknown; approveMembers?: unknown },
): Promise<CommunityDetail> {
  await requireOrganizer(viewerId, communityId)
  const data: { name?: string; color?: string; autoJoin?: boolean; approveMembers?: boolean } = {}
  if (body.name !== undefined) {
    const name = normalizeCommunityName(body.name)
    if (!name) throw new UserError("Give the community a name (up to 40 characters).", 400)
    data.name = name
  }
  if (body.color !== undefined) {
    if (!isCommunityColor(body.color)) throw new UserError("Choose one of the listed colours.", 400)
    data.color = body.color
  }
  if (body.autoJoin !== undefined) {
    if (typeof body.autoJoin !== "boolean") throw new UserError("autoJoin must be true or false.", 400)
    data.autoJoin = body.autoJoin
  }
  if (body.approveMembers !== undefined) {
    if (typeof body.approveMembers !== "boolean") throw new UserError("approveMembers must be true or false.", 400)
    data.approveMembers = body.approveMembers
  }
  if (Object.keys(data).length) await prisma.community.update({ where: { id: communityId }, data })
  // Approval turned off: whoever was waiting is let in.
  if (data.approveMembers === false) {
    const waiting = await prisma.communityJoinRequest.findMany({ where: { communityId }, select: { id: true } })
    for (const { id } of waiting) await admitJoinRequest(id)
  }
  return communityDetail(viewerId, communityId)
}

/** Deletes a community (organizer). The default crew can be left but not deleted. */
export async function deleteCommunity(viewerId: string, communityId: string): Promise<string | null> {
  await requireOrganizer(viewerId, communityId)
  if (communityId === DEFAULT_COMMUNITY_ID)
    throw new UserError("The original crew can't be deleted. Members can leave it.", 400)
  const { imageUrl } = await prisma.community.delete({
    where: { id: communityId },
    select: { imageUrl: true },
  })
  return imageUrl
}

/**
 * Takes `userId` out of the community: the viewer leaving (anyone may), or an organizer
 * removing a member. Visibility ends at once both ways, because every crew surface reads
 * membership on each request. If the last organizer leaves, the longest-standing member
 * takes over; a community left empty is deleted (except the default crew).
 * Returns the image URL of a deleted community, for the caller to remove the file.
 */
export async function removeMember(
  viewerId: string,
  communityId: string,
  userId: string,
): Promise<{ deletedImageUrl: string | null }> {
  const own = await membership(viewerId, communityId)
  if (userId !== viewerId && own.role !== "organizer")
    throw new UserError("Only an organizer can remove members.", 403)
  return prisma.$transaction(async (tx) => {
    const roster = await tx.communityMember.findMany({
      where: { communityId },
      select: { userId: true, role: true, joinedAt: true },
    })
    if (!roster.some((row) => row.userId === userId))
      throw new UserError("That person is not in this community.", 404)
    const successor = organizerAfterLeaving(roster, userId)
    await tx.communityMember.delete({
      where: { communityId_userId: { communityId, userId } },
    })
    // Their picked community no longer applies; the hub falls back to their oldest one.
    await tx.user.updateMany({
      where: { id: userId, activeCommunityId: communityId },
      data: { activeCommunityId: null },
    })
    if (successor) {
      await tx.communityMember.update({
        where: { communityId_userId: { communityId, userId: successor } },
        data: { role: "organizer" },
      })
    }
    if (roster.length === 1 && communityId !== DEFAULT_COMMUNITY_ID) {
      const { imageUrl } = await tx.community.delete({
        where: { id: communityId },
        select: { imageUrl: true },
      })
      return { deletedImageUrl: imageUrl }
    }
    return { deletedImageUrl: null }
  })
}

/** Organizer makes someone an organizer, or a member again (never leaving none). */
export async function setMemberRole(
  viewerId: string,
  communityId: string,
  userId: string,
  rawRole: unknown,
): Promise<CommunityDetail> {
  await requireOrganizer(viewerId, communityId)
  if (rawRole !== "organizer" && rawRole !== "member")
    throw new UserError("Role must be organizer or member.", 400)
  const role: CommunityRole = rawRole
  const roster = await prisma.communityMember.findMany({
    where: { communityId },
    select: { userId: true, role: true, joinedAt: true },
  })
  if (!roster.some((row) => row.userId === userId))
    throw new UserError("That person is not in this community.", 404)
  if (wouldRemoveLastOrganizer(roster, userId, role))
    throw new UserError("Make someone else an organizer first.", 400)
  await prisma.communityMember.update({
    where: { communityId_userId: { communityId, userId } },
    data: { role },
  })
  return communityDetail(viewerId, communityId)
}

/** Which community the hub shows for the viewer. They must be a member. */
export async function setActiveCommunity(viewerId: string, communityId: unknown): Promise<CommunitiesResponse> {
  if (typeof communityId !== "string" || !communityId)
    throw new UserError("Choose a community.", 400)
  await membership(viewerId, communityId)
  await prisma.user.update({ where: { id: viewerId }, data: { activeCommunityId: communityId } })
  return listCommunities(viewerId)
}

/**
 * Profiles an organizer can invite, matched by name. People already in the community are
 * left out; people already invited come back marked, so the organizer sees why.
 */
export async function searchInviteCandidates(
  viewerId: string,
  communityId: string,
  query: string,
): Promise<CommunityInviteCandidate[]> {
  await requireOrganizer(viewerId, communityId)
  // SQLite LIKE is case-insensitive for ASCII; rankNameMatches re-checks and orders.
  const rows = await prisma.user.findMany({
    where: {
      name: { contains: query },
      communityMemberships: { none: { communityId } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 100,
    select: {
      ...personSelect,
      createdAt: true,
      communityInvites: { where: { communityId }, select: { id: true } },
    },
  })
  return rankNameMatches(rows, query, COMMUNITY_SEARCH_LIMIT).map((row) => ({
    id: row.id,
    name: row.name,
    avatarColor: row.avatarColor,
    avatarUrl: row.avatarUrl,
    since: row.createdAt.toISOString().slice(0, 7),
    invited: row.communityInvites.length > 0,
  }))
}

/**
 * Invites a profile; joining only happens when they accept. An organizer may invite anyone; a
 * member may invite their friends (once accepted, an organizer approves them when approval is on).
 * Someone who already asked to join is let in by an organizer's invite, and told to wait otherwise.
 */
export async function inviteToCommunity(
  viewerId: string,
  communityId: string,
  userId: unknown,
): Promise<CommunityDetail> {
  const own = await membership(viewerId, communityId)
  if (typeof userId !== "string" || !userId) throw new UserError("Choose someone to invite.", 400)
  if (own.role !== "organizer" && !(await areFriends(viewerId, userId)))
    throw new UserError("You can invite your friends. Organizers can invite anyone.", 403)
  const [target, member, invited, asked, pending] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: { id: true },
    }),
    prisma.communityInvite.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: { id: true },
    }),
    prisma.communityJoinRequest.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: { id: true },
    }),
    prisma.communityInvite.count({ where: { communityId } }),
  ])
  if (!target) throw new UserError("That profile no longer exists.", 404)
  if (member) throw new UserError("They're already in this community.", 409)
  if (asked) {
    if (own.role !== "organizer") throw new UserError("They've asked to join already. An organizer will answer.", 409)
    await admitJoinRequest(asked.id)
    await announceJoinApproved(userId, communityId)
  } else if (!invited) {
    if (pending >= COMMUNITY_PENDING_INVITES_MAX)
      throw new UserError("Too many invites are waiting. Withdraw some first.", 429)
    await prisma.communityInvite.create({
      data: { communityId, userId, invitedById: viewerId },
    })
    await announceCommunityInvite(viewerId, userId, communityId)
  }
  return communityDetail(viewerId, communityId)
}

/** Makes a join request's profile a member and clears it (and any invite they still had). */
async function admitJoinRequest(requestId: string) {
  await prisma.$transaction(async (tx) => {
    const request = await tx.communityJoinRequest.findUnique({
      where: { id: requestId },
      select: { communityId: true, userId: true },
    })
    if (!request) return
    await tx.communityJoinRequest.delete({ where: { id: requestId } })
    await tx.communityInvite.deleteMany({ where: { communityId: request.communityId, userId: request.userId } })
    await tx.communityMember.upsert({
      where: { communityId_userId: { communityId: request.communityId, userId: request.userId } },
      create: { communityId: request.communityId, userId: request.userId },
      update: {},
    })
  })
}

/** Organizer withdraws a pending invite. */
export async function withdrawInvite(
  viewerId: string,
  communityId: string,
  inviteId: string,
): Promise<CommunityDetail> {
  await requireOrganizer(viewerId, communityId)
  const invite = await prisma.communityInvite.findFirst({ where: { id: inviteId, communityId }, select: { userId: true } })
  if (invite) {
    await prisma.communityInvite.deleteMany({ where: { id: inviteId, communityId } })
    await announceCommunityChanged(communityId, [invite.userId])
  }
  return communityDetail(viewerId, communityId)
}

/**
 * The invited profile accepts or declines. Accepting joins (their consent to be seen), unless a
 * member invited them into a community with approval on: then it waits for an organizer's yes.
 */
export async function respondToInvite(
  viewerId: string,
  inviteId: string,
  action: unknown,
): Promise<CommunitiesResponse> {
  if (action !== "accept" && action !== "decline")
    throw new UserError("Choose accept or decline.", 400)
  const invite = await prisma.communityInvite.findUnique({
    where: { id: inviteId },
    select: { userId: true, communityId: true, invitedById: true, community: { select: { approveMembers: true } } },
  })
  if (!invite || invite.userId !== viewerId) throw new UserError("Invite not found.", 404)
  const inviterRole = invite.invitedById
    ? (await rolesOf([{ communityId: invite.communityId, userId: invite.invitedById }])).get(
        invite.communityId + ":" + invite.invitedById,
      ) ?? null
    : null
  const wait = inviteNeedsApproval(inviterRole, invite.community.approveMembers)
  await prisma.$transaction(async (tx) => {
    await tx.communityInvite.delete({ where: { id: inviteId } })
    if (action !== "accept") return
    if (wait) {
      await tx.communityJoinRequest.upsert({
        where: { communityId_userId: { communityId: invite.communityId, userId: viewerId } },
        create: { communityId: invite.communityId, userId: viewerId, invitedById: invite.invitedById },
        update: { invitedById: invite.invitedById },
      })
    } else {
      await tx.communityJoinRequest.deleteMany({ where: { communityId: invite.communityId, userId: viewerId } })
      await tx.communityMember.upsert({
        where: { communityId_userId: { communityId: invite.communityId, userId: viewerId } },
        create: { communityId: invite.communityId, userId: viewerId },
        update: {},
      })
    }
  })
  if (action === "accept" && wait) await announceJoinRequest(viewerId, invite.communityId)
  else await announceCommunityChanged(invite.communityId, [viewerId, invite.invitedById])
  return listCommunities(viewerId)
}

/**
 * Asks to join a community the viewer can see because a friend is in it. With approval on it
 * waits for an organizer; with it off they join at once. An invite waiting for them is accepted.
 */
export async function requestToJoin(
  viewerId: string,
  communityId: string,
): Promise<{ status: "member" | "requested" }> {
  const [member, community, invite] = await Promise.all([
    prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId: viewerId } },
      select: { id: true },
    }),
    prisma.community.findUnique({ where: { id: communityId }, select: { approveMembers: true } }),
    prisma.communityInvite.findUnique({
      where: { communityId_userId: { communityId, userId: viewerId } },
      select: { id: true },
    }),
  ])
  if (member) return { status: "member" }
  if (!community) throw new UserError("Community not found.", 404)
  if (invite) {
    await respondToInvite(viewerId, invite.id, "accept")
    return (await isMember(viewerId, communityId)) ? { status: "member" } : { status: "requested" }
  }
  // Only a community a friend is in can be seen, so only those can be asked to join.
  const friendInside = await prisma.friendship.findFirst({
    where: {
      status: "accepted",
      OR: [
        { requesterId: viewerId, addressee: { communityMemberships: { some: { communityId } } } },
        { addresseeId: viewerId, requester: { communityMemberships: { some: { communityId } } } },
      ],
    },
    select: { id: true },
  })
  if (!friendInside) throw new UserError("Community not found.", 404)
  if (!community.approveMembers) {
    await prisma.communityMember.upsert({
      where: { communityId_userId: { communityId, userId: viewerId } },
      create: { communityId, userId: viewerId },
      update: {},
    })
    await announceCommunityChanged(communityId, [viewerId])
    return { status: "member" }
  }
  await prisma.communityJoinRequest.upsert({
    where: { communityId_userId: { communityId, userId: viewerId } },
    create: { communityId, userId: viewerId },
    update: {},
  })
  await announceJoinRequest(viewerId, communityId)
  return { status: "requested" }
}

async function isMember(userId: string, communityId: string) {
  const row = await prisma.communityMember.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { id: true },
  })
  return row != null
}

/** The asker takes back their request. */
export async function cancelJoinRequest(viewerId: string, communityId: string): Promise<{ status: "none" }> {
  const { count } = await prisma.communityJoinRequest.deleteMany({ where: { communityId, userId: viewerId } })
  if (count > 0) await announceCommunityChanged(communityId, [viewerId])
  return { status: "none" }
}

/** An organizer lets someone in, or turns them away (the request goes, unannounced). */
export async function answerJoinRequest(
  viewerId: string,
  requestId: string,
  action: unknown,
): Promise<CommunitiesResponse> {
  if (action !== "approve" && action !== "decline") throw new UserError("Choose approve or decline.", 400)
  const request = await prisma.communityJoinRequest.findUnique({
    where: { id: requestId },
    select: { communityId: true, userId: true },
  })
  if (!request) throw new UserError("Join request not found.", 404)
  await requireOrganizer(viewerId, request.communityId)
  if (action === "approve") {
    await admitJoinRequest(requestId)
    await announceJoinApproved(request.userId, request.communityId)
  } else {
    await prisma.communityJoinRequest.deleteMany({ where: { id: requestId } })
    await announceCommunityChanged(request.communityId, [request.userId])
  }
  return listCommunities(viewerId)
}

/** Sets or clears the community image URL (organizer); returns the previous URL. */
export async function setCommunityImage(
  viewerId: string,
  communityId: string,
  imageUrl: string | null,
): Promise<{ previous: string | null; detail: CommunityDetail }> {
  await requireOrganizer(viewerId, communityId)
  const before = await prisma.community.findUnique({
    where: { id: communityId },
    select: { imageUrl: true },
  })
  await prisma.community.update({ where: { id: communityId }, data: { imageUrl } })
  return { previous: before?.imageUrl ?? null, detail: await communityDetail(viewerId, communityId) }
}
