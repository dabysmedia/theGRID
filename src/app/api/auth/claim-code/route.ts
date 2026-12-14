import type { NextRequest } from "next/server"
import { startClaimWithCode } from "@/lib/auth/accounts"
import { authErrorResponse, clientIp, readJson } from "@/lib/auth/request"
import { ok } from "@/lib/auth/respond"

/**
 * POST /api/auth/claim-code { claimCode, email, password } — the exceptions (blank or obvious
 * PIN, forgot the PIN, not signed in anywhere): a personal code from Carlos, then the emailed
 * code via POST /api/auth/verify. Answers with the profile's name so the screen can confirm it.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req)
    const { name } = await startClaimWithCode({
      claimCode: body.claimCode,
      email: body.email,
      password: body.password,
      ip: clientIp(req),
    })
    return ok({ next: "code", profileName: name })
  } catch (err) {
    return authErrorResponse(err, "claim-code")
  }
}
