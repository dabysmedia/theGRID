import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { readWhoopConfig, WHOOP_AUTH_URL, WHOOP_SCOPES } from "@/lib/whoop/config"
import { createWhoopOAuthState } from "@/lib/whoop/oauth-state"

export async function GET(req: NextRequest) {
  try {
    const config = readWhoopConfig()
    if (!config) {
      return NextResponse.json({ error: "Whoop is not configured on the server." }, { status: 503 })
    }
    const userId = await resolveUserId(req)
    const url = new URL(WHOOP_AUTH_URL)
    url.searchParams.set("client_id", config.clientId)
    url.searchParams.set("redirect_uri", config.redirectUri)
    url.searchParams.set("response_type", "code")
    url.searchParams.set("scope", WHOOP_SCOPES.join(" "))
    url.searchParams.set("state", createWhoopOAuthState(userId))
    return NextResponse.json({ url: url.toString() })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    return NextResponse.json({ error: "Failed to start Whoop authorization." }, { status: 500 })
  }
}
