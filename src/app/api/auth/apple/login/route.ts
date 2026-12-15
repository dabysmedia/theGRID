import type { NextRequest } from "next/server"
import { loginWithApple } from "@/lib/auth/apple-accounts"
import { authErrorResponse, clientIp, readJson } from "@/lib/auth/request"
import { signedInResponse } from "@/lib/auth/respond"

/**
 * POST /api/auth/apple/login { identityToken, authorizationCode, nonce } — signs this device in
 * to the account that has this Apple ID linked. Never creates or merges an account.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    const userId = await loginWithApple({
      identityToken: body.identityToken,
      authorizationCode: body.authorizationCode,
      nonce: body.nonce,
      ip: clientIp(req),
    })
    return await signedInResponse(req, userId, "apple")
  } catch (err) {
    return authErrorResponse(err, "apple/login")
  }
}
