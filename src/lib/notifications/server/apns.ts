import { createPrivateKey, sign } from "node:crypto"
import { connect, constants, type ClientHttp2Session } from "node:http2"

/**
 * Apple push (APNs) for the iPhone app, next to web push (./send.ts). A phone's token is kept in
 * the same `PushSubscription` table as browsers, with an endpoint that says where it goes:
 *
 *   apns:<production|development>:<bundle id>:<hex token>
 *
 * so no schema change was needed, and every reminder that reaches a browser reaches a phone too.
 *
 * Environment (all on Railway; nothing is sent while the key is missing):
 *   APPLE_TEAM_ID       the developer team (H5RF328A4U)
 *   APNS_KEY_ID         the key's id; falls back to APPLE_SIWA_KEY_ID (one key can do both)
 *   APNS_PRIVATE_KEY    that key's .p8 contents (newlines may be written as \n); falls back to
 *                       APPLE_SIWA_PRIVATE_KEY
 *   APNS_BUNDLE_IDS     apps this server sends for; default com.itslos.thegrid and the dev build
 *
 * Plain Node (http2 + crypto), no "server-only" marker, so the unit tests can load it.
 */

export const APNS_PREFIX = "apns:"

export type ApnsEnvironment = "production" | "development"

export interface ApnsDevice {
  environment: ApnsEnvironment
  bundleId: string
  /** The device token, lowercase hex. */
  token: string
}

export interface ApnsConfig {
  teamId: string | null
  keyId: string | null
  privateKey: string | null
  bundleIds: string[]
}

export const DEFAULT_APNS_BUNDLE_IDS = ["com.itslos.thegrid", "com.carlosrodriguez.thegrid.dev"]

const TOKEN_RE = /^[0-9a-f]{32,400}$/
const BUNDLE_RE = /^[A-Za-z0-9.-]{3,155}$/

