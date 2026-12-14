import { NextResponse } from "next/server"
import { authFlags } from "@/lib/auth/flags"

/**
 * GET /api/auth/config — which ways in are open right now. Public and read-only: the app and
 * the web read it before showing the picker or the sign-in screen. Never cached, so flipping a
 * flag on Railway reaches clients on their next launch.
 */
export function GET() {
  return NextResponse.json(authFlags(), { headers: { "Cache-Control": "no-store" } })
}
