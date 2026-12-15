const STORAGE_KEY = "theGRID_activeUser"

function getActiveUserId(): string | null {
  if (typeof window === "undefined") return null
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v) {
      const parsed = JSON.parse(v) as { id?: string }
      return parsed.id ?? null
    }
  } catch {}
  return null
}

/*
 * Session changes on this device (sign-in, unlock, claim, sign-out) and the 401s around them.
 *
 * A 401 means "the cookie this request carried is no good". It says nothing about a cookie set
 * after the request went out, so a 401 that comes back after a sign-in must not sign the new
 * session out. Every session change bumps `generation` when it starts and again when it ends;
 * a 401 only counts if nothing changed while its request was out. Changes also run one at a
 * time, so a sign-out still on its way can't clear the cookie of a sign-in that follows it.
 */
let generation = 0
let changesInFlight = 0
let queue: Promise<unknown> = Promise.resolve()

/** Ticks whenever this device's session may have changed; compare before and after a request. */
export function sessionGeneration(): number {
  return generation
}

/** Marks a session change that happened outside `changeSession` (another tab signing in or out). */
export function markSessionChanged(): void {
  generation += 1
}

/** True if no session change started or ran since `sessionGeneration()` read `sentAt`. */
export function isSessionCurrent(sentAt: number): boolean {
  return changesInFlight === 0 && generation === sentAt
}

/** Resolves once no session change is running. Never await it inside a `changeSession` task. */
export async function sessionSettled(): Promise<void> {
  while (changesInFlight > 0) await queue
}

/**
 * Runs a request that sets or clears the session cookie: after any change already running, and
 * with 401s from requests that overlap it ignored. The task should be just that request; one that
 * waits on `sessionSettled` (refreshUsers does) would wait on itself.
 */
export function changeSession<T>(task: () => Promise<T>): Promise<T> {
  changesInFlight += 1
  generation += 1
  const run = queue.then(task)
  queue = run.then(
    () => undefined,
    () => undefined,
  )
  return run.finally(() => {
    generation += 1
    changesInFlight -= 1
  })
}

/** Tells the app the signed-in session is gone (UserContext signs this device out). */
export function reportSessionExpired(): void {
  if (typeof window === "undefined" || !getActiveUserId()) return
  window.dispatchEvent(new CustomEvent("grid:session-expired"))
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const userId = getActiveUserId()
  const sentAt = generation
  const headers = new Headers(init?.headers)
  if (userId) headers.set("x-user-id", userId)
  // The server keeps the profile's time zone from this (src/lib/user-time-zone.ts).
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (zone) headers.set("x-time-zone", zone)
  } catch {}
  const response = await fetch(input, { ...init, headers, credentials: "same-origin" })
  // Only a signed-in request whose session is still the current one can say it expired.
  if (response.status === 401 && userId && isSessionCurrent(sentAt) && getActiveUserId() === userId) {
    reportSessionExpired()
  }
  return response
}
