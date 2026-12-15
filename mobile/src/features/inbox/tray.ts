/**
 * Opens and closes the bell's tray (InboxTray), which drops down from the hub's header. The bell
 * toggles it; anything that leaves the feed closes it.
 */
import { useSyncExternalStore } from "react"

let open = false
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
}

/** Whether the tray is down. */
export function useInboxTrayOpen(): boolean {
  return useSyncExternalStore(subscribe, read, read)
}
