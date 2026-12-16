/**
 * Live updates: the moment something between people changes for a profile (a friend request, an
 * accepted one, a community invite, someone asking to join), the server tells that profile's open
 * apps, so the bell and the lists refresh at once instead of on the next visit. Each open app keeps
 * one stream (`GET /api/events`, server-sent events). Shared by the server and the app.
 *
 * Like I'm five: the app keeps a phone line open to the server. When someone sends you a friend
 * request, the server says "check your bell" down that line, and the bell lights up right away.
 */
import type { CommunityPerson } from "@/lib/communities/types"

export const LIVE_EVENTS_PATH = "/api/events"

/** What changed. The app refetches everything that reads it. */
export type LiveTopic = "friends" | "communities"

export type LiveCommunity = { id: string; name: string }

/** Something someone else did that is worth a banner. */
export type LiveNote =
  | { kind: "friend-request"; from: CommunityPerson }
  | { kind: "friend-accepted"; from: CommunityPerson }
  | { kind: "community-invite"; from: CommunityPerson; community: LiveCommunity }
  | { kind: "join-request"; from: CommunityPerson; community: LiveCommunity }
  | { kind: "join-approved"; community: LiveCommunity }

/** One message down the stream (`event: live`). */
export type LiveEvent = { topics: LiveTopic[]; note?: LiveNote }

/** The first message of every stream (`event: ready`): from here on nothing is missed. */
export type LiveReady = { at: number }

/** A comment line this often keeps proxies from closing a quiet stream (Cloudflare drops one after 100 s). */
export const LIVE_HEARTBEAT_MS = 20_000

/** Each stream ends after this and the app reconnects at once, so no proxy's request-length cap is ever hit. */
export const LIVE_STREAM_MS = 4 * 60_000
