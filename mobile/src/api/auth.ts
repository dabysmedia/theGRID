/**
 * The account endpoints (`/api/auth/*`): email + password sign-in, claiming a crew profile,
 * emailed codes, password resets and account deletion. Every refusal comes back as an
 * `ApiError` carrying the server's own sentence (shown as is) and its stable `code`.
 *
 * Sign-in answers (`login`, `verify`, `password/reset`) set the session cookie, exactly like the
 * picker's unlock; the session is then read back through `GET /api/users/session`.
 */
import { ApiError, apiJson } from "~/api/client"
import type { Profile } from "~/api/session"

/** Which ways in are open (`GET /api/auth/config`). */
export type AuthFlags = {
  /** The profile picker and PIN unlock. */
  legacyPinLogin: boolean
  /** Email sign-in, claiming a profile, account settings. */
  accountLogin: boolean
  /** Strangers can create accounts. */
  publicSignup: boolean
  /** Sign in with Apple, for accounts that linked it (never creates one). Absent on older servers. */
  appleLogin: boolean
}

/** Today's flags, and what the app assumes of a server that predates accounts. */
export const DEFAULT_FLAGS: AuthFlags = { legacyPinLogin: true, accountLogin: false, publicSignup: false, appleLogin: false }

/** `GET /api/auth/me`. */
export type AccountStatus = {
  flags: AuthFlags
  account: null | {
    email: string | null
    emailVerified: boolean
    hasPassword: boolean
    hasApple: boolean
    claimedAt: string | null
  }
  /** Show "Secure your account": accounts are on and this profile has none yet. */
  canClaim: boolean
  session: { method: string; client: string }
}

/** What a sign-in answers with (the session cookie comes with it). */
export type SignedIn = { success: true; user: Profile; created?: boolean }

const JSON_HEADERS = { "Content-Type": "application/json" }

function post<T>(path: string, body?: unknown): Promise<T> {
  return apiJson<T>(path, {
    method: "POST",
    headers: body === undefined ? undefined : JSON_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function isFlags(value: unknown): value is Omit<AuthFlags, "appleLogin"> & { appleLogin?: unknown } {
  if (!value || typeof value !== "object") return false
  const v = value as Record<string, unknown>
  return typeof v.legacyPinLogin === "boolean" && typeof v.accountLogin === "boolean" && typeof v.publicSignup === "boolean"
}

/**
 * The server's login switches. A server without the endpoint (one from before accounts) answers
 * 404: that is today's flags. Throws only when the server can't be reached or answers nonsense,
 * so the caller keeps what it had.
 */
export async function fetchAuthFlags(): Promise<AuthFlags> {
  try {
    const data = await apiJson<unknown>(`/api/auth/config?_=${Date.now()}`)
    if (isFlags(data)) {
      return {
        legacyPinLogin: data.legacyPinLogin,
        accountLogin: data.accountLogin,
        publicSignup: data.accountLogin && data.publicSignup,
        appleLogin: data.accountLogin && data.appleLogin === true,
      }
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return DEFAULT_FLAGS
    throw error
  }
  throw new ApiError("The server sent login settings the app doesn't understand.", 500)
}

export function fetchAccountStatus(): Promise<AccountStatus> {
  return apiJson<AccountStatus>(`/api/auth/me?_=${Date.now()}`)
}

export function login(email: string, password: string): Promise<SignedIn> {
  return post("/api/auth/login", { email, password })
}

/** From a signed-in (PIN) session: proves it's you with the PIN, mails a code to `email`. */
export function startClaim(pin: string, email: string, password: string): Promise<{ next: "code" }> {
  return post("/api/auth/claim", { pin, email, password })
}

/** With a personal claim code from Carlos: mails a code to `email`. */
export function startClaimWithCode(
  claimCode: string,
  email: string,
  password: string,
): Promise<{ next: "code"; profileName: string }> {
  return post("/api/auth/claim-code", { claimCode, email, password })
}

export function startSignup(name: string, email: string, password: string): Promise<{ next: "code" }> {
  return post("/api/auth/signup", { name, email, password })
}

/** Confirms a sign-up or claim code: the account exists and this device is signed in. */
export function verifyCode(email: string, code: string): Promise<SignedIn> {
  return post("/api/auth/verify", { email, code })
}

export function forgotPassword(email: string): Promise<{ next: "code"; message?: string }> {
  return post("/api/auth/password/forgot", { email })
}

/** New password from an emailed code: every other device is signed out, this one signed in. */
export function resetPassword(email: string, code: string, password: string): Promise<SignedIn> {
  return post("/api/auth/password/reset", { email, code, password })
}

/** Other devices are signed out; this one stays. */
export function changePassword(currentPassword: string, password: string): Promise<{ success: true }> {
  return post("/api/auth/password/change", { currentPassword, password })
}

/** Signs the profile out on every device, this one included. */
export function logoutEverywhere(): Promise<{ success: true; signedOut: number }> {
  return post("/api/auth/logout-all")
}

/**
 * Deletes the profile and everything in it. A password for an account, Apple's fresh sign-in for an
 * account that only has Apple (its link is revoked with Apple too), the PIN for a profile without one.
 */
export function deleteAccount(
  proof: { password: string } | { pin: string } | { identityToken: string; nonce: string },
): Promise<{ success: true; deleted: true }> {
  return post("/api/auth/delete", proof)
}

/* ── Sign in with Apple ─────────────────────────────────────────────────── */

/** What Apple's sheet hands back, with the server's nonce it was asked for. */
export type AppleProof = { identityToken: string; authorizationCode?: string; nonce: string }

/** A one-time value for Apple's sheet (it comes back inside Apple's token). */
export function appleNonce(): Promise<{ nonce: string }> {
  return apiJson<{ nonce: string }>(`/api/auth/apple/nonce?_=${Date.now()}`)
}

/** Signs in to the account this Apple ID is linked to. Never creates or merges one. */
export function loginWithApple(proof: AppleProof): Promise<SignedIn> {
  return post("/api/auth/apple/login", proof)
}

/** Links this Apple ID to the signed-in account; answers with the account as it is now. */
export function linkApple(proof: AppleProof): Promise<AccountStatus> {
  return post("/api/auth/apple/link", proof)
}

/** Unlinks Apple (revoked with Apple too). Refused when it is the account's only way in. */
export function unlinkApple(): Promise<AccountStatus> {
  return apiJson<AccountStatus>("/api/auth/apple/link", { method: "DELETE" })
}
