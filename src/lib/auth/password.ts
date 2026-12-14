import "server-only"

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto"
import { isCommonPassword } from "@/lib/auth/common-passwords"

/**
 * Account passwords: scrypt at OWASP's recommended strength (N=2^16, r=8, p=1, about 64 MB
 * per hash), run on libuv's thread pool so a login never blocks the server.
 *
 * Stored as `scrypt2$<log2 N>$<r>$<p>$<salt>$<hash>` (base64url). The parameters live inside
 * the hash, so they can be raised later; `verifyPassword` says when a stored hash is weaker
 * than today's and should be replaced at the next successful login. The prefix differs from
 * the PIN hashes (`scrypt$…`, src/lib/pin-hash.ts) so the two can never be confused.
 */

const PREFIX = "scrypt2"
const LOG_N = 16
const R = 8
const P = 1
const KEY_LEN = 32
const SALT_LEN = 16

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

function derive(password: string, salt: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const N = 2 ** logN
  const options: ScryptOptions = { N, r, p, maxmem: 256 * N * r }
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_LEN, options, (err, key) =>
      err ? reject(err) : resolve(key),
    )
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LEN)
  const key = await derive(password, salt, LOG_N, R, P)
  return [PREFIX, LOG_N, R, P, salt.toString("base64url"), key.toString("base64url")].join("$")
}

type Parsed = { logN: number; r: number; p: number; salt: Buffer; key: Buffer }

function parse(stored: string): Parsed | null {
  const parts = stored.split("$")
  if (parts.length !== 6 || parts[0] !== PREFIX) return null
  const [logN, r, p] = parts.slice(1, 4).map(Number)
  if (![logN, r, p].every(Number.isInteger)) return null
  // Bounds keep a corrupted or hostile row from asking for gigabytes of memory.
  if (logN < 10 || logN > 20 || r < 1 || r > 32 || p < 1 || p > 16) return null
  const salt = Buffer.from(parts[4], "base64url")
  const key = Buffer.from(parts[5], "base64url")
  if (salt.length < 8 || key.length !== KEY_LEN) return null
  return { logN, r, p, salt, key }
}

export type PasswordCheck = { ok: boolean; needsRehash: boolean }

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<PasswordCheck> {
  const parsed = stored ? parse(stored) : null
  if (!parsed) {
    await burnHashTime(password)
    return { ok: false, needsRehash: false }
  }
  const key = await derive(password, parsed.salt, parsed.logN, parsed.r, parsed.p)
  const ok = timingSafeEqual(key, parsed.key)
  const needsRehash = ok && (parsed.logN < LOG_N || parsed.r < R || parsed.p < P)
  return { ok, needsRehash }
}

const DUMMY_SALT = randomBytes(SALT_LEN)

/**
 * Spends the same time as a real check. Login calls this for an unknown email (or an
 * Apple-only account) so response time doesn't reveal who has an account.
 */
export async function burnHashTime(password: string): Promise<void> {
  await derive(password, DUMMY_SALT, LOG_N, R, P)
}

export type PasswordRule = "too-short" | "too-long" | "common" | "matches-identity"

/**
 * Sign-up and reset rules: 8–128 characters, not a common password, not the email or the
 * display name. No forced digits or symbols (NIST 800-63B).
 */
export function checkPasswordRules(
  password: string,
  identity: { email?: string | null; name?: string | null } = {},
): PasswordRule | null {
  const length = [...password.normalize("NFKC")].length
  if (length < PASSWORD_MIN) return "too-short"
  if (length > PASSWORD_MAX) return "too-long"
  if (isCommonPassword(password)) return "common"
  const lower = password.trim().toLowerCase()
  const email = identity.email?.trim().toLowerCase()
  const name = identity.name?.trim().toLowerCase()
  if (email && (lower === email || lower === email.split("@")[0])) return "matches-identity"
  if (name && lower === name) return "matches-identity"
  return null
}
