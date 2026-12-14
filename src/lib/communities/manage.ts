import "server-only"

import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import {
  COMMUNITY_COLORS,
  COMMUNITY_PENDING_INVITES_MAX,
  COMMUNITY_SEARCH_LIMIT,
  DEFAULT_COMMUNITY_ID,
  isCommunityColor,
  normalizeCommunityName,
  normalizeCommunityRole,
  organizerAfterLeaving,
  pickActiveCommunity,
  rankNameMatches,
  wouldRemoveLastOrganizer,
} from "@/lib/communities/rules"
import { ensureDefaultCommunity } from "@/lib/communities/scope"
import type {
  CommunitiesResponse,
  CommunityDetail,
  CommunityInviteCandidate,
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
  _count: { select: { members: true } },
} as const

type CommunityRow = {
  id: string
  name: string
  imageUrl: string | null
  color: string
  autoJoin: boolean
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
  const [viewer, memberships, invites] = await Promise.all([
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
        invitedBy: { select: { name: true } },
        community: { select: communitySelect },
      },
    }),
  ])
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
      createdAt: invite.createdAt.toISOString(),
    })),
  }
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

/** Organizer edits: name, tile colour, and whether new profiles join automatically. */
export async function updateCommunity(
  viewerId: string,
  communityId: string,
  body: { name?: unknown; color?: unknown; autoJoin?: unknown },
): Promise<CommunityDetail> {
  await requireOrganizer(viewerId, communityId)
  const data: { name?: string; color?: string; autoJoin?: boolean } = {}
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
  if (Object.keys(data).length) await prisma.community.update({ where: { id: communityId }, data })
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

/** Organizer invites a profile. Joining only happens when they accept. */
export async function inviteToCommunity(
  viewerId: string,
  communityId: string,
  userId: unknown,
): Promise<CommunityDetail> {
  await requireOrganizer(viewerId, communityId)
  if (typeof userId !== "string" || !userId) throw new UserError("Choose someone to invite.", 400)
  const [target, member, invited, pending] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: { id: true },
    }),
    prisma.communityInvite.findUnique({
      where: { communityId_userId: { communityId, userId } },
      select: { id: true },
    }),
    prisma.communityInvite.count({ where: { communityId } }),
  ])
  if (!target) throw new UserError("That profile no longer exists.", 404)
  if (member) throw new UserError("They're already in this community.", 409)
  if (!invited) {
    if (pending >= COMMUNITY_PENDING_INVITES_MAX)
      throw new UserError("Too many invites are waiting. Withdraw some first.", 429)
    await prisma.communityInvite.create({
      data: { communityId, userId, invitedById: viewerId },
    })
  }
  return communityDetail(viewerId, communityId)
}

/** Organizer withdraws a pending invite. */
export async function withdrawInvite(
  viewerId: string,
  communityId: string,
  inviteId: string,
): Promise<CommunityDetail> {
  await requireOrganizer(viewerId, communityId)
  await prisma.communityInvite.deleteMany({ where: { id: inviteId, communityId } })
  return communityDetail(viewerId, communityId)
}

/** The invited profile accepts (joins, which is their consent to be seen) or declines. */
export async function respondToInvite(
  viewerId: string,
  inviteId: string,
  action: unknown,
): Promise<CommunitiesResponse> {
  if (action !== "accept" && action !== "decline")
    throw new UserError("Choose accept or decline.", 400)
  const invite = await prisma.communityInvite.findUnique({
    where: { id: inviteId },
    select: { userId: true, communityId: true },
  })
  if (!invite || invite.userId !== viewerId) throw new UserError("Invite not found.", 404)
  await prisma.$transaction(async (tx) => {
    await tx.communityInvite.delete({ where: { id: inviteId } })
    if (action === "accept") {
      await tx.communityMember.upsert({
        where: { communityId_userId: { communityId: invite.communityId, userId: viewerId } },
        create: { communityId: invite.communityId, userId: viewerId },
        update: {},
      })
    }
  })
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
