import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { readStravaConfig, STRAVA_AUTH_URL, STRAVA_SCOPE } from "@/lib/strava/config"
import { createStravaOAuthState } from "@/lib/strava/oauth-state"

export async function GET(req: NextRequest) {
  try {
    const config = readStravaConfig()
    if (!config) {
      return NextResponse.json(
        { error: "Strava is not configured on the server." },
        { status: 503 },
      )
    }
    const userId = await resolveUserId(req)
    const url = new URL(STRAVA_AUTH_URL)
    url.searchParams.set("client_id", config.clientId)
    url.searchParams.set("redirect_uri", config.redirectUri)
    url.searchParams.set("response_type", "code")
    url.searchParams.set("approval_prompt", "auto")
    url.searchParams.set("scope", STRAVA_SCOPE)
    url.searchParams.set("state", createStravaOAuthState(userId))
    return NextResponse.json({ url: url.toString() })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    return NextResponse.json({ error: "Failed to start Strava authorization." }, { status: 500 })
  }
}
