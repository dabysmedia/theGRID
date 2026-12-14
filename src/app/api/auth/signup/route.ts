import type { NextRequest } from "next/server"
import { startSignup } from "@/lib/auth/accounts"
import { authErrorResponse, clientIp, readJson } from "@/lib/auth/request"
import { ok } from "@/lib/auth/respond"

/**
 * POST /api/auth/signup { name, email, password } — mails a code; the account (and its profile)
 * is created by POST /api/auth/verify. Closed unless PUBLIC_SIGNUP is on.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    await startSignup({ name: body.name, email: body.email, password: body.password, ip: clientIp(req) })
    return ok({ next: "code" })
  } catch (err) {
    return authErrorResponse(err, "signup")
  }
}
