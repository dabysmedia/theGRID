import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { issueAppleNonce } from "@/lib/auth/apple"
import { requireAppleLogin } from "@/lib/auth/apple-accounts"
import { RATE_RULES, rateLimitHit } from "@/lib/auth/rate-limit"
import { authErrorResponse, AuthError, clientIp } from "@/lib/auth/request"

/** GET /api/auth/apple/nonce — a one-time value the app hands to Apple before signing in. */
export async function GET(req: NextRequest) {
  try {
    requireAppleLogin()
    const verdict = await rateLimitHit(`apple-nonce:ip:${clientIp(req)}`, RATE_RULES.loginIp)
    if (!verdict.allowed) throw new AuthError("Too many attempts. Try again later.", 429, "rate-limited", verdict.retryAfterMs)
    return NextResponse.json({ nonce: await issueAppleNonce() }, { headers: { "Cache-Control": "no-store" } })
  } catch (err) {
    return authErrorResponse(err, "apple/nonce")
  }
}
