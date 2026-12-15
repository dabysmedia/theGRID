import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { deleteAccount } from "@/lib/auth/delete-account"
import { authFlags } from "@/lib/auth/flags"
import { authErrorResponse, AuthError, readJson } from "@/lib/auth/request"
import { clearUserSessionCookie, resolveRequestSession } from "@/lib/user-session"

/**
 * POST /api/auth/delete { password } (or { pin } for a profile without an account yet, or
 * { identityToken, nonce } from a fresh Sign in with Apple for an Apple-only account) —
 * deletes the profile and everything in it, immediately. Opens with ACCOUNT_LOGIN, together with
 * the screens that offer it.
 */
export async function POST(req: NextRequest) {
  try {
    if (!authFlags().accountLogin) throw new AuthError("Accounts aren't available yet.", 404, "accounts-off")
    const session = await resolveRequestSession(req)
    if (!session) throw new AuthError("You're not signed in.", 401, "signed-out")
    const body = await readJson(req)
    await deleteAccount(session.userId, {
      password: body.password,
      pin: body.pin,
      identityToken: body.identityToken,
      nonce: body.nonce,
    })
    const response = NextResponse.json({ success: true, deleted: true }, { headers: { "Cache-Control": "no-store" } })
    clearUserSessionCookie(response)
    return response
  } catch (err) {
    return authErrorResponse(err, "delete")
  }
}
