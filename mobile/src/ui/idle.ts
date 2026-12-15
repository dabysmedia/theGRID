/**
 * Work that can wait for a moment nobody is using the app: screens built
 * ahead, out of sight (the profile, Settings, Habits), so the first tap on
 * them is instant. Building one still takes the JS thread for a beat (a tenth
 * to a third of a second on a phone running a dev build), so that beat must
 * never land under a finger: a job runs only once no finger has been on the
 * screen for a while, the app is in front and the last frame came on time.
 * Jobs run one at a time, oldest first, with a free frame between two.
 *
 * The root view reports touches here (`touchStarted` / `touchEnded`, on its
 * touch events: they bubble from wherever the finger is, without taking part
 * in who handles it).
 */
import { startTransition, useEffect, useState } from "react"
import { AppState, type GestureResponderEvent } from "react-native"

/** How long the screen has to be left alone before anything is built. A flung scroll has mostly settled by then. */
const QUIET_MS = 1200
/** A frame that took longer than this means the JS thread is still busy with something. */
const FRAME_SLACK_MS = 34

let fingerDown = false
let lastTouch = Date.now()

/** The root view's onTouchStart. */
export function touchStarted() {
  lastTouch = Date.now()
  fingerDown = true
}

/** The root view's onTouchEnd and onTouchCancel (a scroll taking over cancels the touch). */
export function touchEnded(event: GestureResponderEvent) {
  lastTouch = Date.now()
  fingerDown = (event.nativeEvent.touches?.length ?? 0) > 0
}

const jobs: (() => void)[] = []
let timer: ReturnType<typeof setTimeout> | null = null
let frame: number | null = null

function schedule(wait: number) {
  if (timer != null || frame != null) return
  timer = setTimeout(check, wait)
}

function check() {
  timer = null
  if (jobs.length === 0) return
  const quietFor = Date.now() - lastTouch
  if (fingerDown || quietFor < QUIET_MS || AppState.currentState !== "active") {
    schedule(Math.max(150, QUIET_MS - quietFor))
    return
  }
  // Two frames in a row that come on time: nothing else is holding the thread.
  let previous = 0
  const tick = (now: number) => {
    frame = null
    if (fingerDown || Date.now() - lastTouch < QUIET_MS) {
      schedule(150)
      return
    }
    if (previous === 0 || now - previous > FRAME_SLACK_MS) {
      previous = now
      frame = requestAnimationFrame(tick)
      return
    }
    jobs.shift()?.()
    // What the job set off renders before the next one is considered.
    if (jobs.length > 0) schedule(0)
  }
  frame = requestAnimationFrame(tick)
}

/**
 * Runs `job` the next time the app is idle (after `wait` ms at the earliest).
 * Returns a function that takes it back if it has not run yet.
 */
export function whenIdle(job: () => void, wait = 0): () => void {
  // Its own entry, so taking it back never takes another call's.
  const entry = () => job()
  let queued = false
  const enqueue = () => {
    queued = true
    jobs.push(entry)
    schedule(0)
  }
  const delay = wait > 0 ? setTimeout(enqueue, wait) : null
  if (delay == null) enqueue()
  return () => {
    if (delay != null) clearTimeout(delay)
    if (!queued) return
    const at = jobs.indexOf(entry)
    if (at >= 0) jobs.splice(at, 1)
  }
}

/** How many jobs are waiting their turn. */
export function idleJobsWaiting(): number {
  return jobs.length
}

/**
 * `value`, caught up only while the app is idle (and then as a transition,
 * which gives way to anything urgent). For what is built ahead, out of sight:
 * keeping it current never costs a frame under a finger, and by the time it is
 * shown it has long caught up, so showing it costs nothing. `live` (it is
 * being shown) follows `value` at once instead, and keeps the settled value
 * with it, so hiding it again never steps it back.
 */
export function useIdleValue<T>(value: T, live = false): T {
  const [settled, setSettled] = useState(value)
  if (live && !Object.is(settled, value)) setSettled(value)
  useEffect(() => {
    if (live || Object.is(settled, value)) return
    return whenIdle(() => startTransition(() => setSettled(value)))
  }, [value, settled, live])
  return live ? value : settled
}
