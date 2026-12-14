/**
 * What the hub shows in place of its feed. The profile, Settings and Habits
 * are not screens of their own: the hub keeps its feed mounted (scroll, open
 * areas and all) and lays the view over it, and the header's wordmark turns
 * into the way back. Two tiers: the profile and Habits replace the feed,
 * Settings replaces the profile (it is always opened from it, and goes back to
 * it). Anything that wants a view shown says so here; the hub listens.
 *
 *   const view = useHubView()
 *   hubView.show("settings") / hubView.back()
 *
 * From another screen, `showInHub(view)` shows it and goes back to the hub
 * (dismissing what is on top, or replacing the screen when the hub is not
 * under it, as from a deep link).
 */
import { router } from "expo-router"
import { useSyncExternalStore } from "react"

export type HubView = "feed" | "profile" | "settings" | "habits"

let view: HubView = "feed"
const listeners = new Set<() => void>()

function set(next: HubView) {
  if (view === next) return
  view = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const read = () => view

/** The view one step back: Settings goes back to the profile, everything else to the feed. */
export function backFrom(current: HubView): HubView {
  return current === "settings" ? "profile" : "feed"
}

export const hubView = {
  show: set,
  back: () => set(backFrom(view)),
  current: read,
}

/** What the hub is showing. */
export function useHubView(): HubView {
  return useSyncExternalStore(subscribe, read, read)
}

/** Show `next` in the hub and go back to the hub from wherever this is called. */
export function showInHub(next: HubView) {
  set(next)
  router.dismissTo("/")
}
