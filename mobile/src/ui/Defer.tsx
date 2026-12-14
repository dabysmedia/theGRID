/**
 * Builds part of a screen a beat after the rest, so a pushed screen slides in
 * at once instead of waiting for everything on it to be built (Settings took
 * most of a second on a phone before it could move: three thousand components
 * in one go). Parts are built in order, one per frame, while the push plays;
 * whatever is on screen first stays outside a `Defer` and arrives with the push.
 *
 *   <SectionCard index={1}>…</SectionCard>
 *   <Defer><SectionCard index={2}>…</SectionCard></Defer>
 *
 * A part keeps its own entrance. `useDeferLag()` tells it how late it was
 * built, so a staggered entrance can stay timed from the screen's arrival
 * (`delay - lag`) and the cascade looks exactly as it did.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

/** Parts waiting to be built, oldest first. */
const waiting: (() => void)[] = []
let frame: number | null = null

function buildNext() {
  frame = null
  waiting.shift()?.()
  if (waiting.length > 0) frame = requestAnimationFrame(buildNext)
}

function enqueue(build: () => void): () => void {
  waiting.push(build)
  if (frame == null) frame = requestAnimationFrame(buildNext)
  return () => {
    const at = waiting.indexOf(build)
    if (at >= 0) waiting.splice(at, 1)
  }
}

const Lag = createContext(0)

/** How many milliseconds after its screen this part was built (0 outside a `Defer`). */
export function useDeferLag(): number {
  return useContext(Lag)
}

export function Defer({
  children,
  fallback = null,
  immediate = false,
}: {
  children: ReactNode
  fallback?: ReactNode
  /**
   * Built with the screen after all (the first rows of a list): a list can
   * wrap every row the same way, so a row that moves up when one above it is
   * removed is never rebuilt.
   */
  immediate?: boolean
}) {
  const [askedAt] = useState(() => Date.now())
  const [lag, setLag] = useState<number | null>(immediate ? 0 : null)
  useEffect(() => {
    if (lag != null) return
    return enqueue(() => setLag(Date.now() - askedAt))
  }, [lag, askedAt])
  if (lag == null) return fallback
  return <Lag.Provider value={lag}>{children}</Lag.Provider>
}