export function apnsConfig(env: Record<string, string | undefined> = process.env): ApnsConfig {
  const key = (env.APNS_PRIVATE_KEY || env.APPLE_SIWA_PRIVATE_KEY)?.replace(/\\n/g, "\n").trim() || null
  const bundles = (env.APNS_BUNDLE_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
  return {
    teamId: env.APPLE_TEAM_ID?.trim() || null,
    keyId: (env.APNS_KEY_ID || env.APPLE_SIWA_KEY_ID)?.trim() || null,
    privateKey: key,
    bundleIds: bundles.length > 0 ? bundles : DEFAULT_APNS_BUNDLE_IDS,
  }
}

export function apnsConfigured(config: ApnsConfig = apnsConfig()): boolean {
  return Boolean(config.teamId && config.keyId && config.privateKey)
}

/** A device as the app reported it, checked; null when it isn't one this server sends to. */
export function apnsDevice(
  input: { token?: unknown; environment?: unknown; bundleId?: unknown },
  config: Pick<ApnsConfig, "bundleIds"> = apnsConfig(),
): ApnsDevice | null {
  const token = typeof input.token === "string" ? input.token.trim().toLowerCase() : ""
  const environment = input.environment === "production" ? "production" : input.environment === "development" ? "development" : null
  const bundleId = typeof input.bundleId === "string" ? input.bundleId.trim() : ""
  if (!TOKEN_RE.test(token) || !environment || !BUNDLE_RE.test(bundleId)) return null
  if (!config.bundleIds.includes(bundleId)) return null
  return { environment, bundleId, token }
}

export function apnsEndpoint(device: ApnsDevice): string {
  return `${APNS_PREFIX}${device.environment}:${device.bundleId}:${device.token}`
}

export function isApnsEndpoint(endpoint: string): boolean {
  return endpoint.startsWith(APNS_PREFIX)
}

export function parseApnsEndpoint(endpoint: string): ApnsDevice | null {
  if (!isApnsEndpoint(endpoint)) return null
  const [environment, bundleId, token] = endpoint.slice(APNS_PREFIX.length).split(":")
  if (environment !== "production" && environment !== "development") return null
  if (!bundleId || !token || !TOKEN_RE.test(token)) return null
  return { environment, bundleId, token }
}

export interface ApnsMessage {
  title: string
  body: string
  /** Groups a kind together in Notification Center. */
  threadId?: string
  /** Read by the app when the notification is tapped (kind, who it's from…). */
  data?: Record<string, string | number | boolean | null>
}

export function apnsPayload(message: ApnsMessage): string {
  const aps: Record<string, unknown> = {
    alert: { title: message.title, body: message.body },
    sound: "default",
  }
  if (message.threadId) aps["thread-id"] = message.threadId
  return JSON.stringify({ ...(message.data ?? {}), aps })
}

/* ── Provider token (ES256 JWT), reused for 40 minutes as Apple asks (20–60) ── */

let cached: { keyId: string; teamId: string; token: string; at: number } | null = null
const TOKEN_TTL_MS = 40 * 60_000

const b64u = (input: Buffer | string) => Buffer.from(input).toString("base64url")

export function providerToken(config: ApnsConfig, now = Date.now()): string {
  if (!config.teamId || !config.keyId || !config.privateKey) throw new Error("APNs key is not configured")
  if (cached && cached.keyId === config.keyId && cached.teamId === config.teamId && now - cached.at < TOKEN_TTL_MS) {
    return cached.token
  }
  const header = b64u(JSON.stringify({ alg: "ES256", kid: config.keyId }))
  const claims = b64u(JSON.stringify({ iss: config.teamId, iat: Math.floor(now / 1000) }))
  const input = `${header}.${claims}`
  const signature = sign("sha256", Buffer.from(input), { key: createPrivateKey(config.privateKey), dsaEncoding: "ieee-p1363" })
  const token = `${input}.${b64u(signature)}`
  cached = { keyId: config.keyId, teamId: config.teamId, token, at: now }
  return token
}

/* ── Sending ── */

export interface ApnsResult {
  device: ApnsDevice
  ok: boolean
  status: number
  reason: string | null
  /** The token will never work again (uninstalled, or not this app's): forget it. */
  dead: boolean
}

const DEAD_REASONS = new Set(["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic", "TopicDisallowed"])

export function isDeadToken(status: number, reason: string | null): boolean {
  return status === 410 || (reason !== null && DEAD_REASONS.has(reason))
}

const HOSTS: Record<ApnsEnvironment, string> = {
  production: "https://api.push.apple.com",
  development: "https://api.sandbox.push.apple.com",
}

function post(session: ClientHttp2Session, device: ApnsDevice, payload: string, jwt: string): Promise<ApnsResult> {
  return new Promise((resolve) => {
    const done = (status: number, reason: string | null) =>
      resolve({ device, ok: status === 200, status, reason, dead: isDeadToken(status, reason) })
    const request = session.request({
      [constants.HTTP2_HEADER_METHOD]: "POST",
      [constants.HTTP2_HEADER_PATH]: `/3/device/${device.token}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": device.bundleId,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 24 * 60 * 60),
      "content-type": "application/json",
    })
    let status = 0
    let body = ""
    request.setEncoding("utf8")
    request.setTimeout(10_000, () => {
      request.close()
      done(0, "Timeout")
    })
    request.on("response", (headers) => {
      status = Number(headers[constants.HTTP2_HEADER_STATUS]) || 0
    })
    request.on("data", (chunk: string) => {
      body += chunk
    })
    request.on("end", () => {
      let reason: string | null = null
      try {
        reason = body ? ((JSON.parse(body) as { reason?: string }).reason ?? null) : null
      } catch {
        reason = null
      }
      done(status, reason)
    })
    request.on("error", (error) => done(0, error instanceof Error ? error.message : "Error"))
    request.end(payload)
  })
}

/**
 * Sends `message` to each device. Devices for apps this server doesn't send for are skipped. One
 * HTTP/2 connection per environment, closed afterwards. Never throws.
 */
export async function sendApns(devices: ApnsDevice[], message: ApnsMessage, config: ApnsConfig = apnsConfig()): Promise<ApnsResult[]> {
  if (!apnsConfigured(config) || devices.length === 0) return []
  let jwt: string
  try {
    jwt = providerToken(config)
  } catch (error) {
    console.error("[apns] provider token", error)
    return []
  }
  const payload = apnsPayload(message)
  const results: ApnsResult[] = []
  for (const environment of ["production", "development"] as const) {
    const batch = devices.filter((d) => d.environment === environment && config.bundleIds.includes(d.bundleId))
    if (batch.length === 0) continue
    let session: ClientHttp2Session | null = null
    try {
      session = connect(HOSTS[environment])
      session.on("error", (error) => console.error("[apns] connection", error))
      const open = session
      results.push(...(await Promise.all(batch.map((device) => post(open, device, payload, jwt)))))
    } catch (error) {
      console.error("[apns] send", error)
    } finally {
      session?.close()
    }
  }
  for (const result of results) {
    if (!result.ok && !result.dead) console.error("[apns] not delivered", result.status, result.reason)
    // A rejected provider token is ours to fix (wrong key or team): make the next send sign again.
    if (result.reason === "ExpiredProviderToken" || result.reason === "InvalidProviderToken") cached = null
  }
  return results
}
