import { apiFetch, changeSession, reportSessionExpired } from "@/lib/api-fetch"

/**
 * Client side of account login (server: src/lib/auth, src/app/api/auth). Everything here stays
 * dormant until GET /api/auth/config says `accountLogin: true`; with today's switches the web
 * looks and behaves exactly as before accounts.
 */

/** GET /api/auth/config — which ways in are open (src/lib/auth/flags.ts). */
export type AuthConfig = {
  legacyPinLogin: boolean
  accountLogin: boolean
  publicSignup: boolean
}

/** Today's switches: the profile picker only. Used until the server answers, and if it can't. */
export const DEFAULT_AUTH_CONFIG: AuthConfig = {
  legacyPinLogin: true,
  accountLogin: false,
  publicSignup: false,
}

/** Reads the config answer defensively; anything unexpected keeps today's picker. */
export function parseAuthConfig(raw: unknown): AuthConfig {
  if (!raw || typeof raw !== "object") return DEFAULT_AUTH_CONFIG
  const value = raw as Record<string, unknown>
  const accountLogin = value.accountLogin === true
  return {
    // Same safety rule as the server: with both logins off the picker stays.
    legacyPinLogin: !(value.legacyPinLogin === false && accountLogin),
    accountLogin,
    publicSignup: accountLogin && value.publicSignup === true,
  }
}

/**
 * - `picker`: the PIN picker only (today).
 * - `transition`: the picker plus email sign-in and the "Secure your account" banner.
 * - `signin`: email sign-in only (after the switch-over, or when GET /api/users answers 410).
 */
export type LoginMode = "picker" | "transition" | "signin"

export function loginModeFor(config: AuthConfig, pickerGone = false): LoginMode {
  if (pickerGone || !config.legacyPinLogin) return "signin"
  return config.accountLogin ? "transition" : "picker"
}

/** GET /api/auth/me for the signed-in profile. */
export type AccountStatus = {
  account: null | {
    email: string | null
    emailVerified: boolean
    hasPassword: boolean
    hasApple: boolean
    claimedAt: string | null
  }
  /** Show "Secure your account": accounts are on and this profile has none yet. */
  canClaim: boolean
  session: { method: "pin" | "password" | "apple"; client: "web" | "ios" }
}

/** What every sign-in answers with (login, reset, verify), shaped like the picker's unlock. */
export type SignedInUser = { id: string; name: string; avatarColor: string; avatarUrl: string | null }
export type SignInResponse = { success: true; user: SignedInUser }

export type AuthFailure = { ok: false; status: number; code: string; error: string }
export type AuthResult<T> = { ok: true; data: T } | AuthFailure

export const NETWORK_ERROR = "Could not reach the server. Try again."

/**
 * Turns an error answer into what the screen shows. The server's `error` text is meant to be
 * shown as is (429s included: it already says how long to wait); `code` is for branching.
 */
export function authFailure(status: number, body: unknown): AuthFailure {
  const value = body && typeof body === "object" ? (body as Record<string, unknown>) : {}
  const text = typeof value.error === "string" ? value.error.trim() : ""
  const code = typeof value.code === "string" ? value.code : status === 429 ? "rate-limited" : ""
  const fallback = status === 429 ? "Too many attempts. Try again in a few minutes." : "Something went wrong. Try again."
  return { ok: false, status, code, error: text || fallback }
}

/**
 * POSTs to an auth endpoint. Signed-in calls go through `apiFetch`, so a 401 there still means
 * the session ended. Sign-in itself must not: its 401 means a wrong email or password, and
 * apiFetch would take that as an expired session and sign out whoever is in on this device.
 *
 * `signIn` (login, reset, verify) sets a new session cookie and `changesSession` (sign out
 * everywhere, delete) clears it: both run through `changeSession`, so a 401 from a request that
 * went out with the old cookie can't sign the device out of the new one.
 */
export async function authPost<T>(
  path: string,
  body: Record<string, unknown> = {},
  { signIn = false, changesSession = signIn }: { signIn?: boolean; changesSession?: boolean } = {},
): Promise<AuthResult<T>> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  }
  try {
    const send = () => (signIn ? fetch(path, { ...init, credentials: "same-origin" }) : apiFetch(path, init))
    const res = changesSession ? await changeSession(send) : await send()
    // apiFetch ignores 401s during a session change; this one is the change's own answer.
    if (changesSession && !signIn && res.status === 401) reportSessionExpired()
    const data: unknown = await res.json().catch(() => null)
    if (res.ok) return { ok: true, data: data as T }
    return authFailure(res.status, data)
  } catch {
    return { ok: false, status: 0, code: "network", error: NETWORK_ERROR }
  }
}

/** Emailed codes are 6 digits; keeps what was typed or pasted to digits only. */
export function cleanEmailCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, 6)
}

/** The password rules the server enforces that the form can say up front. */
export const PASSWORD_HINT = "At least 8 characters. Not your email or name."
