/**
 * Friends for the app (`/api/friends`, `/api/people`). Friendship is asked for: a request waits
 * in the other profile's bell, and only an accepted one makes friends. Friends see each other in
 * their lists, open each other's profiles and see each other's communities, community or not.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useState } from "react"

import type { CommunityPerson } from "@/lib/communities/types"
import type { FriendEntry, FriendsResponse, PersonProfile, PersonSearchResult } from "@/lib/friends-directory"

import { apiJson } from "~/api/client"
import { apiSend, useApi } from "~/data/query"
import { communityError } from "~/features/communities/api"
import { openPerson } from "~/features/hub/hubView"
import { useSession } from "~/session/SessionContext"
import { haptic } from "~/ui/haptics"

export type Friend = FriendEntry

export const FRIENDS_PATH = "/api/friends"
export const personPath = (id: string) => "/api/people/" + encodeURIComponent(id)

/** Paths whose answer changes when a friendship does. */
export function readsFriends(path: unknown) {
  return typeof path === "string" && (path.startsWith(FRIENDS_PATH) || path.startsWith("/api/people/"))
}

/** The signed-in profile's friends, requests both ways, and people from its communities to add. */
export function useFriends() {
  const query = useApi<FriendsResponse>(FRIENDS_PATH)
  const data = query.data
  return {
    data,
    friends: data?.friends ?? [],
    incoming: data?.incoming ?? [],
    outgoing: data?.outgoing ?? [],
    suggestions: data?.suggestions ?? [],
    faces: new Map<string, CommunityPerson[]>(Object.entries(data?.faces ?? {})),
    ready: data != null,
    loading: query.isFetching && !data,
    error: query.error && !data ? communityError(query.error) : "",
    retry: () => void query.refetch(),
  }
}

/**
 * Friend actions, one at a time: `busy` names the person (or request) in flight, `error` what
 * failed. The friends list takes the server's answer at once; profile pages and the bell refetch
 * behind it (nothing waits for them). `feel: false` leaves the haptic to the caller, for a screen
 * that answers at the tap and lets the server catch up (the bell's tray).
 */
export function useFriendActions() {
  const client = useQueryClient()
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)

  const run = useCallback(
    async (key: string, task: () => Promise<FriendsResponse>, fallback: string, feel: "success" | "light" | false = "success") => {
      setBusy(key)
      setError(null)
      try {
        const next = await task()
        client.setQueryData(["api", userId, FRIENDS_PATH], next)
        if (feel) haptic(feel)
        void client.invalidateQueries({ predicate: (q) => q.queryKey[2] !== FRIENDS_PATH && readsFriends(q.queryKey[2]) })
        return true
      } catch (caught) {
        haptic("error")
        setError({ key, message: fallback + " " + communityError(caught) })
        return false
      } finally {
        setBusy(null)
      }
    },
    [client, userId],
  )

  return {
    busy,
    error,
    errorFor: (key: string) => (error?.key === key ? error.message : ""),
    /** Asks them to be friends (accepts theirs, if they asked first). */
    request: (personId: string) =>
      run(personId, () => apiSend("POST", FRIENDS_PATH + "/requests", { userId: personId }), "Couldn’t send that."),
    answer: (requestId: string, action: "accept" | "decline", { feel = true }: { feel?: boolean } = {}) =>
      run(
        requestId,
        () => apiSend("POST", FRIENDS_PATH + "/requests/" + encodeURIComponent(requestId), { action }),
        "Couldn’t answer that.",
        feel ? (action === "accept" ? "success" : "light") : false,
      ),
    cancel: (requestId: string) =>
      run(requestId, () => apiSend("DELETE", FRIENDS_PATH + "/requests/" + encodeURIComponent(requestId)), "Couldn’t cancel it.", "light"),
    unfriend: (personId: string) =>
      run(personId, () => apiSend("DELETE", FRIENDS_PATH + "/" + encodeURIComponent(personId)), "Couldn’t remove them.", "light"),
  }
}

/** People on theGRID by name (two letters or more), with where each stands with you. */
export function usePeopleSearch(query: string) {
  const trimmed = query.trim()
  const [results, setResults] = useState<PersonSearchResult[] | null>(null)
  const [error, setError] = useState("")
  const friends = useApi<FriendsResponse>(FRIENDS_PATH).data
  const searching = trimmed.length >= 2
  useEffect(() => {
    if (!searching) {
      setResults(null)
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      apiJson<{ people: PersonSearchResult[] }>(FRIENDS_PATH + "/search?q=" + encodeURIComponent(trimmed), {
        signal: controller.signal,
      })
        .then((data) => {
          setError("")
          setResults(data.people)
        })
        .catch((caught) => {
          if (!controller.signal.aborted) setError(communityError(caught))
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
    // friends: a request sent or answered refreshes the marks.
  }, [trimmed, searching, friends])
  return { searching, results, error }
}

/** Another profile's page. */
/** Opens someone's profile in the hub, laid out like your own (your own id opens yours). */
export function useOpenPerson(): (id: string) => void {
  const { state } = useSession()
  const selfId = state.status === "signedIn" ? state.user.id : undefined
  return useCallback((id: string) => openPerson(id, selfId), [selfId])
}

export function usePerson(id: string | null) {
  return useApi<PersonProfile>(id ? personPath(id) : null)
}
