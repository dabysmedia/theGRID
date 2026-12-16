import "server-only"

import type { LiveEvent } from "@/lib/realtime/types"

/**
 * Who is listening, per profile: one listener per open `/api/events` stream. It lives in this
 * process's memory, which is enough because the server is one process: the database is a SQLite
 * file on one Railway volume, so the service can't run a second replica. If that ever changes,
 * this needs a shared channel between them.
 *
 * Kept on `globalThis` so every route bundle, and dev's hot reloads, share the one map.
 */
type Listener = (event: LiveEvent) => void
type Bus = Map<string, Set<Listener>>

const KEY = "__thegridLiveBus"

function bus(): Bus {
  const scope = globalThis as typeof globalThis & { [KEY]?: Bus }
  scope[KEY] ??= new Map()
  return scope[KEY]
}

/** Listens for `userId`'s events until the returned function is called. */
export function subscribeLive(userId: string, listener: Listener): () => void {
  const listeners = bus()
  let set = listeners.get(userId)
  if (!set) {
    set = new Set()
    listeners.set(userId, set)
  }
  set.add(listener)
  return () => {
    const current = listeners.get(userId)
    if (!current) return
    current.delete(listener)
    if (current.size === 0) listeners.delete(userId)
  }
}

/** Sends `event` to every open stream of each profile (each once). Returns how many streams got it. */
export function publishLive(userIds: Iterable<string | null | undefined>, event: LiveEvent): number {
  let delivered = 0
  for (const userId of new Set(userIds)) {
    if (!userId) continue
    for (const listener of [...(bus().get(userId) ?? [])]) {
      try {
        listener(event)
        delivered += 1
      } catch (err) {
        console.error("[live] listener failed", err)
      }
    }
  }
  return delivered
}

/** How many streams `userId` has open. */
export function liveStreamCount(userId: string): number {
  return bus().get(userId)?.size ?? 0
}
