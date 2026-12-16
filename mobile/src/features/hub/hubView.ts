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
 * Someone else's profile is a view too ("person"): `openPerson(id)` shows it in place of whatever
 * is in front (the feed, your profile), laid out like your own. Back always goes to the hub; the
 * header's avatar (still yours) is the way to your own profile.
 *
 * From another screen, `showInHub(view)` shows it and goes back to the hub
 * (dismissing what is on top, or replacing the screen when the hub is not
 * under it, as from a deep link).
 */
import { router } from "expo-router"
import { useSyncExternalStore } from "react"

export type HubView = "feed" | "profile" | "settings" | "habits" | "person"

let view: HubView = "feed"
/** Whose profile the "person" view shows. */
let personId: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

function set(next: HubView) {
  if (view === next) return
  view = next
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const read = () => view
const readPerson = () => personId

/**
 * The view one step back: Settings goes back to the profile, everything else (someone's profile
 * included, wherever it was opened from) to the feed.
 */
export function backFrom(current: HubView): HubView {
  return current === "settings" ? "profile" : "feed"
}

export const hubView = {
  show: set,
  back: () => set(backFrom(view)),
  current: read,
}

/** Shows someone's profile in the hub, laid out like your own. Your own id shows your own profile. */
export function openPerson(id: string, selfId?: string) {
  if (selfId && id === selfId) {
    set("profile")
    return
  }
  if (personId !== id) {
    personId = id
    emit()
  }
  set("person")
}

/** Whose profile the "person" view shows (the last one opened). */
export function useViewedPerson(): string | null {
  return useSyncExternalStore(subscribe, readPerson, readPerson)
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
