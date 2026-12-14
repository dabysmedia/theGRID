/**
 * Settings and Habits, built ahead, out of sight, so the first tap on either
 * is instant (each took the JS thread for one to two seconds when it was built
 * with the tap on a phone running a dev build). The router keeps a preloaded
 * screen mounted behind the hub and a push takes that same screen, already
 * built. One is built at a time, while the app is idle (`whenIdle`): Settings
 * first (it opens from the profile, built just before it), Habits last (the
 * least used). A pushed screen is taken down when it is closed, so whichever
 * was closed is built again the same way once the hub is back; it opens where
 * it was left (`useKeptScroll`).
 */
import { router, useNavigation, type Href } from "expo-router"
import { useEffect } from "react"

import { idleJobsWaiting, whenIdle } from "~/ui/idle"

/** In the order they are built. `name` is the route's name in the root stack. */
const SCREENS: { name: string; href: Href }[] = [
  { name: "settings", href: { pathname: "/settings", params: { from: "profile" } } },
  { name: "habits", href: "/habits" },
]
/** Breathing room after the hub comes back, or after the last screen was built, before the next one. */
const GAP_MS = 1500

export function usePrebuiltScreens(start: boolean) {
  const navigation = useNavigation()
  useEffect(() => {
    if (!start) return
    let cancel: (() => void) | null = null
    const missing = () => {
      const routes = navigation.getState()?.routes ?? []
      return SCREENS.find((screen) => !routes.some((route) => route.name === screen.name))
    }
    const next = () => {
      cancel?.()
      cancel = null
      if (!navigation.isFocused() || !missing()) return
      cancel = whenIdle(() => {
        cancel = null
        const screen = missing()
        if (!navigation.isFocused() || !screen) return
        // The last screen's parts are still being built: they go first.
        if (idleJobsWaiting() > 0) {
          next()
          return
        }
        router.prefetch(screen.href)
        next()
      }, GAP_MS)
    }
    next()
    // Back on the hub: whichever screen was closed is built again.
    const off = navigation.addListener("focus", next)
    return () => {
      off()
      cancel?.()
    }
  }, [start, navigation])
}
