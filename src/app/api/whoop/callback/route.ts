import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { isWhoopConfigured, missingWhoopScopes, whoopPublicOrigin } from "@/lib/whoop/config"
import { parseWhoopOAuthState } from "@/lib/whoop/oauth-state"
import { exchangeWhoopCode, fetchWhoopProfile, revokeWhoopAccess } from "@/lib/whoop/tokens"
import { recordWhoopSyncError, syncWhoopForUser, WHOOP_BACKFILL_DAYS } from "@/lib/whoop/sync"
import { resolveSessionUserId } from "@/lib/user-session"
import { wearableConnectBlocker } from "@/lib/wearable-sources"

class ConnectError extends Error {}

function redirectToSettings(params: Record<string, string>) {
  // Never base redirects on req.url — on Railway it is often http://0.0.0.0:8080.
  const url = new URL("/more", `${whoopPublicOrigin()}/`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return NextResponse.redirect(url)
}

/** OAuth redirect target. Registered with Whoop as https://itslos.com/api/whoop/callback. */
export async function GET(req: NextRequest) {
  if (!isWhoopConfigured()) {
    return NextResponse.json({ error: "Whoop is not configured on the server." }, { status: 503 })
  }
  const { searchParams } = new URL(req.url)
  const error = searchParams.get("error")
  const code = searchParams.get("code")
  const state = searchParams.get("state")

  if (error) {
    return redirectToSettings({
      whoop: "error",
      message: error === "access_denied" ? "Whoop authorization was cancelled." : error,
    })
  }
  if (!code || !state) {
    return redirectToSettings({ whoop: "error", message: "Missing authorization code." })
  }

  try {
    const { userId } = parseWhoopOAuthState(state)
    const sessionUserId = await resolveSessionUserId(req)
    if (!sessionUserId || sessionUserId !== userId) {
      return redirectToSettings({
        whoop: "error",
        message: "The profile session changed during Whoop authorization. Start the connection again.",
      })
    }

    const tokens = await exchangeWhoopCode(code)

    try {
      const missing = missingWhoopScopes(tokens.scope ?? searchParams.get("scope"))
      if (missing.length) {
        throw new ConnectError(
          `Allow every Whoop permission so theGRID can sync (missing: ${missing.join(", ")}).`,
        )
      }
      const profile = await fetchWhoopProfile(tokens.accessToken)

      await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            garminConnection: { select: { userId: true } },
            googleHealthConnection: { select: { userId: true } },
            stravaConnection: { select: { userId: true } },
          },
        })
        if (!user) throw new ConnectError("User not found for OAuth state.")
        // One wearable source per profile, so the same night or session can't count twice.
        // An existing Google Health link is allowed; it narrows to steps only from now on.
        const blocked = wearableConnectBlocker("whoop", [
          ...(user.garminConnection ? (["garmin"] as const) : []),
          ...(user.googleHealthConnection ? (["google-health"] as const) : []),
          ...(user.stravaConnection ? (["strava"] as const) : []),
        ])
        if (blocked) throw new ConnectError(blocked)
        const owner = await tx.whoopConnection.findUnique({
          where: { whoopUserId: profile.whoopUserId },
          select: { userId: true },
        })
        if (owner && owner.userId !== userId) {
          throw new ConnectError("That Whoop account is already connected to another THEGRID profile.")
        }
        const values = {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: tokens.expiresAt,
          scope: tokens.scope,
          whoopUserId: profile.whoopUserId,
          memberName: profile.name,
        }
        await tx.whoopConnection.upsert({
          where: { userId },
          create: { userId, ...values },
          update: { ...values, lastSyncError: null },
        })
      })
    } catch (e) {
      // Don't leave the app authorized on Whoop for a connection we refused.
      if (e instanceof ConnectError) await revokeWhoopAccess(tokens.accessToken)
      throw e
    }

    try {
      // Backfill a year so members see their history, not just the last month.
      await syncWhoopForUser(userId, { days: WHOOP_BACKFILL_DAYS })
    } catch (syncErr) {
      const message = await recordWhoopSyncError(userId, syncErr)
      return redirectToSettings({ whoop: "connected", sync: "partial", message })
    }
    return redirectToSettings({ whoop: "connected", sync: "ok" })
  } catch (e) {
    const message = e instanceof Error ? e.message : "Whoop authorization failed."
    return redirectToSettings({ whoop: "error", message })
  }
}
