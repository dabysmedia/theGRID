import "server-only"

import { prisma } from "@/lib/prisma"
import { authFlags } from "@/lib/auth/flags"
import { RATE_RULES, rateLimitHit } from "@/lib/auth/rate-limit"
import { AuthError } from "@/lib/auth/request"
import {
  exchangeAppleCode,
  revokeAppleToken,
  verifyAppleIdentity,
  verifyAppleJwt,
  type AppleIdentity,
} from "@/lib/auth/apple"
import { openSecret, sealSecret } from "@/lib/auth/secret-box"

/**
 * Apple on top of the existing accounts (phase 2). Apple never creates an account and never
 * merges one: it's a second way into an account that already exists, linked from Settings while
 * signed in. The account's email and password stay as they are.
 */

export function requireAppleLogin(): void {
  const flags = authFlags()
  if (!flags.accountLogin || !flags.appleLogin) {
    throw new AuthError("Sign in with Apple isn't available yet.", 404, "apple-off")
  }
}

async function limit(key: string): Promise<void> {
  const verdict = await rateLimitHit(key, RATE_RULES.loginIp)
  if (!verdict.allowed) {
    throw new AuthError("Too many attempts. Try again later.", 429, "rate-limited", verdict.retryAfterMs)
  }
}

type StoredToken = { clientId: string; token: string }

async function sealToken(userId: string, clientId: string, token: string | null): Promise<string | null> {
  return token ? sealSecret(JSON.stringify({ clientId, token } satisfies StoredToken), userId) : null
}

/** Revokes whatever Apple refresh token the profile's account holds. Best effort, logged. */
export async function revokeAppleForUser(userId: string): Promise<void> {
  const account = await prisma.account.findUnique({ where: { userId }, select: { appleRefreshTokenEnc: true } })
  if (!account?.appleRefreshTokenEnc) return
  try {
    const stored = JSON.parse(await openSecret(account.appleRefreshTokenEnc, userId)) as StoredToken
    await revokeAppleToken(stored.token, stored.clientId)
  } catch (err) {
    console.error("[auth apple] could not read the stored token to revoke it", err)
  }
}

/** POST /api/auth/apple/login: the profile whose account has this Apple ID linked. */
export async function loginWithApple(input: {
  identityToken: unknown
  authorizationCode: unknown
  nonce: unknown
  ip: string
}): Promise<string> {
  requireAppleLogin()
  await limit(`apple:ip:${input.ip}`)
  const apple = await verifyAppleIdentity(input)
  const account = await prisma.account.findUnique({
    where: { appleSub: apple.sub },
    select: { userId: true, appleRefreshTokenEnc: true },
  })
  if (!account) {
    throw new AuthError(
      "No theGRID account uses this Apple ID yet. Sign in with your email, then link Apple in Settings > Account.",
      404,
      "apple-not-linked",
    )
  }
  // Keep a refresh token on file (needed to revoke on deletion) if there isn't one yet.
  if (!account.appleRefreshTokenEnc) {
    const token = await exchangeAppleCode(input.authorizationCode, apple.clientId)
    if (token) {
      await prisma.account.update({
        where: { userId: account.userId },
        data: { appleRefreshTokenEnc: await sealToken(account.userId, apple.clientId, token) },
      })
    }
  }
  return account.userId
}

/** POST /api/auth/apple/link: adds Apple to the signed-in profile's account. */
export async function linkApple(
  userId: string,
  input: { identityToken: unknown; authorizationCode: unknown; nonce: unknown; ip: string },
): Promise<void> {
  requireAppleLogin()
  await limit(`apple:ip:${input.ip}`)
  const account = await prisma.account.findUnique({ where: { userId }, select: { appleSub: true } })
  if (!account) {
    throw new AuthError("Secure your account with an email first, then link Apple.", 400, "no-account")
  }
  const apple: AppleIdentity = await verifyAppleIdentity(input)
  if (account.appleSub === apple.sub) return
  if (account.appleSub) {
    throw new AuthError("This account already has a different Apple ID linked. Unlink it first.", 409, "apple-already-linked")
  }
  const other = await prisma.account.findUnique({ where: { appleSub: apple.sub }, select: { userId: true } })
  if (other) {
    // Never merged: two profiles stay two profiles.
    throw new AuthError("This Apple ID is already linked to another theGRID account.", 409, "apple-in-use")
  }
  const token = await exchangeAppleCode(input.authorizationCode, apple.clientId)
  await prisma.account.update({
    where: { userId },
    data: { appleSub: apple.sub, appleRefreshTokenEnc: await sealToken(userId, apple.clientId, token) },
  })
}

/** DELETE /api/auth/apple/link: removes Apple, as long as another way in remains. */
export async function unlinkApple(userId: string): Promise<void> {
  const account = await prisma.account.findUnique({
    where: { userId },
    select: { appleSub: true, passwordHash: true, email: true },
  })
  if (!account?.appleSub) return
  if (!account.passwordHash || !account.email) {
    throw new AuthError(
      "Apple is your only way to sign in. Set a password first, or you'd be locked out.",
      400,
      "apple-only",
    )
  }
  await revokeAppleForUser(userId)
  await prisma.account.update({ where: { userId }, data: { appleSub: null, appleRefreshTokenEnc: null } })
}

/** Deletion's re-check for an Apple-only account: a fresh Apple sign-in with the same Apple ID. */
export async function confirmAppleForDeletion(
  appleSub: string,
  input: { identityToken: unknown; nonce: unknown },
): Promise<void> {
  const apple = await verifyAppleIdentity(input)
  if (apple.sub !== appleSub) throw new AuthError("That's a different Apple ID.", 403, "wrong-apple")
}

/**
 * Apple's server-to-server notifications (the endpoint is set on the App ID in the developer
 * portal). When someone stops using Apple with theGRID, or deletes their Apple ID, the link goes;
 * the account and its other logins stay.
 */
export async function handleAppleNotification(payload: unknown): Promise<void> {
  if (typeof payload !== "string") throw new AuthError("Bad notification.", 400, "bad-request")
  const claims = await verifyAppleJwt(payload)
  let events: { type?: string; sub?: string } = {}
  try {
    events = typeof claims.events === "string" ? JSON.parse(claims.events) : (claims.events as typeof events) ?? {}
  } catch {
    throw new AuthError("Bad notification.", 400, "bad-request")
  }
  console.log(`[auth apple] notification ${events.type ?? "?"}`)
  if ((events.type === "consent-revoked" || events.type === "account-delete") && events.sub) {
    await prisma.account.updateMany({
      where: { appleSub: events.sub },
      data: { appleSub: null, appleRefreshTokenEnc: null },
    })
  }
}
