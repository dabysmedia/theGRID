/**
 * Apple Health syncs by itself while the app is in use: at sign-in or launch, and each time the
 * app comes back to the foreground (at most every 15 minutes, see `syncAppleHealthIfOn`). Only
 * where this iPhone was set to send this profile's Apple Health; otherwise it does nothing.
 * When something came in, every screen reloads so the hub shows it.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import { AppState, Platform } from "react-native"

import { syncAppleHealthIfOn } from "~/features/health/appleHealth"
import { useSession } from "~/session/SessionContext"

export function AppleHealthAutoSync() {
  const { state } = useSession()
  const client = useQueryClient()
  const userId = state.status === "signedIn" ? state.user.id : null

  useEffect(() => {
    if (!userId || Platform.OS !== "ios") return
    const run = () =>
      void syncAppleHealthIfOn().then((sent) => {
        if (sent) void client.invalidateQueries({ queryKey: ["api"] })
      })
    run()
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") run()
    })
    return () => subscription.remove()
  }, [userId, client])

  return null
}
