"use client"

import { useCallback, useEffect, useState } from "react"
import { COMMUNITY_CHANGED_EVENT, communitiesApi } from "@/lib/communities/client"
import type { CommunitiesResponse } from "@/lib/communities/types"

/**
 * The signed-in profile's communities, active community and pending invites. Refetches on
 * focus and whenever any screen changes communities (COMMUNITY_CHANGED_EVENT), so the
 * profile section and the crew header's switcher stay in step.
 */
export function useCommunities(userId: string | null | undefined) {
  const [result, setResult] = useState<{ key: string; data: CommunitiesResponse } | null>(null)
  const [error, setError] = useState(false)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!userId) return
    let current: AbortController | null = null
    async function load() {
      current?.abort()
      const controller = new AbortController()
      current = controller
      try {
        const data = await communitiesApi.list()
        if (controller.signal.aborted) return
        setResult({ key: userId!, data })
        setError(false)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    const refresh = () => {
      if (document.visibilityState === "visible") void load()
    }
    window.addEventListener("focus", refresh)
    window.addEventListener(COMMUNITY_CHANGED_EVENT, refresh)
    return () => {
      current?.abort()
      window.removeEventListener("focus", refresh)
      window.removeEventListener(COMMUNITY_CHANGED_EVENT, refresh)
    }
  }, [userId, nonce])

  /** Use a fresh list an action already returned, without another request. */
  const replace = useCallback(
    (data: CommunitiesResponse) => {
      if (userId) setResult({ key: userId, data })
    },
    [userId],
  )
  const reload = useCallback(() => setNonce((n) => n + 1), [])
  const data = result && userId && result.key === userId ? result.data : null
  return { data, error, reload, replace }
}

/**
 * Bumps whenever any screen switches, joins or leaves a community. Add it to a crew
 * fetch's effect dependencies so that surface refetches for the community now shown.
 */
export function useCommunityVersion() {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((n) => n + 1)
    window.addEventListener(COMMUNITY_CHANGED_EVENT, bump)
    return () => window.removeEventListener(COMMUNITY_CHANGED_EVENT, bump)
  }, [])
  return version
}
