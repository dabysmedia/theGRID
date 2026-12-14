import type { NextRequest } from "next/server"
import { changePassword } from "@/lib/auth/accounts"
import { authErrorResponse, AuthError, readJson } from "@/lib/auth/request"
import { ok } from "@/lib/auth/respond"
import { resolveRequestSession } from "@/lib/user-session"

/** POST /api/auth/password/change { currentPassword, password } — other devices are signed out. */
export async function POST(req: NextRequest) {
  try {
    const session = await resolveRequestSession(req)
    if (!session) throw new AuthError("You're not signed in.", 401, "signed-out")
    const body = await readJson(req)
    await changePassword({
      userId: session.userId,
      keepSessionId: session.id,
      currentPassword: body.currentPassword,
      password: body.password,
    })
    return ok()
  } catch (err) {
    return authErrorResponse(err, "password/change")
  }
}
