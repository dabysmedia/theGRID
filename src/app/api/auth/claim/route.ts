import type { NextRequest } from "next/server"
import { startClaimWithPin } from "@/lib/auth/accounts"
import { authErrorResponse, AuthError, clientIp, readJson } from "@/lib/auth/request"
import { ok } from "@/lib/auth/respond"
import { resolveRequestSession } from "@/lib/user-session"

/**
 * POST /api/auth/claim { pin, email, password } — from a signed-in (PIN) session: proves it's
 * you with the PIN again, then mails a code to the email. Finish with POST /api/auth/verify.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await resolveRequestSession(req)
    if (!session) throw new AuthError("Your session has expired. Please unlock your profile again.", 401, "signed-out")
    const body = await readJson(req)
    await startClaimWithPin({
      userId: session.userId,
      pin: body.pin,
      email: body.email,
      password: body.password,
      ip: clientIp(req),
    })
    return ok({ next: "code" })
  } catch (err) {
    return authErrorResponse(err, "claim")
  }
}
