/**
 * Whether the hub is showing the profile in place of its feed. The profile is
 * not a screen of its own: the hub keeps its feed mounted (scroll, open areas
 * and all) and lays the profile over it, and the header's wordmark turns into
 * the way back. Anything that wants the profile shown says so here; the hub
 * listens.
 *
 *   const shown = useProfileShown()
 *   profileView.show() / profileView.hide() / profileView.toggle()
 *
 * From another screen, `showProfileInHub()` shows it and goes back to
 * the hub (dismissing what is on top, or replacing the screen when the hub is
 * not under it, as from a deep link).
 */
import { router } from "expo-router"
import { useSyncExternalStore } from "react"

let shown = false
const listeners = new Set<() => void>()

function set(next: boolean) {
  if (shown === next) return
  shown = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const read = () => shown

export const profileView = {
  show: () => set(true),
  hide: () => set(false),
  toggle: () => set(!shown),
  isShown: read,
}

/** True while the hub shows the profile. */
export function useProfileShown(): boolean {
  return useSyncExternalStore(subscribe, read, read)
}

/** Show the profile in the hub and go back to the hub from wherever this is called. */
export function showProfileInHub() {
  set(true)
  router.dismissTo("/")
}
