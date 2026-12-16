/**
 * Friends: the shapes /api/friends and /api/people return, and the pure part of building them.
 * Shared by the server (src/lib/friends.ts, src/lib/people.ts) and the app.
 *
 * Friendship is mutual and asked for: one profile sends a request, it waits in the other's bell,
 * and only an accepted request makes them friends. Friends see each other in their lists, can
 * open each other's profiles and see each other's communities, whether or not they share one.
 */
import type { CommunityPerson, CommunitySummary } from "@/lib/communities/types"

/** Where another profile stands with the viewer. */
export type FriendRelation = "self" | "friend" | "incoming" | "outgoing" | "none"

/** Someone, with the names of the communities the viewer shares with them (often none, for a friend). */
export type FriendPerson = CommunityPerson & { groups: string[] }

export type FriendEntry = FriendPerson & {
  /** When the request was accepted. */
  since: string
}

export type FriendRequestEntry = {
  id: string
  person: FriendPerson
  createdAt: string
}

export type FriendsResponse = {
  /** Newest friend first. */
  friends: FriendEntry[]
  /** Requests waiting for the viewer's answer, newest first (they show in the bell). */
  incoming: FriendRequestEntry[]
  /** Requests the viewer sent that wait for an answer, newest first. */
  outgoing: FriendRequestEntry[]
  /** People in the viewer's communities who aren't friends and have nothing pending, by name. */
  suggestions: FriendPerson[]
  /** Up to three faces per community (not the viewer), for the communities list. */
  faces: Record<string, CommunityPerson[]>
}

/** A name search for people to add. */
export type PersonSearchResult = FriendPerson & {
  relation: Exclude<FriendRelation, "self">
  /** The pending request between the two, when there is one (to accept or cancel it). */
  requestId: string | null
}

/** One of a friend's communities, as the viewer sees it. */
export type PersonCommunity = Pick<CommunitySummary, "id" | "name" | "imageUrl" | "color" | "memberCount"> & {
  /** Organizers approve who joins (else asking to join lets the viewer straight in). */
  approveMembers: boolean
  /** The viewer's place: in it, invited (inviteId to answer), asked to join, or none. */
  status: "member" | "invited" | "requested" | "none"
  inviteId: string | null
}

/** One of the viewer's communities they could invite this person to. */
export type InviteTarget = Pick<CommunitySummary, "id" | "name" | "imageUrl" | "color" | "memberCount"> & {
  /** An invite to it is already waiting for them. */
  invited: boolean
  /** Asking them in needs an organizer's yes after they accept (the viewer isn't one, and approval is on). */
  needsApproval: boolean
}

/** One of their friends, as the viewer stands with them. */
export type PersonFriend = CommunityPerson & {
  relation: FriendRelation
  /** The pending request between the viewer and them, when there is one. */
  requestId: string | null
  /** The viewer may open their profile: themselves, a friend, a pending request, or a shared community. */
  canOpen: boolean
}

/** Another profile's page (`/api/people/<id>`). */
export type PersonProfile = {
  person: CommunityPerson & {
    coverPreset: string | null
    coverUrl: string | null
    bio: string | null
    joinedAt: string
  }
  relation: FriendRelation
  /** The pending request between the two, when there is one. */
  requestId: string | null
  /** When they became friends. */
  friendsSince: string | null
  /** Communities the viewer and they are both in. */
  sharedCommunities: string[]
  /** Their communities: shown to friends only (null otherwise). */
  communities: PersonCommunity[] | null
  /** Their level on the grid (null if it couldn't be worked out). */
  level: { level: number; name: string } | null
  /** How many friends they have. */
  friendCount: number
  /** Their friends: shown to friends only (null otherwise). */
  friends: PersonFriend[] | null
  /** Trophies: how many, the ones at the front of their case (pinned by them or picked), and every one won. */
  trophies: { earned: number; showcase: string[]; pinned: boolean; won: { id: string; earnedAt: string }[] }
  /** The viewer's communities they could be invited to (friends; or, as an organizer, anyone shown). */
  inviteTargets: InviteTarget[]
}

/** Most faces a community row shows. */
export const FACES_PER_COMMUNITY = 3
/** Most people a name search returns. */
export const PEOPLE_SEARCH_LIMIT = 15

export type MembershipRow = {
  communityId: string
  communityName: string
  person: CommunityPerson
}

