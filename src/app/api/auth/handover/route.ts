import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { isAppHandoverRequest } from "@/lib/auth/handover"
import { authErrorResponse, AuthError } from "@/lib/auth/request"
import { resolveSession, USER_SESSION_COOKIE } from "@/lib/user-session"

/**
 * POST /api/auth/handover — the app, on the address it used to talk to, asks for its own session
 * token so it can hand it to the new address (`/api/auth/handover/accept`). iOS app only; see
 * src/lib/auth/handover.ts.
 */
export async function POST(req: NextRequest) {
  try {
    if (!isAppHandoverRequest(req.headers)) {
      throw new AuthError("Only the theGRID app can do this.", 403, "app-only")
    }
    const token = req.cookies.get(USER_SESSION_COOKIE)?.value
    const session = await resolveSession(token)
    if (!token || !session) throw new AuthError("You're not signed in.", 401, "signed-out")
    console.info(`[auth handover] given user=${session.userId} method=${session.method} client=${session.client}`)
    return NextResponse.json({ token, userId: session.userId }, { headers: { "Cache-Control": "no-store" } })
  } catch (err) {
    return authErrorResponse(err, "handover")
  }
}
