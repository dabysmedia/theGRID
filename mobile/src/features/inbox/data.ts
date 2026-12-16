/**
 * The bell's data: what `/api/inbox` has waiting (the week to plan, plans that didn't happen),
 * community invites and, for organizers, people waiting to join (`/api/communities`), and friend
 * requests (`/api/friends`). Answering anything refetches the whole hub, so
 * the calendar, the grade's next pick and the bell itself all follow.
 */
import { useCallback, useState } from "react"

import type { CommunityInviteForMe, CommunityJoinRequestEntry } from "@/lib/communities/types"
import type { FriendRequestEntry } from "@/lib/friends-directory"
import { normalizePlanMode, type InboxItem, type InboxResponse, type MissedAction, type PlanMode } from "@/lib/week-plan"

import { ApiError } from "~/api/client"
import { apiSend, useApi, useLogSaved } from "~/data/query"
import { useCommunities } from "~/features/communities/api"
import { useFriends } from "~/features/profile/friends"
import { useUser } from "~/session/SessionContext"
import { haptic } from "~/ui/haptics"

export const INBOX_PATH = "/api/inbox"

export type Inbox = {
  /** The tracking day the server answered for. */
  today: string | null
  items: InboxItem[]
  invites: CommunityInviteForMe[]
  /** Friend requests waiting for an answer. */
  friendRequests: FriendRequestEntry[]
  /** People waiting to join a community the viewer organizes. */
  joinRequests: CommunityJoinRequestEntry[]
  /** Everything waiting: the bell's number. */
  count: number
  planMode: PlanMode
  loading: boolean
  failed: boolean
  refetch: () => void
}

/** What waits in the bell. */
export function useInbox(): Inbox {
  const user = useUser()
  const inbox = useApi<InboxResponse>(INBOX_PATH)
  const communities = useCommunities()
  const friends = useFriends()
  const items = inbox.data?.items ?? []
  const invites = communities.data?.invites ?? []
  // From a server before join requests, nothing.
  const joinRequests = communities.data?.joinRequests ?? []
  const friendRequests = friends.incoming
  return {
    today: inbox.data?.today ?? null,
    items,
    invites,
    friendRequests,
    joinRequests,
    count: items.length + invites.length + friendRequests.length + joinRequests.length,
    planMode: inbox.data?.planMode ?? normalizePlanMode(user.planMode),
    loading: inbox.data == null && inbox.isLoading,
    failed: inbox.data == null && inbox.error != null,
    refetch: () => {
      void inbox.refetch()
      void communities.refetch()
      friends.retry()
    },
  }
}

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return "Can’t reach the server. Try again."
    if (error.message && !error.message.startsWith("Request failed (")) return error.message
  }
  return fallback
}

/** Answers to the bell's items, one at a time: `busy` names the item in flight, `error` what failed. */
export function useInboxActions() {
  const logSaved = useLogSaved()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)

  const run = useCallback(
    async (key: string, task: () => Promise<unknown>, fallback: string) => {
      setBusy(key)
      setError(null)
      try {
        await task()
        haptic("success")
        await logSaved()
      } catch (caught) {
        haptic("error")
        setError({ key, message: messageOf(caught, fallback) })
      } finally {
        setBusy(null)
      }
    },
    [logSaved],
  )

  return {
    busy,
    error,
    /** "Not this week": the week's prompt goes until next week. */
    dismiss: (key: string) =>
      run(key, () => apiSend("POST", INBOX_PATH, { dismiss: key }), "Couldn’t put that away."),
    /** Move, swap or drop a plan that didn't happen. */
    missed: (key: string, action: MissedAction) =>
      run(key, () => apiSend("POST", "/api/week-plan/missed", action), "Couldn’t change that plan."),
    /** Guide me or I'll plan myself. */
    setPlanMode: (planMode: PlanMode) =>
      run("plan-mode", () => apiSend("PATCH", "/api/user/plan-mode", { planMode }), "Couldn’t change that."),
  }
}
