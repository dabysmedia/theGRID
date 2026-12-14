import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { authErrorResponse, AuthError } from "@/lib/auth/request"
import { clearUserSessionCookie, resolveRequestSession, revokeUserSessions } from "@/lib/user-session"

/** POST /api/auth/logout-all — signs this profile out on every device, this one included. */
export async function POST(req: NextRequest) {
  try {
    const session = await resolveRequestSession(req)
    if (!session) throw new AuthError("You're not signed in.", 401, "signed-out")
    const count = await revokeUserSessions(session.userId)
    const response = NextResponse.json({ success: true, signedOut: count }, { headers: { "Cache-Control": "no-store" } })
    clearUserSessionCookie(response)
    return response
  } catch (err) {
    return authErrorResponse(err, "logout-all")
  }
}
