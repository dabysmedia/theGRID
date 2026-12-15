import { NextRequest, NextResponse } from "next/server"
import { resolveSignedInUserId, UserError } from "@/lib/current-user"
import { AppleHealthBusyError, syncAppleHealth } from "@/lib/apple-health/ingest"
import { AppleHealthPayloadError, parseAppleHealthPayload } from "@/lib/apple-health/policy"

/**
 * POST /api/apple-health/sync — the iPhone app sends what it read from Apple Health (read-only,
 * see src/lib/apple-health/types.ts). Signed-in sessions only: agent keys can't write here.
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveSignedInUserId(req)
    let raw: unknown
    try {
      raw = await req.json()
    } catch {
      return NextResponse.json({ error: "Expected JSON." }, { status: 400 })
    }
    const payload = parseAppleHealthPayload(raw)
    const status = await syncAppleHealth(userId, payload)
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    if (e instanceof AppleHealthPayloadError) return NextResponse.json({ error: e.message }, { status: 400 })
    if (e instanceof AppleHealthBusyError) return NextResponse.json({ error: e.message, code: "in-flight" }, { status: 409 })
    console.error("[apple-health sync]", e)
    return NextResponse.json({ error: "Apple Health could not be saved." }, { status: 500 })
  }
}
