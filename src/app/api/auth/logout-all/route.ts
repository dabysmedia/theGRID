import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { authErrorResponse, AuthError } from "@/lib/auth/request"
import { APNS_PREFIX } from "@/lib/notifications/server/apns"
import { prisma } from "@/lib/prisma"
import { clearUserSessionCookie, resolveRequestSession, revokeUserSessions } from "@/lib/user-session"

/**
 * POST /api/auth/logout-all — signs this profile out on every device, this one included. Its
 * iPhones stop getting its notifications too (each registers again at its next sign-in).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await resolveRequestSession(req)
    if (!session) throw new AuthError("You're not signed in.", 401, "signed-out")
    const count = await revokeUserSessions(session.userId)
    await prisma.pushSubscription.deleteMany({ where: { userId: session.userId, endpoint: { startsWith: APNS_PREFIX } } })
    const response = NextResponse.json({ success: true, signedOut: count }, { headers: { "Cache-Control": "no-store" } })
    clearUserSessionCookie(response)
    return response
  } catch (err) {
    return authErrorResponse(err, "logout-all")
  }
}
