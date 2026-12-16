/**
 * Push notifications for the signed-in profile (./push.ts): asks iOS once, keeps the server's copy
 * of this phone's token current (at sign-in and whenever the app comes back), and takes a tapped
 * notification where it's answered, as the live banner does: the bell for a request or invite, the
 * person's profile for an accepted request. Mounted once, at the root.
 */
import * as Notifications from "expo-notifications"
import { router } from "expo-router"
import { useEffect } from "react"
import { AppState } from "react-native"

import { openPerson } from "~/features/hub/hubView"
import { inboxTray } from "~/features/inbox/tray"
import { SOCIAL_KINDS, askPushOnce, registerPushDevice } from "~/features/push/push"
import { useSession } from "~/session/SessionContext"

// In the foreground, friends and communities are the live banner's job; reminders show as usual.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const kind = notification.request.content.data?.kind
    const social = typeof kind === "string" && SOCIAL_KINDS.has(kind)
    return { shouldShowBanner: !social, shouldShowList: true, shouldPlaySound: !social, shouldSetBadge: false }
  },
})

/** Waits for the first screen to settle before iOS's sheet or a tapped notification's screen. */
const SETTLE_MS = 1_200

/** Tapped notifications already handled (the cold-start one is also reported by the listener). */
const handled = new Set<string>()

function open(response: Notifications.NotificationResponse, selfId: string) {
  const id = response.notification.request.identifier
  if (handled.has(id)) return
  handled.add(id)
  const data = (response.notification.request.content.data ?? {}) as { kind?: unknown; fromId?: unknown }
  if (data.kind === "friend-accepted" && typeof data.fromId === "string") {
    if (router.canDismiss()) router.dismissTo("/")
    openPerson(data.fromId, selfId)
  } else if (data.kind === "friend-request" || data.kind === "community-invite" || data.kind === "join-request") {
    inboxTray.openFromAnywhere()
  }
  // Reminders and the rest just open the app where it was.
}

export function PushSetup() {
  const { state } = useSession()
  const userId = state.status === "signedIn" ? state.user.id : null

  useEffect(() => {
    if (!userId) return
    let live = true
    const settle = setTimeout(() => {
      void (async () => {
        await askPushOnce().catch(() => "unavailable")
        if (live) await registerPushDevice(userId)
        const last = Notifications.getLastNotificationResponse()
        if (live && last) open(last, userId)
      })()
    }, SETTLE_MS)
    const taps = Notifications.addNotificationResponseReceivedListener((response) => open(response, userId))
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void registerPushDevice(userId)
    })
    return () => {
      live = false
      clearTimeout(settle)
      taps.remove()
      appState.remove()
    }
  }, [userId])

  return null
}
