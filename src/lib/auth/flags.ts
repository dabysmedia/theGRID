/**
 * Login switches, read from the server's environment on every call so a Railway variable
 * change (which restarts the service) is all it takes to flip one. No release needed.
 *
 * - LEGACY_PIN_LOGIN (default on): the profile picker, PIN unlock and picker profile creation.
 *   Turning it off is the switch-over; turning it back on is the rollback.
 * - ACCOUNT_LOGIN (default off): email/Apple sign-in, claiming a profile, account settings.
 * - PUBLIC_SIGNUP (default off): strangers can create accounts. Needs ACCOUNT_LOGIN.
 * - APPLE_LOGIN (default off): Sign in with Apple and linking an Apple ID in Settings, for
 *   accounts that already exist (never a new account). Needs ACCOUNT_LOGIN.
 *
 * Safety rules, applied whatever the environment says:
 * - Both logins off would lock everyone out, so the picker stays on in that case.
 * - Sign-up and Apple never open while account login is off.
 */

export type AuthFlags = {
  legacyPinLogin: boolean
  accountLogin: boolean
  publicSignup: boolean
  appleLogin: boolean
}

type Env = Record<string, string | undefined>

const TRUE = new Set(["1", "true", "on", "yes"])
const FALSE = new Set(["0", "false", "off", "no"])

/** Reads one switch. Anything unrecognised (a typo, an empty value) keeps the safe default. */
export function readFlag(value: string | undefined, fallback: boolean): boolean {
  const v = value?.trim().toLowerCase()
  if (!v) return fallback
  if (TRUE.has(v)) return true
  if (FALSE.has(v)) return false
  return fallback
}

export function authFlags(env: Env = process.env): AuthFlags {
  const accountLogin = readFlag(env.ACCOUNT_LOGIN, false)
  let legacyPinLogin = readFlag(env.LEGACY_PIN_LOGIN, true)
  if (!legacyPinLogin && !accountLogin) legacyPinLogin = true
  const publicSignup = accountLogin && readFlag(env.PUBLIC_SIGNUP, false)
  const appleLogin = accountLogin && readFlag(env.APPLE_LOGIN, false)
  return { legacyPinLogin, accountLogin, publicSignup, appleLogin }
}
