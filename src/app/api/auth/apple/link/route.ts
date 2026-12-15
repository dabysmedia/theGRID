import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { accountStatus } from "@/lib/auth/accounts"
import { linkApple, unlinkApple } from "@/lib/auth/apple-accounts"
import { authErrorResponse, AuthError, clientIp, readJson } from "@/lib/auth/request"
import { resolveRequestSession } from "@/lib/user-session"

async function signedIn(req: NextRequest) {
  const session = await resolveRequestSession(req)
  if (!session) throw new AuthError("You're not signed in.", 401, "signed-out")
  return session
}

async function statusOf(session: { userId: string; method: string; client: string }) {
  const status = await accountStatus(session.userId, { method: session.method, client: session.client })
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } })
}

/** POST /api/auth/apple/link { identityToken, authorizationCode, nonce } — link Apple to this account. */
export async function POST(req: NextRequest) {
  try {
    const session = await signedIn(req)
    const body = await readJson(req)
    await linkApple(session.userId, {
      identityToken: body.identityToken,
      authorizationCode: body.authorizationCode,
      nonce: body.nonce,
      ip: clientIp(req),
    })
    return await statusOf(session)
  } catch (err) {
    return authErrorResponse(err, "apple/link")
  }
}

/** DELETE /api/auth/apple/link — unlink Apple (revoked with Apple too). Needs another way in. */
export async function DELETE(req: NextRequest) {
  try {
    const session = await signedIn(req)
    await unlinkApple(session.userId)
    return await statusOf(session)
  } catch (err) {
    return authErrorResponse(err, "apple/unlink")
  }
}
