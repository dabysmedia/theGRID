"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { apiFetch } from "@/lib/api-fetch"
import { useActiveDate } from "@/context/DateContext"
import { useUser } from "@/context/UserContext"
import type { ProgressSnapshot } from "@/lib/grid-progress"

export function useGridProgress() {
  const { activeDate } = useActiveDate()
  const { user } = useUser()
  const [result, setResult] = useState<{
    userId: string
    date: string
    snapshot: ProgressSnapshot
  } | null>(null)
  const controller = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      const userId = user?.id
      if (!userId) return
      controller.current?.abort()
      const request = new AbortController()
      controller.current = request
      if (!opts?.silent) setLoading(true)
      try {
        const res = await apiFetch(`/api/progress?d=${activeDate}&_ts=${Date.now()}`, {
          cache: "no-store",
          signal: request.signal,
        })
        if (res.ok) {
          const snapshot = (await res.json()) as ProgressSnapshot
          if (!request.signal.aborted) setResult({ userId, date: activeDate, snapshot })
        }
      } catch {
        // DB not ready
      } finally {
        if (!request.signal.aborted) setLoading(false)
      }
    },
    [activeDate, user?.id],
  )

  useEffect(() => {
    void refresh()
    return () => controller.current?.abort()
  }, [refresh])

  useEffect(() => {
    function onLogSaved(event: Event) {
      const silent =
        event instanceof CustomEvent &&
        Boolean((event.detail as { silent?: unknown } | undefined)?.silent)
      void refresh({ silent })
    }
    window.addEventListener("grid:log-saved", onLogSaved)
    window.addEventListener("grid:goals-updated", onLogSaved)
    return () => {
      window.removeEventListener("grid:log-saved", onLogSaved)
      window.removeEventListener("grid:goals-updated", onLogSaved)
    }
  }, [refresh])

  const snapshot =
    result && result.userId === user?.id && result.date === activeDate ? result.snapshot : null
  return { snapshot, loading, refresh }
}
