import "server-only"

/** Read-all so private and "only me" activities count toward the member's grades. */
export const STRAVA_SCOPE = "activity:read_all"

export const STRAVA_AUTH_URL = "https://www.strava.com/oauth/authorize"
export const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token"
export const STRAVA_DEAUTHORIZE_URL = "https://www.strava.com/oauth/deauthorize"
export const STRAVA_API = "https://www.strava.com/api/v3"

export type StravaConfig = { clientId: string; clientSecret: string; redirectUri: string }

/**
 * Strava is configured only through environment variables. The redirect URI is
 * never derived from the request: it must match what is registered in the
 * Strava API dashboard, so the env value is the single source of truth.
 */
export function readStravaConfig(): StravaConfig | null {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim()
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim()
  const redirectUri = process.env.STRAVA_REDIRECT_URI?.trim()
  if (!clientId || !clientSecret || !redirectUri) return null
  try {
    new URL(redirectUri)
  } catch {
    return null
  }
  return { clientId, clientSecret, redirectUri }
}

export function isStravaConfigured(): boolean {
  return readStravaConfig() !== null
}

export function getStravaConfig(): StravaConfig {
  const config = readStravaConfig()
  if (!config) {
    throw new Error(
      "Strava is not configured. Set STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and STRAVA_REDIRECT_URI.",
    )
  }
  return config
}

/** Public site origin for post-OAuth browser redirects (req.url is 0.0.0.0 on Railway). */
export function stravaPublicOrigin(): string {
  return new URL(getStravaConfig().redirectUri).origin
}

/** Strava reports granted scopes as a comma-separated list. */
export function hasActivityReadAll(scope: string | null | undefined): boolean {
  return (scope ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .includes(STRAVA_SCOPE)
}
