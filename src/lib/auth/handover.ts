/*
 * Session hand-over between the server's own addresses (2026-12-14: the app moves from itslos.com
 * to api.thegridfit.com). The app's session is the `thegrid_session` cookie, and iOS keeps a
 * cookie for the host that set it, so a phone that starts talking to the new address arrives
 * with no session. Once, at launch, the app asks the old address for its own session token
 * (`POST /api/auth/handover`) and gives it to the new address (`POST /api/auth/handover/accept`),
 * which sets the same session as a cookie there. Same session, same profile, same expiry: nobody
 * signs in again, and signing out on either address ends it on both.
 */

/**
 * Only the iOS app may use the hand-over. A browser always marks its requests: every POST carries
 * `Origin`, and fetches carry `Sec-Fetch-*`. Script on a page can't remove those, so no page, not
 * even one on this site, can read a session token out of the hand-over or plant one in a browser.
 * React Native's networking on iOS sends neither.
 */
export function isAppHandoverRequest(headers: Headers): boolean {
  if (headers.get("x-grid-client")?.trim().toLowerCase() !== "ios") return false
  return !headers.has("origin") && !headers.has("sec-fetch-site") && !headers.has("sec-fetch-mode")
}

/** A session token as the server issues them (32 random bytes, base64url), or null. */
export function readHandoverToken(value: unknown): string | null {
  if (typeof value !== "string") return null
  const token = value.trim()
  return /^[A-Za-z0-9_-]{20,200}$/.test(token) ? token : null
}