export type FriendshipRow = {
  id: string
  requesterId: string
  addresseeId: string
  status: string
  createdAt: Date
  respondedAt: Date | null
  requester: CommunityPerson
  addressee: CommunityPerson
}

/** Where `otherId` stands with the viewer, from the one row between them (if any). */
export function relationOf(
  viewerId: string,
  otherId: string,
  row: Pick<FriendshipRow, "requesterId" | "status"> | null | undefined,
): FriendRelation {
  if (viewerId === otherId) return "self"
  if (!row) return "none"
  if (row.status === "accepted") return "friend"
  return row.requesterId === viewerId ? "outgoing" : "incoming"
}

/** For each person the viewer shares a community with: the communities' names, in listing order. */
export function sharedGroups(viewerId: string, memberships: readonly MembershipRow[]): Map<string, string[]> {
  const groups = new Map<string, string[]>()
  for (const { communityName, person } of memberships) {
    if (person.id === viewerId) continue
    const names = groups.get(person.id)
    if (!names) groups.set(person.id, [communityName])
    else if (!names.includes(communityName)) names.push(communityName)
  }
  return groups
}

/**
 * Builds the friends answer from the viewer's communities' memberships (communities in listing
 * order, members in join order) and every friendship row the viewer is part of.
 */
export function buildFriendsResponse(
  viewerId: string,
  memberships: readonly MembershipRow[],
  friendships: readonly FriendshipRow[],
): FriendsResponse {
  const groups = sharedGroups(viewerId, memberships)
  const faces: Record<string, CommunityPerson[]> = {}
  for (const { communityId, person } of memberships) {
    const preview = (faces[communityId] ??= [])
    if (person.id !== viewerId && preview.length < FACES_PER_COMMUNITY) preview.push(person)
  }
  const withGroups = (person: CommunityPerson): FriendPerson => ({ ...person, groups: groups.get(person.id) ?? [] })
  const newestFirst = (a: Date, b: Date) => b.getTime() - a.getTime()

  const friends: (FriendEntry & { at: Date })[] = []
  const incoming: (FriendRequestEntry & { at: Date })[] = []
  const outgoing: (FriendRequestEntry & { at: Date })[] = []
  const linked = new Set<string>()
  for (const row of friendships) {
    const mine = row.requesterId === viewerId
    if (!mine && row.addresseeId !== viewerId) continue
    const other = mine ? row.addressee : row.requester
    if (other.id === viewerId || linked.has(other.id)) continue
    linked.add(other.id)
    if (row.status === "accepted") {
      const at = row.respondedAt ?? row.createdAt
      friends.push({ ...withGroups(other), since: at.toISOString(), at })
    } else {
      const entry = { id: row.id, person: withGroups(other), createdAt: row.createdAt.toISOString(), at: row.createdAt }
      ;(mine ? outgoing : incoming).push(entry)
    }
  }
  const strip = <T extends { at: Date }>(list: T[]): Omit<T, "at">[] =>
    list
      .sort((a, b) => newestFirst(a.at, b.at))
      .map((entry) => {
        const rest: Omit<T, "at"> & { at?: Date } = { ...entry }
        delete rest.at
        return rest
      })

  const suggestions: FriendPerson[] = []
  const seen = new Set<string>()
  for (const { person } of memberships) {
    if (person.id === viewerId || linked.has(person.id) || seen.has(person.id)) continue
    seen.add(person.id)
    suggestions.push(withGroups(person))
  }
  suggestions.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))

  return { friends: strip(friends), incoming: strip(incoming), outgoing: strip(outgoing), suggestions, faces }
}

/**
 * Someone's friends as the viewer sees them: where the viewer stands with each, and whether the
 * viewer may open their profile (`coMembers`: everyone in the viewer's communities). By name.
 */
export function personFriendsAsSeen(
  viewerId: string,
  people: readonly CommunityPerson[],
  viewerLinks: readonly Pick<FriendshipRow, "id" | "requesterId" | "addresseeId" | "status">[],
  coMembers: ReadonlySet<string>,
): PersonFriend[] {
  return people
    .map((person) => {
      const link = viewerLinks.find((row) => row.requesterId === person.id || row.addresseeId === person.id) ?? null
      const relation = relationOf(viewerId, person.id, link)
      return {
        ...person,
        relation,
        requestId: link && link.status === "pending" ? link.id : null,
        canOpen: relation !== "none" || coMembers.has(person.id),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
