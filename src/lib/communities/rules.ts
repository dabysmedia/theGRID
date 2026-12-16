import type { CommunityRole } from "@/lib/communities/types"

/**
 * Pure rules for communities (no database), shared by the server and unit tests.
 * Visibility itself lives in scope.ts: whoever shares a community sees each other.
 */

/** The crew every profile started in. Fixed so creating it twice can never happen. */
export const DEFAULT_COMMUNITY_ID = "crew"
export const DEFAULT_COMMUNITY_NAME = "Crew"

export const COMMUNITY_NAME_MAX = 40
/** Pending invites one community can have at a time. */
export const COMMUNITY_PENDING_INVITES_MAX = 50
export const COMMUNITY_SEARCH_MIN = 2
export const COMMUNITY_SEARCH_LIMIT = 10

/** Tile colours for communities without an image (same family as avatar colours). */
export const COMMUNITY_COLORS = [
  "#14b8a6",
  "#3b82f6",
  "#a855f7",
  "#f59e0b",
  "#ec4899",
  "#22c55e",
  "#ef4444",
  "#06b6d4",
] as const

export function isCommunityColor(value: unknown): value is string {
  return typeof value === "string" && (COMMUNITY_COLORS as readonly string[]).includes(value)
}

/** Trimmed, single-spaced name, or null when empty or longer than the limit. */
export function normalizeCommunityName(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const name = raw.replace(/\s+/g, " ").trim()
  if (!name || name.length > COMMUNITY_NAME_MAX) return null
  return name
}

export function normalizeCommunityRole(raw: unknown): CommunityRole {
  return raw === "organizer" ? "organizer" : "member"
}

/**
 * Which community the hub shows: the one the profile picked while it is still a
 * member there, otherwise the community it has been in longest. Null when it is in none.
 * `memberOf` is ordered by join date, oldest first.
 */
export function pickActiveCommunity(
  memberOf: readonly string[],
  preferred: string | null | undefined,
): string | null {
  if (preferred && memberOf.includes(preferred)) return preferred
  return memberOf[0] ?? null
}

type RosterRow = { userId: string; role: CommunityRole | string; joinedAt: Date }

/**
 * Who becomes organizer when `leavingUserId` leaves: the longest-standing remaining
 * member, but only when the leaver was the last organizer. Null when no hand-over is needed
 * (another organizer remains, the leaver was a member, or nobody is left).
 */
export function organizerAfterLeaving(roster: readonly RosterRow[], leavingUserId: string): string | null {
  const leaving = roster.find((row) => row.userId === leavingUserId)
  if (!leaving || normalizeCommunityRole(leaving.role) !== "organizer") return null
  const remaining = roster.filter((row) => row.userId !== leavingUserId)
  if (remaining.some((row) => normalizeCommunityRole(row.role) === "organizer")) return null
  const next = [...remaining].sort(
    (a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.userId.localeCompare(b.userId),
  )[0]
  return next?.userId ?? null
}

/** True when changing `userId` to `role` would leave the community with no organizer. */
export function wouldRemoveLastOrganizer(
  roster: readonly RosterRow[],
  userId: string,
  role: CommunityRole,
): boolean {
  if (role === "organizer") return false
  const organizers = roster.filter((row) => normalizeCommunityRole(row.role) === "organizer")
  return organizers.length === 1 && organizers[0].userId === userId
}

/**
 * Whether someone who accepts an invite still needs an organizer's yes: only when a member (not an
 * organizer) invited them and the community has approval on. A deleted inviter counts as a member.
 */
export function inviteNeedsApproval(inviterRole: CommunityRole | null, approveMembers: boolean): boolean {
  return approveMembers && inviterRole !== "organizer"
}

/** The name search's query: trimmed and single-spaced, or null when too short to search. */
export function normalizeSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const query = raw.replace(/\s+/g, " ").trim()
  if (query.length < COMMUNITY_SEARCH_MIN) return null
  return query.slice(0, COMMUNITY_NAME_MAX)
}

/**
 * Orders name matches: names starting with the query first, then a word inside the name
 * starting with it, then anywhere; alphabetical within each group. Drops non-matches.
 */
export function rankNameMatches<T extends { name: string }>(
  candidates: readonly T[],
  query: string,
  limit = COMMUNITY_SEARCH_LIMIT,
): T[] {
  const needle = query.toLocaleLowerCase()
  const score = (name: string) => {
    const hay = name.toLocaleLowerCase()
    if (hay.startsWith(needle)) return 0
    if (hay.split(/\s+/).some((word) => word.startsWith(needle))) return 1
    if (hay.includes(needle)) return 2
    return 3
  }
  return candidates
    .map((candidate) => ({ candidate, rank: score(candidate.name) }))
    .filter((row) => row.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.candidate.name.localeCompare(b.candidate.name))
    .slice(0, limit)
    .map((row) => row.candidate)
}
