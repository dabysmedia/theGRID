import type { NextRequest } from "next/server"
import { forgotPassword } from "@/lib/auth/accounts"
import { authErrorResponse, clientIp, readJson } from "@/lib/auth/request"
import { ok } from "@/lib/auth/respond"

/** POST /api/auth/password/forgot { email } — always the same answer, account or not. */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    await forgotPassword({ email: body.email, ip: clientIp(req) })
    return ok({ next: "code", message: "If an account uses that email, a code is on its way." })
  } catch (err) {
    return authErrorResponse(err, "password/forgot")
  }
}
