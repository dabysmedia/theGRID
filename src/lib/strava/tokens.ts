import "server-only"

import { prisma } from "@/lib/prisma"
import {
  getStravaConfig,
  STRAVA_DEAUTHORIZE_URL,
  STRAVA_TOKEN_URL,
} from "@/lib/strava/config"

/** Strava access tokens last 6h; refresh a little early so a sync never starts on a dying token. */
const TOKEN_SKEW_MS = 5 * 60_000

export class StravaAuthError extends Error {}

type StravaTokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_at?: number
  expires_in?: number
  athlete?: { id?: number | string; firstname?: string; lastname?: string }
  message?: string
  errors?: unknown
}

export type StravaTokenBundle = {
  accessToken: string
  refreshToken: string
  expiresAt: Date
}

function toBundle(data: StravaTokenResponse): StravaTokenBundle {
  if (!data.access_token || !data.refresh_token) {
    throw new StravaAuthError(data.message || "Strava did not return tokens.")
  }
  const expiresAt =
    typeof data.expires_at === "number"
      ? new Date(data.expires_at * 1000)
      : new Date(Date.now() + (data.expires_in ?? 6 * 3600) * 1000)
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt }
}

async function postToken(params: Record<string, string>): Promise<StravaTokenResponse & { ok: boolean; status: number }> {
  const { clientId, clientSecret } = getStravaConfig()
  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
  })
  const data = (await res.json().catch(() => ({}))) as StravaTokenResponse
  return { ...data, ok: res.ok, status: res.status }
}

export async function exchangeStravaCode(code: string): Promise<
  StravaTokenBundle & { athleteId: string; athleteName: string | null }
> {
  const data = await postToken({ code, grant_type: "authorization_code" })
  if (!data.ok) throw new StravaAuthError(data.message || "Strava token exchange failed.")
  const bundle = toBundle(data)
  const athleteId = data.athlete?.id != null ? String(data.athlete.id) : ""
  if (!athleteId) throw new StravaAuthError("Strava did not identify the athlete.")
  const athleteName =
    [data.athlete?.firstname, data.athlete?.lastname].filter(Boolean).join(" ").trim() || null
  return { ...bundle, athleteId, athleteName }
}

/**
 * Strava rotates refresh tokens: the response may carry a new refresh_token and
 * the old one stops working, so the caller must persist what comes back.
 */
export async function refreshStravaToken(refreshToken: string): Promise<StravaTokenBundle> {
  const data = await postToken({ refresh_token: refreshToken, grant_type: "refresh_token" })
  if (!data.ok) {
    if (data.status === 400 || data.status === 401) {
      throw new StravaAuthError("Strava access was revoked or expired. Reconnect Strava.")
    }
    throw new Error(data.message || `Strava token refresh failed (HTTP ${data.status}).`)
  }
  return toBundle({ ...data, refresh_token: data.refresh_token ?? refreshToken })
}

const inflight = new Map<string, Promise<string>>()

/** Returns a valid access token, refreshing (and persisting the rotated refresh token) when needed. */
export async function getValidStravaAccessToken(userId: string): Promise<string> {
  const pending = inflight.get(userId)
  if (pending) return pending

  const load = (async () => {
    const conn = await prisma.stravaConnection.findUnique({ where: { userId } })
    if (!conn) throw new StravaAuthError("Strava is not connected.")
    if (conn.expiresAt.getTime() - TOKEN_SKEW_MS > Date.now()) return conn.accessToken

    const refreshed = await refreshStravaToken(conn.refreshToken)
    // Guard on the refresh token we used: if the profile disconnected (or reconnected)
    // meanwhile, don't resurrect or clobber the newer row.
    await prisma.stravaConnection.updateMany({
      where: { userId, refreshToken: conn.refreshToken },
      data: {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresAt: refreshed.expiresAt,
      },
    })
    return refreshed.accessToken
  })().finally(() => inflight.delete(userId))

  inflight.set(userId, load)
  return load
}

/** Revokes the app's access on Strava's side. Best-effort. */
export async function deauthorizeStrava(accessToken: string): Promise<void> {
  try {
    await fetch(STRAVA_DEAUTHORIZE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: accessToken }),
    })
  } catch {
    /* best-effort */
  }
}
