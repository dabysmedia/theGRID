import "server-only"

import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { UserError } from "@/lib/current-user"
import {
  DEFAULT_COMMUNITY_ID,
  DEFAULT_COMMUNITY_NAME,
  pickActiveCommunity,
} from "@/lib/communities/rules"

/**
 * Creates the default crew once, with every profile that exists at that moment as a
 * member (joined when their profile was created, so standings and averages read exactly
 * as before) and the oldest profile as organizer. Runs lazily on the first request that
 * needs communities after the deploy that adds them; afterwards it only confirms the row
 * exists, so someone who leaves the crew is never put back.
 */
export async function ensureDefaultCommunity(): Promise<void> {
  const existing = await prisma.community.findUnique({
    where: { id: DEFAULT_COMMUNITY_ID },
    select: { id: true },
  })
  if (existing) return
  try {
    await prisma.$transaction(async (tx) => {
      const users = await tx.user.findMany({
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, createdAt: true },
      })
      await tx.community.create({
        data: { id: DEFAULT_COMMUNITY_ID, name: DEFAULT_COMMUNITY_NAME, autoJoin: true },
      })
      if (users.length) {
        await tx.communityMember.createMany({
          data: users.map((user, index) => ({
            communityId: DEFAULT_COMMUNITY_ID,
            userId: user.id,
            role: index === 0 ? "organizer" : "member",
            joinedAt: user.createdAt,
          })),
        })
      }
    })
  } catch (err) {
    // Two first requests at once: the other one created it (fixed id), which is fine.
    const now = await prisma.community.findUnique({
      where: { id: DEFAULT_COMMUNITY_ID },
      select: { id: true },
    })
    if (!now) throw err
  }
}

/** Adds a new profile to every community that takes new profiles automatically. */
export async function joinAutoJoinCommunities(userId: string): Promise<void> {
  await ensureDefaultCommunity()
  const open = await prisma.community.findMany({ where: { autoJoin: true }, select: { id: true } })
  for (const { id } of open) {
    await prisma.communityMember.upsert({
      where: { communityId_userId: { communityId: id, userId } },
      create: { communityId: id, userId },
      update: {},
    })
  }
}

export type CommunityScope = {
  /** The community being viewed, or null when the viewer is in none (they see only themselves). */
  communityId: string | null
  /** Everyone the viewer may see in it, the viewer included. */
  memberIds: string[]
}

/** The `?community=` query parameter, when present and plausible. */
export function communityParam(req: NextRequest): string | null {
  const value = req.nextUrl.searchParams.get("community")?.trim()
  return value && value.length <= 128 ? value : null
}

/**
 * The people `viewerId` may see on a crew surface: the members of `requested` (which the
 * viewer must belong to, else 404), or of their active community. Every route that shows
 * other profiles' activity, standings, PRs or journal goes through this.
 */
export async function communityScope(
  viewerId: string,
  requested?: string | null,
): Promise<CommunityScope> {
  await ensureDefaultCommunity()
  const [viewer, memberships] = await Promise.all([
    prisma.user.findUnique({ where: { id: viewerId }, select: { activeCommunityId: true } }),
    prisma.communityMember.findMany({
      where: { userId: viewerId },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      select: { communityId: true },
    }),
  ])
  const memberOf = memberships.map((row) => row.communityId)
  let communityId: string | null
  if (requested) {
    // Not "forbidden": a community you are not in should not be confirmed to exist.
    if (!memberOf.includes(requested)) throw new UserError("Community not found.", 404)
    communityId = requested
  } else {
    communityId = pickActiveCommunity(memberOf, viewer?.activeCommunityId)
  }
  if (!communityId) return { communityId: null, memberIds: [viewerId] }
  const members = await prisma.communityMember.findMany({
    where: { communityId },
    select: { userId: true },
  })
  return { communityId, memberIds: members.map((row) => row.userId) }
}

/** True when the two profiles are the same or share at least one community. */
export async function sharesCommunity(viewerId: string, otherId: string): Promise<boolean> {
  if (viewerId === otherId) return true
  await ensureDefaultCommunity()
  const shared = await prisma.communityMember.findFirst({
    where: { userId: otherId, community: { members: { some: { userId: viewerId } } } },
    select: { id: true },
  })
  return shared != null
}
