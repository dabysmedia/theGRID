/**
 * Opens and closes the bell's tray (InboxTray), which drops down from the hub's header. The bell
 * toggles it; anything that leaves the feed closes it. A live banner (~/realtime) can ask for it
 * from anywhere: `openFromAnywhere` brings the hub's feed back first and opens the tray on it.
 */
import { router } from "expo-router"
import { useSyncExternalStore } from "react"

import { hubView } from "~/features/hub/hubView"

let open = false
/** Asked for while the hub showed something else: opens once the feed is back. */
let openOnFeed = false
const listeners = new Set<() => void>()

function set(next: boolean) {
  if (open === next) return
  open = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const read = () => open

export const inboxTray = {
  open: () => set(true),
  close: () => set(false),
  toggle: () => set(!open),
  /** The hub's view changed (the hub calls this): the tray goes up, unless it was asked for on the feed. */
  viewChanged: (onFeed: boolean) => {
    const wanted = openOnFeed && onFeed
    openOnFeed = false
    set(wanted)
  },
  /** Back to the hub's feed from any screen or view, with the tray down. */
  openFromAnywhere: () => {
    if (router.canDismiss()) router.dismissTo("/")
    if (hubView.current() === "feed") {
      set(true)
      return
    }
    openOnFeed = true
    hubView.show("feed")
  },
}

/** Whether the tray is down. */
export function useInboxTrayOpen(): boolean {
  return useSyncExternalStore(subscribe, read, read)
}
