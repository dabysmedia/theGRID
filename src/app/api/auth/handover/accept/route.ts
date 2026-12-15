import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { isAppHandoverRequest, readHandoverToken } from "@/lib/auth/handover"
import { authErrorResponse, AuthError, readJson } from "@/lib/auth/request"
import { resolveSession, sessionCookieExpiry, setUserSessionCookie } from "@/lib/user-session"

/**
 * POST /api/auth/handover/accept { token } — the app, on its new address, hands over the session
 * it had on the old one; this answers with that same session as a cookie for this address.
 * iOS app only; see src/lib/auth/handover.ts.
 */
export async function POST(req: NextRequest) {
  try {
    if (!isAppHandoverRequest(req.headers)) {
      throw new AuthError("Only the theGRID app can do this.", 403, "app-only")
    }
    const token = readHandoverToken((await readJson(req)).token)
    const session = token ? await resolveSession(token) : null
    if (!token || !session) throw new AuthError("That session has ended. Sign in again.", 401, "signed-out")
    console.info(`[auth handover] accepted user=${session.userId} method=${session.method} client=${session.client}`)
    const response = NextResponse.json(
      { success: true, userId: session.userId },
      { headers: { "Cache-Control": "no-store" } },
    )
    setUserSessionCookie(response, {
      token,
      expiresAt: session.expiresAt,
      cookieExpiresAt: sessionCookieExpiry(session),
    })
    return response
  } catch (err) {
    return authErrorResponse(err, "handover accept")
  }
}
