"use client"

import { useEffect, useState } from "react"
import { apiFetch } from "@/lib/api-fetch"
import { useCommunityVersion } from "@/components/communities/useCommunities"
import type { CommunityMonth } from "@/lib/community"
import type { GradeSuggestion } from "@/lib/grade-suggestion"
import type { WeightAnalytics } from "@/lib/weight-projection"
import type { WeightTrendInsight, WeightTrendPoint } from "@/lib/weight-trend"

export type GradeSuggestionResponse = { day: string; suggestion: GradeSuggestion | null }

/**
 * The Community month payload (calendar grades, members, daily standings) plus
 * the viewer's private "what gets me the next grade" suggestion, for the hub's
 * grade hero. Refreshes the same way the Community board does: on focus, after
 * a log is saved, and once a minute while visible.
 */
export function useCommunityMonth(month: string, userId: string | null | undefined) {
  const [result, setResult] = useState<{ key: string; data: CommunityMonth } | null>(null)
  const [error, setError] = useState(false)
  const [suggestion, setSuggestion] = useState<GradeSuggestionResponse | null>(null)
  // Switching community refetches the month for the one now shown.
  const communityVersion = useCommunityVersion()

  useEffect(() => {
    if (!userId) return
    let controller: AbortController | null = null
    async function load() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      try {
        const [monthRes, suggestionRes] = await Promise.all([
          apiFetch("/api/community?month=" + month, { cache: "no-store", signal: request.signal }),
          apiFetch("/api/grade-suggestion", { cache: "no-store", signal: request.signal }).catch(
            () => null,
          ),
        ])
        if (!monthRes.ok) throw new Error("Request failed")
        const data: CommunityMonth = await monthRes.json()
        const nextSuggestion: GradeSuggestionResponse | null = suggestionRes?.ok
          ? await suggestionRes.json()
          : null
        if (request.signal.aborted) return
        setResult({ key: userId + ":" + month, data })
        setSuggestion(nextSuggestion)
        setError(false)
      } catch {
        if (!request.signal.aborted) setError(true)
      }
    }
    void load()
    const refresh = () => {
      if (document.visibilityState === "visible") void load()
    }
    window.addEventListener("focus", refresh)
    window.addEventListener("grid:log-saved", refresh)
    document.addEventListener("visibilitychange", refresh)
    const interval = window.setInterval(refresh, 60_000)
    return () => {
      controller?.abort()
      window.removeEventListener("focus", refresh)
      window.removeEventListener("grid:log-saved", refresh)
      document.removeEventListener("visibilitychange", refresh)
      window.clearInterval(interval)
    }
  }, [month, userId, communityVersion])

  // Keep showing the previous month's payload while the next one loads, but never
  // another profile's.
  const data = result && userId && result.key.startsWith(userId + ":") ? result.data : null
  return { data, error, suggestion }
}

export type VitalsDay = {
  restingHeartRate: number | null
  hrvMs: number | null
  hrAvg: number | null
  hrMin: number | null
  hrMax: number | null
  /** Heart-rate samples across the 5am→5am tracking day. */
  samples: Array<{ time: string; bpm: number }>
  trend14: Array<{ date: string; restingHeartRate: number | null; hrvMs: number | null }>
  lastSyncAt: string | null
  hasConnection: boolean
}

/** The viewed day's heart data (resting / average / peak, HRV, samples) for the hub's heart card. */
export function useVitalsDay(date: string, userId: string | null | undefined) {
  const [result, setResult] = useState<{ key: string; data: VitalsDay | null } | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const key = userId + ":" + date
    const load = () => {
      void apiFetch(`/api/vitals?date=${date}`, { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<VitalsDay>) : null))
        .then((data) => {
          if (!cancelled) setResult({ key, data })
        })
        .catch(() => {
          if (!cancelled) setResult({ key, data: null })
        })
    }
    load()
    const refresh = () => {
      if (document.visibilityState === "visible") load()
    }
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      cancelled = true
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [date, userId])

  const ready = result != null && result.key === userId + ":" + date
  return { data: ready ? result.data : null, ready }
}

export type WeightFeed = {
  unit: string
  /** Goal weight; null when none is set. */
  target: number | null
  /** Weight the goal was started from; null when unknown. */
  startValue: number | null
  /** Daily series: weigh-ins plus the smoothed trend. */
  points: WeightTrendPoint[]
  insight: WeightTrendInsight | null
  analytics: WeightAnalytics | null
}

/**
 * The weight trend, rate and projection for the hub's weight card: the same
 * payload the focused Weight panel reads, so the two never disagree.
 */
export function useWeightFeed(userId: string | null | undefined) {
  const [result, setResult] = useState<{ key: string; data: WeightFeed | null } | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const load = () => {
      void apiFetch("/api/weight", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (cancelled) return
          const data: WeightFeed | null = body
            ? {
                unit: typeof body.unit === "string" ? body.unit : "lbs",
                target: typeof body.target === "number" && body.target > 0 ? body.target : null,
                startValue: typeof body.startValue === "number" ? body.startValue : null,
                points: Array.isArray(body.trend?.points) ? body.trend.points : [],
                insight: body.trend?.insight ?? null,
                analytics: body.analytics ?? null,
              }
            : null
          setResult({ key: userId, data })
        })
        .catch(() => {
          if (!cancelled) setResult({ key: userId, data: null })
        })
    }
    load()
    const refresh = () => {
      if (document.visibilityState === "visible") load()
    }
    window.addEventListener("focus", refresh)
    window.addEventListener("grid:log-saved", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      cancelled = true
      window.removeEventListener("focus", refresh)
      window.removeEventListener("grid:log-saved", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [userId])

  const ready = result != null && result.key === userId
  return { data: ready ? result.data : null, ready }
}
