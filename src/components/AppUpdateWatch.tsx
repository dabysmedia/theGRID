"use client"

import { useEffect } from "react"
import { apiFetch } from "@/lib/api-fetch"

/** Ask at most this often, however many times the app is brought back. */
const CHECK_GAP_MS = 60_000

/**
 * The installed app can sit in the background for days and come back on the
 * build it was opened with, which shows an old hub. Each time it returns to
 * the foreground, ask the server which build it runs; if that has moved on,
 * reload the hub. Only the hub: every other screen reaches the new build on
 * its next navigation anyway, and may hold something half typed.
 */
export function AppUpdateWatch({ build }: { build: string }) {
  useEffect(() => {
    let lastCheck = Date.now()
    let reloading = false

    async function check() {
      if (reloading || document.visibilityState !== "visible") return
      if (Date.now() - lastCheck < CHECK_GAP_MS) return
      lastCheck = Date.now()
      try {
        const response = await apiFetch("/api/build", { cache: "no-store" })
        if (!response.ok) return
        const { build: live } = (await response.json()) as { build?: unknown }
        if (typeof live !== "string" || !live || live === build) return
        // Never pull the page out from under an open sheet or a field being filled in.
        if (window.location.pathname !== "/") return
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
        reloading = true
        window.location.reload()
      } catch {
        // Offline: try again on the next return.
      }
    }

    const onReturn = () => void check()
    document.addEventListener("visibilitychange", onReturn)
    window.addEventListener("pageshow", onReturn)
    window.addEventListener("focus", onReturn)
    window.addEventListener("online", onReturn)
    return () => {
      document.removeEventListener("visibilitychange", onReturn)
      window.removeEventListener("pageshow", onReturn)
      window.removeEventListener("focus", onReturn)
      window.removeEventListener("online", onReturn)
    }
  }, [build])

  return null
}
