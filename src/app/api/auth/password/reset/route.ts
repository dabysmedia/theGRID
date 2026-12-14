import type { NextRequest } from "next/server"
import { resetPassword } from "@/lib/auth/accounts"
import { authErrorResponse, readJson } from "@/lib/auth/request"
import { signedInResponse } from "@/lib/auth/respond"

/** POST /api/auth/password/reset { email, code, password } — new password, every device signed out, this one signed in. */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    const userId = await resetPassword({ email: body.email, code: body.code, password: body.password })
    return await signedInResponse(req, userId, "password")
  } catch (err) {
    return authErrorResponse(err, "password/reset")
  }
}
