import type { NextRequest } from "next/server"
import { loginWithPassword } from "@/lib/auth/accounts"
import { authErrorResponse, clientIp, readJson } from "@/lib/auth/request"
import { signedInResponse } from "@/lib/auth/respond"

/** POST /api/auth/login { email, password } — signs this device in with an account. */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    const userId = await loginWithPassword({ email: body.email, password: body.password, ip: clientIp(req) })
    return await signedInResponse(req, userId, "password")
  } catch (err) {
    return authErrorResponse(err, "login")
  }
}
