/** Shapes the /api/communities routes return. Shared by the server and the web/app clients. */

export type CommunityRole = "organizer" | "member"

export type CommunityPerson = {
  id: string
  name: string
  avatarColor: string
  avatarUrl: string | null
}

/** One community the viewer belongs to. */
export type CommunitySummary = {
  id: string
  name: string
  imageUrl: string | null
  color: string
  /** The crew every profile started in. It can be left, but not deleted. */
  isDefault: boolean
  /** New profiles join automatically. */
  autoJoin: boolean
  role: CommunityRole
  memberCount: number
  joinedAt: string
}

/** An invite waiting for the viewer's answer. */
export type CommunityInviteForMe = {
  id: string
  community: Pick<CommunitySummary, "id" | "name" | "imageUrl" | "color" | "memberCount">
  invitedBy: string | null
  createdAt: string
}

export type CommunitiesResponse = {
  /** The community the hub's crew, leaderboards and PR boards show. Null = in none. */
  activeCommunityId: string | null
  communities: CommunitySummary[]
  invites: CommunityInviteForMe[]
}

export type CommunityMemberRow = CommunityPerson & { role: CommunityRole; joinedAt: string }

export type CommunityPendingInvite = {
  id: string
  user: CommunityPerson
  createdAt: string
}

/** A community's page: its members, and for organizers the invites still pending. */
export type CommunityDetail = CommunitySummary & {
  members: CommunityMemberRow[]
  /** Organizers only; empty for members. */
  pendingInvites: CommunityPendingInvite[]
}

/** A profile an organizer can invite, from the name search. */
export type CommunityInviteCandidate = CommunityPerson & {
  /** "yyyy-MM" the profile was created, to tell two people with one name apart. */
  since: string
  invited: boolean
}
