/**
 * Switching the community the hub shows, made instant.
 *
 * The crew surfaces ask for their community by id (`&community=…`), so each
 * community's data has its own cache entry. The other communities' months are
 * fetched ahead while the hub is idle and their crews built ahead, out of
 * sight (CrewArea), so a switch only shows one crew and hides another; the
 * server is told which one is active in the background. While
 * the crew trades one community's people for another's it fades and slides
 * (`useCommunitySwapStyle`), so the change never pops or stutters.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { Easing, makeMutable, useAnimatedStyle, withTiming } from "react-native-reanimated"

import type { CommunitiesResponse } from "@/lib/communities/types"

import { apiJson } from "~/api/client"
import {
  COMMUNITIES_PATH,
  communitiesApi,
  communitiesUnavailable,
  communityError,
  useCommunities,
} from "~/features/communities/api"
import { useUser } from "~/session/SessionContext"
import { haptic } from "~/ui/haptics"
import { useMotionReduced } from "~/ui/motion"

/** The crew's place in the swap: 1 shown, 0 faded out between two communities. */
const swap = makeMutable(1)
/** Which way the crew slides: 1 to a community further right in the chips, -1 further left. */
const direction = makeMutable(1)

const OUT_MS = 130
const IN_MS = 260
const SLIDE = 14
const easeOut = Easing.bezier(0.16, 1, 0.3, 1)
const easeIn = Easing.bezier(0.4, 0, 1, 1)

/**
 * The community the crew shows while a switch is under way: the old one until
 * it has faded out (the chips have already moved on), then the new one until
 * the server confirms it. Null the rest of the time: the server's active one.
 */
type Shown = { userId: string; communityId: string | null } | null
let shown: Shown = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const readShown = () => shown
function setShown(next: Shown) {
  shown = next
  for (const listener of listeners) listener()
}

/** The month of crew data for one community (or, with none, the viewer's own). */
export function communityMonthPath(month: string, communityId: string | null) {
  return `/api/community?month=${month}${communityId ? `&community=${encodeURIComponent(communityId)}` : ""}`
}

/** `&community=…` for a crew request, or nothing when you're in no community. */
export function communityQuery(communityId: string | null) {
  return communityId ? `&community=${encodeURIComponent(communityId)}` : ""
}

/**
 * The community the crew surfaces show: the one being switched to, else the
 * server's active one. `ready` is false until the list has loaded, so the
 * crew asks once, for the right community.
 */
export function useShownCommunity(): { id: string | null; ready: boolean } {
  const user = useUser()
  const { data, error } = useCommunities()
  const pending = useSyncExternalStore(subscribe, readShown, readShown)
  // A server without communities (production before they ship): the crew is everyone, as there.
  if (!data) return { id: null, ready: communitiesUnavailable(error) }
  if (
    pending &&
    pending.userId === user.id &&
    (pending.communityId === null || data.communities.some((c) => c.id === pending.communityId))
  ) {
    return { id: pending.communityId, ready: true }
  }
  return { id: data.activeCommunityId, ready: true }
}

/** The fade and slide every crew surface wears while one community gives way to another. */
export function useCommunitySwapStyle() {
  return useAnimatedStyle(() => ({
    opacity: swap.value,
    transform: [{ translateX: (1 - swap.value) * SLIDE * direction.value }],
  }))
}

/** Paths whose answer depends on the active community but don't name it (profile ranks, journal). */
function followsActiveCommunity(path: unknown) {
  return (
    typeof path === "string" &&
    (path.startsWith(COMMUNITIES_PATH) ||
      path.startsWith("/api/profile/overview") ||
      path.startsWith("/api/journal") ||
      path.startsWith("/api/community/today"))
  )
}

/**
 * Fetches the other communities' month ahead, a moment after the hub settles,
 * so switching to one shows it at once. Cheap: once per community and month
 * while it's fresh.
 */
export function usePrefetchCommunities(month: string) {
  const client = useQueryClient()
  const user = useUser()
  const { data } = useCommunities()
  const others = (data?.communities ?? []).map((c) => c.id).filter((id) => id !== data?.activeCommunityId)
  const key = others.join(",")
  useEffect(() => {
    if (!key) return
    const timer = setTimeout(() => {
      for (const id of key.split(",")) {
        const path = communityMonthPath(month, id)
        void client.prefetchQuery({
          queryKey: ["api", user.id, path],
          queryFn: () => apiJson(path),
          staleTime: 60_000,
        })
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [client, key, month, user.id])
}

/**
 * Switch the hub to another community: the chips move at once, the crew fades
 * out, the new community's people come in from the cache (or as soon as they
 * load), and the server learns the choice in the background. A refusal puts
 * everything back and says why.
 */
export function useSwitchCommunity(month: string) {
  const client = useQueryClient()
  const user = useUser()
  const reduced = useMotionReduced()
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)

  const switchTo = useCallback(
    async (communityId: string) => {
      const listKey = ["api", user.id, COMMUNITIES_PATH]
      const before = client.getQueryData<CommunitiesResponse>(listKey)
      if (!before || before.activeCommunityId === communityId || busy) return
      setBusy(true)
      setMessage("")
      haptic("select")
      const order = before.communities.map((c) => c.id)
      direction.value = order.indexOf(communityId) >= order.indexOf(before.activeCommunityId ?? "") ? 1 : -1

      // The crew holds the old community until it has faded out; the chips move now.
      setShown({ userId: user.id, communityId: before.activeCommunityId })
      client.setQueryData<CommunitiesResponse>(listKey, { ...before, activeCommunityId: communityId })
      // The server, in the background.
      const saved = communitiesApi.setActive(communityId)

      // The new community's month: from the cache when it was fetched ahead.
      const path = communityMonthPath(month, communityId)
      const ready = client
        .ensureQueryData({ queryKey: ["api", user.id, path], queryFn: () => apiJson(path) })
        .catch(() => null)
      if (!reduced) swap.value = withTiming(0, { duration: OUT_MS, easing: easeIn })
      await Promise.all([ready, reduced ? null : new Promise((resolve) => setTimeout(resolve, OUT_MS))])
      setShown({ userId: user.id, communityId })
      // Built ahead from a month fetched up to a minute ago: brought up to date in the background.
      void client.invalidateQueries({ queryKey: ["api", user.id, path], exact: true })
      // One frame for the new people to lay out (unseen), then they come in.
      requestAnimationFrame(() => {
        swap.value = reduced ? 1 : withTiming(1, { duration: IN_MS, easing: easeOut })
      })

      try {
        const next = await saved
        client.setQueryData(listKey, next)
        setShown(null)
        void client.invalidateQueries({
          predicate: (query) => query.queryKey[1] === user.id && followsActiveCommunity(query.queryKey[2]),
        })
      } catch (error) {
        client.setQueryData(listKey, before)
        setShown(null)
        setMessage(communityError(error))
        haptic("error")
      } finally {
        setBusy(false)
      }
    },
    [busy, client, month, reduced, user.id],
  )
  return { switchTo, busy, message }
}
