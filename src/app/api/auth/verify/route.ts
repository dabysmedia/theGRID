import type { NextRequest } from "next/server"
import { confirmEmailCode } from "@/lib/auth/accounts"
import { authErrorResponse, readJson } from "@/lib/auth/request"
import { signedInResponse } from "@/lib/auth/respond"

/**
 * POST /api/auth/verify { email, code } — confirms the emailed code from sign-up or a claim,
 * creates the account and signs this device in. `created` is true for a brand-new profile
 * (the client opens the setup wizard).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    const { userId, created } = await confirmEmailCode({ email: body.email, code: body.code })
    return await signedInResponse(req, userId, "password", { created })
  } catch (err) {
    return authErrorResponse(err, "verify")
  }
}
