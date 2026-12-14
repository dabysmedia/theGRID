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
 * A view built ahead, out of sight (see `Arrival`: the hub builds Settings and
 * Habits that way), builds its parts only while the app is idle (`whenIdle`),
 * so building it never holds a tap back.
 *
 * A part keeps its own entrance, timed from the screen's arrival: `useDeferLag()`
 * says how late the part was built, `useArrivedAt()` when a screen built ahead
 * came into view (null until it does: its entrances wait for that), and
 * `lateBy` turns the two into how much of a staggered entrance's delay has
 * already gone by, so the cascade looks exactly as it does on a screen built
 * with the tap.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

import { whenIdle } from "~/ui/idle"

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

/**
 * When the screen came into view. `undefined`: it was built in view, with the
 * tap (the usual push). `null`: it is being built ahead, out of sight. A time:
 * when that screen built ahead came into view.
 */
const Arrival = createContext<number | null | undefined>(undefined)

/** Set by a screen or view that can be built ahead (`Screen`, the hub's Settings and Habits; see `useArrival`). */
export const ArrivalProvider = Arrival.Provider

/**
 * For a view built ahead, out of sight, and kept: `null` until `inView` first turns true, then the time
 * it did. Give it to `ArrivalProvider`.
 */
export function useArrival(inView: boolean): number | null {
  const [arrivedAt, setArrivedAt] = useState<number | null>(() => (inView ? Date.now() : null))
  useEffect(() => {
    if (inView && arrivedAt === null) setArrivedAt(Date.now())
  }, [inView, arrivedAt])
  return arrivedAt
}

/** How many milliseconds after its screen this part was built (0 outside a `Defer`). */
export function useDeferLag(): number {
  return useContext(Lag)
}

/** When this part's screen came into view: `null` while it is built ahead, out of sight (hold entrances back until then). */
export function useArrivedAt(): number | null | undefined {
  return useContext(Arrival)
}

/**
 * How much of an entrance's delay has already gone by: the part's build lag on
 * a screen built with the tap, the time since it came into view on one built
 * ahead. Read it in the effect that starts the entrance.
 */
export function lateBy(arrivedAt: number | null | undefined, lag: number): number {
  return arrivedAt == null ? lag : Math.max(0, Date.now() - arrivedAt)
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
  const outOfSight = useContext(Arrival) === null
  useEffect(() => {
    if (lag != null) return
    const build = () => setLag(Date.now() - askedAt)
    // Out of sight it waits for the app to be idle; once the screen is in view, the rest come a frame apart.
    return outOfSight ? whenIdle(build) : enqueue(build)
  }, [lag, askedAt, outOfSight])
  if (lag == null) return fallback
  return <Lag.Provider value={lag}>{children}</Lag.Provider>
}
