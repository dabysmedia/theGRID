"use client"

import { useCallback, useEffect, useState } from "react"
import { useUser } from "@/context/UserContext"
import {
  APP_PREFERENCES_CHANGED_EVENT,
  DEFAULT_APP_PREFERENCES,
  readAppPreferences,
  writeAppPreferences,
  type AppPreferences,
} from "@/lib/app-preferences"

/** The active profile's app experience preferences, live across components and tabs. */
export function useAppPreferences() {
  const { user } = useUser()
  const userId = user?.id ?? null
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_APP_PREFERENCES)

  useEffect(() => {
    const sync = () => setPrefs(readAppPreferences(userId))
    sync()
    window.addEventListener(APP_PREFERENCES_CHANGED_EVENT, sync)
    window.addEventListener("storage", sync)
    return () => {
      window.removeEventListener(APP_PREFERENCES_CHANGED_EVENT, sync)
      window.removeEventListener("storage", sync)
    }
  }, [userId])

  const update = useCallback(
    (patch: Partial<AppPreferences>) => {
      if (userId) writeAppPreferences(userId, patch)
    },
    [userId],
  )

  return { prefs, update, ready: userId != null }
}

/** Hold a screen wake lock while `active`, re-acquiring it when the tab becomes visible again. */
export function useScreenWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = async () => {
      if (document.visibilityState !== "visible" || lock) return
      try {
        const next = await navigator.wakeLock.request("screen")
        if (cancelled) {
          void next.release()
          return
        }
        lock = next
        next.addEventListener("release", () => {
          if (lock === next) lock = null
        })
      } catch {
        // Denied (battery saver, unsupported context) — nothing to do.
      }
    }
    void acquire()
    document.addEventListener("visibilitychange", acquire)
    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", acquire)
      void lock?.release()
      lock = null
    }
  }, [active])
}
