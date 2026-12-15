import "server-only"

import { createHash, createPrivateKey, createPublicKey, randomBytes, sign, verify, type JsonWebKey } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { AuthError } from "@/lib/auth/request"

/**
 * Sign in with Apple, server side (Apple TN3194 / "Authenticating users with Sign in with Apple").
 *
 * - The app asks for a one-time nonce here, hands it to Apple, and sends back Apple's identity
 *   token (a JWT signed by Apple). The token is checked against Apple's published keys: issuer,
 *   audience (our bundle ids), expiry, and the nonce, which is single-use and lives 10 minutes.
 * - An account is matched only by Apple's stable user id (`sub`), never by email: private relay
 *   addresses are fine and an Apple sign-in can never land on someone else's account.
 * - When the Sign in with Apple key is configured, the authorization code is exchanged for a
 *   refresh token, stored encrypted, and revoked with Apple when the account is deleted or Apple is
 *   unlinked (App Review 5.1.1(v)).
 *
 * Environment (Railway):
 *   APPLE_CLIENT_IDS        bundle ids that may sign in (default "com.itslos.thegrid")
 *   APPLE_TEAM_ID           the Apple developer team id
 *   APPLE_SIWA_KEY_ID       the Sign in with Apple key's id
 *   APPLE_SIWA_PRIVATE_KEY  that key's .p8 contents (newlines may be written as \n)
 */

const APPLE_ISSUER = "https://appleid.apple.com"
const JWKS_URL = "https://appleid.apple.com/auth/keys"
const NONCE_TTL_MS = 10 * 60_000
const CLOCK_SKEW_S = 120

export type AppleConfig = {
  clientIds: string[]
  teamId: string | null
  keyId: string | null
  privateKey: string | null
}

export function appleConfig(env: Record<string, string | undefined> = process.env): AppleConfig {
  const clientIds = (env.APPLE_CLIENT_IDS ?? "com.itslos.thegrid")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  const privateKey = env.APPLE_SIWA_PRIVATE_KEY?.replace(/\\n/g, "\n").trim() || null
  return {
    clientIds,
    teamId: env.APPLE_TEAM_ID?.trim() || null,
    keyId: env.APPLE_SIWA_KEY_ID?.trim() || null,
    privateKey,
  }
}

/** Whether codes can be exchanged and tokens revoked (the Sign in with Apple key is set). */
export function appleKeyConfigured(config = appleConfig()): boolean {
  return !!(config.teamId && config.keyId && config.privateKey)
}

// ---------------------------------------------------------------------------------------------
// Nonces: single use, stored as hashes in AuthCode (purpose "apple-nonce").

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

export async function issueAppleNonce(): Promise<string> {
  const nonce = randomBytes(24).toString("base64url")
  await prisma.authCode.create({
    data: { purpose: "apple-nonce", codeHash: digest(nonce), expiresAt: new Date(Date.now() + NONCE_TTL_MS) },
  })
  // Expired nonces are cleared on the way, so the table never grows.
  await prisma.authCode.deleteMany({ where: { purpose: "apple-nonce", expiresAt: { lt: new Date() } } })
  return nonce
}

async function consumeAppleNonce(nonce: string): Promise<boolean> {
  const { count } = await prisma.authCode.updateMany({
    where: { purpose: "apple-nonce", codeHash: digest(nonce), consumedAt: null, expiresAt: { gt: new Date() } },
    data: { consumedAt: new Date() },
  })
  return count === 1
}

// ---------------------------------------------------------------------------------------------
// Identity tokens

type Jwk = JsonWebKey & { kid?: string; alg?: string }

let keysCache: { keys: Jwk[]; at: number } | null = null

