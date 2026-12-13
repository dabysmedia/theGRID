/**
 * A started workout lives until it is finished or discarded: any other route
 * bounces back to the Workouts screen while an active session exists. Port of
 * src/components/ActiveWorkoutGuard.tsx. Renders nothing; mount it once inside
 * the session provider and the router (the root layout), as the web does.
 */
import { usePathname, useRouter } from "expo-router"
import { useEffect } from "react"

import { apiJson } from "~/api/client"
import { useSession } from "~/session/SessionContext"

export function ActiveWorkoutGuard() {
  const pathname = usePathname()
  const router = useRouter()
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null

  useEffect(() => {
    if (!userId || pathname === "/workouts") return
    let cancelled = false
    apiJson<unknown>(`/api/workout-sessions?status=active&_=${Date.now()}`)
      .then((rows) => {
        if (cancelled || !Array.isArray(rows) || rows.length === 0) return
        router.push("/workouts")
      })
      .catch(() => {
        /* never block navigation on a failed check */
      })
    return () => {
      cancelled = true
    }
  }, [pathname, router, userId])

  return null
}
