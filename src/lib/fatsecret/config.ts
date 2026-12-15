/**
 * FatSecret Platform API switches. Credentials live only in the server
 * environment (Railway variables), never in the repo or the app bundle.
 *
 *   FATSECRET_CLIENT_ID / FATSECRET_CLIENT_SECRET  OAuth 2.0 client credentials
 *   FATSECRET_SEARCH=0                             kill switch: USDA + Open Food Facts only
 *   FATSECRET_DAILY_CALLS                          our own daily call ceiling (default 4,500 of FatSecret's 5,000)
 *   FATSECRET_REFRESH=0                            stops the background refresh of logged FatSecret foods
 *
 * FatSecret only issues tokens to whitelisted IPs (Railway's static egress
 * IPs), so from a laptop every call fails with error 21; locally the feature
 * stays off unless credentials are set on purpose.
 */
export function fatSecretCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.FATSECRET_CLIENT_ID?.trim()
  const clientSecret = process.env.FATSECRET_CLIENT_SECRET?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}

export function isFatSecretEnabled(): boolean {
  if (process.env.FATSECRET_SEARCH?.trim() === "0") return false
  return fatSecretCredentials() != null
}

export function isFatSecretRefreshEnabled(): boolean {
  return isFatSecretEnabled() && process.env.FATSECRET_REFRESH?.trim() !== "0"
}

export function fatSecretDailyCalls(): number {
  const raw = Number(process.env.FATSECRET_DAILY_CALLS)
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 4500
}

