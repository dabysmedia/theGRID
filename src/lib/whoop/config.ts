import "server-only"

/**
 * Everything theGRID reads from Whoop. `offline` is what makes Whoop issue a
 * refresh token; without it the connection would die after an hour.
 */
export const WHOOP_SCOPES = [
  "read:profile",
  "read:body_measurement",
  "read:cycles",
  "read:recovery",
  "read:sleep",
  "read:workout",
  "offline",
] as const

/** Scopes the sync can't work without. Whoop lets members untick boxes on the consent screen. */
export const WHOOP_REQUIRED_SCOPES = ["read:recovery", "read:sleep", "read:workout", "offline"] as const

export const WHOOP_AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth"
export const WHOOP_TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token"
export const WHOOP_API = "https://api.prod.whoop.com/developer/v2"

export type WhoopConfig = { clientId: string; clientSecret: string; redirectUri: string }

/**
 * Whoop is configured only through environment variables. The redirect URI is
 * never derived from the request: it must match the one registered in the
 * Whoop developer dashboard, so the env value is the single source of truth.
 */
export function readWhoopConfig(): WhoopConfig | null {
  const clientId = process.env.WHOOP_CLIENT_ID?.trim()
  const clientSecret = process.env.WHOOP_CLIENT_SECRET?.trim()
  const redirectUri = process.env.WHOOP_REDIRECT_URI?.trim()
  if (!clientId || !clientSecret || !redirectUri) return null
  try {
    new URL(redirectUri)
  } catch {
    return null
  }
  return { clientId, clientSecret, redirectUri }
}

export function isWhoopConfigured(): boolean {
  return readWhoopConfig() !== null
}

export function getWhoopConfig(): WhoopConfig {
  const config = readWhoopConfig()
  if (!config) {
    throw new Error(
      "Whoop is not configured. Set WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET and WHOOP_REDIRECT_URI.",
    )
  }
  return config
}

/** Public site origin for post-OAuth browser redirects (req.url is 0.0.0.0 on Railway). */
export function whoopPublicOrigin(): string {
  return new URL(getWhoopConfig().redirectUri).origin
}

/** Whoop reports granted scopes space-separated. Returns the required ones that are missing. */
export function missingWhoopScopes(scope: string | null | undefined): string[] {
  const granted = new Set((scope ?? "").split(/[\s,]+/).filter(Boolean))
  return WHOOP_REQUIRED_SCOPES.filter((s) => !granted.has(s))
}