async function appleKeys(force = false): Promise<Jwk[]> {
  if (!force && keysCache && Date.now() - keysCache.at < 60 * 60_000) return keysCache.keys
  const res = await fetch(JWKS_URL, { cache: "no-store", signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new AuthError("Apple couldn't be reached. Try again.", 503, "apple-unavailable")
  const body = (await res.json()) as { keys?: Jwk[] }
  keysCache = { keys: body.keys ?? [], at: Date.now() }
  return keysCache.keys
}

function b64json(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>
}

export type AppleIdentity = {
  sub: string
  email: string | null
  emailVerified: boolean
  isPrivateEmail: boolean
  clientId: string
}

const invalid = () => new AuthError("Apple sign-in didn't go through. Try again.", 401, "apple-invalid")

/** Checks a JWT signed by Apple (an identity token or a server notification). Returns its claims. */
export async function verifyAppleJwt(token: string, config = appleConfig()): Promise<Record<string, unknown>> {
  const parts = typeof token === "string" ? token.split(".") : []
  if (parts.length !== 3) throw invalid()
  let header: Record<string, unknown>
  let claims: Record<string, unknown>
  try {
    header = b64json(parts[0])
    claims = b64json(parts[1])
  } catch {
    throw invalid()
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw invalid()
  let jwk = (await appleKeys()).find((k) => k.kid === header.kid)
  // Apple rotates keys; an unknown kid means fetch again once.
  if (!jwk) jwk = (await appleKeys(true)).find((k) => k.kid === header.kid)
  if (!jwk) throw invalid()
  const ok = verify(
    "RSA-SHA256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    createPublicKey({ key: jwk, format: "jwk" }),
    Buffer.from(parts[2], "base64url"),
  )
  if (!ok) throw invalid()
  const now = Math.floor(Date.now() / 1000)
  if (claims.iss !== APPLE_ISSUER) throw invalid()
  if (typeof claims.aud !== "string" || !config.clientIds.includes(claims.aud)) throw invalid()
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_S < now) throw invalid()
  if (typeof claims.iat === "number" && claims.iat - CLOCK_SKEW_S > now) throw invalid()
  return claims
}

/** Verifies an identity token from the app and spends its nonce. */
export async function verifyAppleIdentity(input: { identityToken: unknown; nonce: unknown }): Promise<AppleIdentity> {
  if (typeof input.identityToken !== "string" || typeof input.nonce !== "string" || !input.nonce) throw invalid()
  const claims = await verifyAppleJwt(input.identityToken)
  // The app hands Apple the nonce as is, and Apple returns it as given. Its SHA-256 (hex) is accepted
  // too, the form some Apple sign-in libraries send: either way it is ours, single-use and fresh.
  if (claims.nonce !== input.nonce && claims.nonce !== digest(input.nonce)) throw invalid()
  if (!(await consumeAppleNonce(input.nonce))) throw invalid()
  if (typeof claims.sub !== "string" || !claims.sub) throw invalid()
  const truthy = (v: unknown) => v === true || v === "true"
  return {
    sub: claims.sub,
    email: typeof claims.email === "string" ? claims.email.trim().toLowerCase() : null,
    emailVerified: truthy(claims.email_verified),
    isPrivateEmail: truthy(claims.is_private_email),
    clientId: claims.aud as string,
  }
}

// ---------------------------------------------------------------------------------------------
// Code exchange and revocation (needs the Sign in with Apple key)

function clientSecret(clientId: string, config: AppleConfig): string {
  const now = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: "ES256", kid: config.keyId })).toString("base64url")
  const payload = Buffer.from(
    JSON.stringify({ iss: config.teamId, iat: now, exp: now + 300, aud: APPLE_ISSUER, sub: clientId }),
  ).toString("base64url")
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), {
    key: createPrivateKey(config.privateKey!),
    dsaEncoding: "ieee-p1363",
  })
  return `${header}.${payload}.${signature.toString("base64url")}`
}

async function applePost(path: string, form: Record<string, string>): Promise<Response> {
  return fetch(APPLE_ISSUER + path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  })
}

/**
 * Exchanges the one-time authorization code for a refresh token. Null when the key isn't
 * configured or Apple refuses (an old or reused code); the sign-in itself still stands.
 */
export async function exchangeAppleCode(code: unknown, clientId: string): Promise<string | null> {
  const config = appleConfig()
  if (!appleKeyConfigured(config) || typeof code !== "string" || !code) return null
  try {
    const res = await applePost("/auth/token", {
      client_id: clientId,
      client_secret: clientSecret(clientId, config),
      code,
      grant_type: "authorization_code",
    })
    if (!res.ok) {
      console.error("[auth apple] code exchange refused", res.status, (await res.text()).slice(0, 200))
      return null
    }
    const body = (await res.json()) as { refresh_token?: string }
    return body.refresh_token ?? null
  } catch (err) {
    console.error("[auth apple] code exchange failed", err)
    return null
  }
}

/** Revokes a refresh token with Apple. False when it couldn't (logged); callers carry on. */
export async function revokeAppleToken(refreshToken: string, clientId: string): Promise<boolean> {
  const config = appleConfig()
  if (!appleKeyConfigured(config)) {
    console.error("[auth apple] can't revoke: the Sign in with Apple key isn't configured")
    return false
  }
  try {
    const res = await applePost("/auth/revoke", {
      client_id: clientId,
      client_secret: clientSecret(clientId, config),
      token: refreshToken,
      token_type_hint: "refresh_token",
    })
    if (!res.ok) console.error("[auth apple] revoke refused", res.status, (await res.text()).slice(0, 200))
    return res.ok
  } catch (err) {
    console.error("[auth apple] revoke failed", err)
    return false
  }
}
