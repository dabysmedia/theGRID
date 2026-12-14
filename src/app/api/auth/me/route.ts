import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { accountStatus } from "@/lib/auth/accounts"
import { authErrorResponse, AuthError } from "@/lib/auth/request"
import { resolveRequestSession } from "@/lib/user-session"

/**
 * GET /api/auth/me — the signed-in profile's account: whether it has one, how this session was
 * opened, and whether to show the "Secure your account" banner (`canClaim`).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await resolveRequestSession(req)
    if (!session) throw new AuthError("You're not signed in.", 401, "signed-out")
    const status = await accountStatus(session.userId, { method: session.method, client: session.client })
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } })
  } catch (err) {
    return authErrorResponse(err, "me")
  }
}
