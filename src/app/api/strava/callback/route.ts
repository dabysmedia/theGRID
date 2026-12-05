import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { hasActivityReadAll, isStravaConfigured, stravaPublicOrigin } from "@/lib/strava/config"
import { parseStravaOAuthState } from "@/lib/strava/oauth-state"
import { deauthorizeStrava, exchangeStravaCode } from "@/lib/strava/tokens"
import { recordStravaSyncError, syncStravaForUser } from "@/lib/strava/sync"
import { resolveSessionUserId } from "@/lib/user-session"

class ConnectError extends Error {}

function redirectToSettings(params: Record<string, string>) {
  // Never base redirects on req.url — on Railway it is often http://0.0.0.0:8080.
  const url = new URL("/more", `${stravaPublicOrigin()}/`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return NextResponse.redirect(url)
}

export async function GET(req: NextRequest) {
  if (!isStravaConfigured()) {
    return NextResponse.json({ error: "Strava is not configured on the server." }, { status: 503 })
  }
  const { searchParams } = new URL(req.url)
  const error = searchParams.get("error")
  const code = searchParams.get("code")
  const state = searchParams.get("state")

  if (error) {
    return redirectToSettings({
      strava: "error",
      message: error === "access_denied" ? "Strava authorization was cancelled." : error,
    })
  }
  if (!code || !state) {
    return redirectToSettings({ strava: "error", message: "Missing authorization code." })
  }
  if (!hasActivityReadAll(searchParams.get("scope"))) {
    return redirectToSettings({
      strava: "error",
      message: 'Allow "View data about your private activities" so theGRID can read your activities.',
    })
  }

  try {
    const { userId } = parseStravaOAuthState(state)
    const sessionUserId = await resolveSessionUserId(req)
    if (!sessionUserId || sessionUserId !== userId) {
      return redirectToSettings({
        strava: "error",
        message: "The profile session changed during Strava authorization. Start the connection again.",
      })
    }

    const tokens = await exchangeStravaCode(code)
    const scope = searchParams.get("scope")

    try {
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            garminConnection: { select: { userId: true } },
            googleHealthConnection: { select: { userId: true } },
            whoopConnection: { select: { userId: true } },
          },
        })
        if (!user) throw new ConnectError("User not found for OAuth state.")
        // One activity source per profile, so the same session can't count twice.
        if (user.garminConnection) {
          throw new ConnectError("Disconnect Garmin on this profile before connecting Strava.")
        }
        if (user.googleHealthConnection) {
          throw new ConnectError("Disconnect Google Health on this profile before connecting Strava.")
        }
        if (user.whoopConnection) {
          throw new ConnectError("Disconnect Whoop on this profile before connecting Strava.")
        }
        const owner = await tx.stravaConnection.findUnique({
          where: { athleteId: tokens.athleteId },
          select: { userId: true },
        })
        if (owner && owner.userId !== userId) {
          throw new ConnectError("That Strava account is already connected to another THEGRID profile.")
        }
        const values = {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: tokens.expiresAt,
          scope,
          athleteId: tokens.athleteId,
          athleteName: tokens.athleteName,
        }
        await tx.stravaConnection.upsert({
          where: { userId },
          create: { userId, ...values },
          update: { ...values, lastSyncError: null },
        })
      })
    } catch (e) {
      // Don't leave the app authorized on Strava for a connection we refused.
      if (e instanceof ConnectError) await deauthorizeStrava(tokens.accessToken)
      throw e
    }

    try {
      await syncStravaForUser(userId, { days: 30 })
    } catch (syncErr) {
      const message = await recordStravaSyncError(userId, syncErr)
      return redirectToSettings({ strava: "connected", sync: "partial", message })
    }
    return redirectToSettings({ strava: "connected", sync: "ok" })
  } catch (e) {
    const message = e instanceof Error ? e.message : "Strava authorization failed."
    return redirectToSettings({ strava: "error", message })
  }
}
