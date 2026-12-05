import "server-only"

import { prisma } from "@/lib/prisma"
import { getWhoopConfig, WHOOP_API, WHOOP_TOKEN_URL } from "@/lib/whoop/config"

/** Whoop access tokens last ~1h; refresh a little early so a sync never starts on a dying token. */
const TOKEN_SKEW_MS = 5 * 60_000

export class WhoopAuthError extends Error {}

type WhoopTokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  error?: string
  error_description?: string
}

export type WhoopTokenBundle = {
  accessToken: string
  refreshToken: string
  expiresAt: Date
  scope: string | null
}

function toBundle(data: WhoopTokenResponse): WhoopTokenBundle {
  if (!data.access_token || !data.refresh_token) {
    throw new WhoopAuthError(
      data.error_description || "Whoop did not return a refresh token. Reconnect Whoop.",
    )
  }
  const expiresIn = typeof data.expires_in === "number" && data.expires_in > 0 ? data.expires_in : 3600
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: new Date(Date.now() + expiresIn * 1000),
    scope: data.scope ?? null,
  }
}

async function postToken(
  params: Record<string, string>,
): Promise<WhoopTokenResponse & { ok: boolean; status: number }> {
  const { clientId, clientSecret } = getWhoopConfig()
  const res = await fetch(WHOOP_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
  })
  const data = (await res.json().catch(() => ({}))) as WhoopTokenResponse
  return { ...data, ok: res.ok, status: res.status }
}

export async function exchangeWhoopCode(code: string): Promise<WhoopTokenBundle> {
  const data = await postToken({
    code,
    grant_type: "authorization_code",
    redirect_uri: getWhoopConfig().redirectUri,
  })
  if (!data.ok) {
    throw new WhoopAuthError(data.error_description || "Whoop token exchange failed.")
  }
  return toBundle(data)
}

/**
 * Whoop rotates refresh tokens: the old one stops working as soon as a new one
 * is issued, so the caller must persist what comes back.
 */
export async function refreshWhoopToken(refreshToken: string): Promise<WhoopTokenBundle> {
  const data = await postToken({
    refresh_token: refreshToken,
    grant_type: "refresh_token",
    scope: "offline",
  })
  if (!data.ok) {
    if (data.status === 400 || data.status === 401) {
      throw new WhoopAuthError("Whoop access was revoked or expired. Reconnect Whoop.")
    }
    throw new Error(data.error_description || `Whoop token refresh failed (HTTP ${data.status}).`)
  }
  return toBundle(data)
}

export type WhoopProfile = { whoopUserId: string; name: string | null }

export async function fetchWhoopProfile(accessToken: string): Promise<WhoopProfile> {
  const res = await fetch(`${WHOOP_API}/user/profile/basic`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new WhoopAuthError(`Could not read the Whoop profile (HTTP ${res.status}).`)
  const data = (await res.json().catch(() => ({}))) as {
    user_id?: number | string
    first_name?: string
    last_name?: string
  }
  if (data.user_id == null || data.user_id === "") {
    throw new WhoopAuthError("Whoop did not identify the member.")
  }
  const name = [data.first_name, data.last_name].filter(Boolean).join(" ").trim() || null
  return { whoopUserId: String(data.user_id), name }
}

// Concurrent refreshes would burn the rotated refresh token, so share one in-flight refresh per profile.
const inflight = new Map<string, Promise<string>>()

/** Returns a valid access token, refreshing (and persisting the rotated refresh token) when needed. */
export async function getValidWhoopAccessToken(userId: string): Promise<string> {
  const pending = inflight.get(userId)
  if (pending) return pending

  const load = (async () => {
    const conn = await prisma.whoopConnection.findUnique({ where: { userId } })
    if (!conn) throw new WhoopAuthError("Whoop is not connected.")
    if (conn.expiresAt.getTime() - TOKEN_SKEW_MS > Date.now()) return conn.accessToken

    const refreshed = await refreshWhoopToken(conn.refreshToken)
    // Guard on the refresh token we used: if the profile disconnected (or reconnected)
    // meanwhile, don't resurrect or clobber the newer row.
    await prisma.whoopConnection.updateMany({
      where: { userId, refreshToken: conn.refreshToken },
      data: {
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresAt: refreshed.expiresAt,
        ...(refreshed.scope ? { scope: refreshed.scope } : {}),
      },
    })
    return refreshed.accessToken
  })().finally(() => inflight.delete(userId))

  inflight.set(userId, load)
  return load
}

/** Revokes theGRID's access on Whoop's side. Best-effort. */
export async function revokeWhoopAccess(accessToken: string): Promise<void> {
  try {
    await fetch(`${WHOOP_API}/user/access`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    /* best-effort */
  }
}
