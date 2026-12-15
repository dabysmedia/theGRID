import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { handleAppleNotification } from "@/lib/auth/apple-accounts"
import { authErrorResponse, readJson } from "@/lib/auth/request"

/**
 * POST /api/auth/apple/notifications { payload } — Apple's server-to-server events for Sign in
 * with Apple (set as the App ID's notification endpoint in the developer portal). The payload is
 * a JWT signed by Apple; it is verified before anything changes.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    await handleAppleNotification(body.payload)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return authErrorResponse(err, "apple/notifications")
  }
}
