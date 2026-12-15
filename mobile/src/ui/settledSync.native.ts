/**
 * Keeps Reanimated from re-rendering React while the feed moves.
 *
 * Reanimated 4 copies the values of animated views that have come to rest back
 * into React every 500ms (its PropsRegistryGarbageCollector), as a React render
 * of each such view. While a React commit is on its way to the screen,
 * Reanimated holds back its own frame-by-frame updates, so anything an animated
 * style keeps in step with the scroll (an area header stopped under the chrome)
 * misses a frame or two and twitches, about twice a second.
 *
 * The feed calls `holdSettledSync` while it scrolls, and the copy waits until
 * the feed has been still for a moment. Nothing is lost meanwhile: Reanimated
 * keeps the values itself and applies them to any React commit that happens.
 */

type Collector = {
  syncPropsBackToReact: () => void
  intervalId: unknown
  registerInterval: () => void
  unregisterInterval: () => void
  __heldWhileScrolling?: boolean
}

/** How long after the last scroll the copy waits. */
const QUIET_MS = 400
let quietUntil = 0

/** The feed is moving: hold Reanimated's copy into React for a moment. */
export function holdSettledSync(): void {
  quietUntil = Date.now() + QUIET_MS
}

function install() {
  let collector: Collector | undefined
  try {
    // The same module Reanimated itself uses (Metro bundles Reanimated from its source).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    collector = require("react-native-reanimated/src/PropsRegistryGarbageCollector").PropsRegistryGarbageCollector
  } catch {
    return
  }
  if (!collector || typeof collector.syncPropsBackToReact !== "function" || collector.__heldWhileScrolling) return
  collector.__heldWhileScrolling = true
  const sync = collector.syncPropsBackToReact
  collector.syncPropsBackToReact = function syncWhenStill(this: Collector) {
    if (Date.now() < quietUntil) return
    sync.call(this)
  }
  // Its timer binds the method when it starts: restart one that is already running.
  if (collector.intervalId != null) {
    collector.unregisterInterval()
    collector.registerInterval()
  }
}

install()
