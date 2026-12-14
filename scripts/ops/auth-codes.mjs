/**
 * Code formats shared by the server (src/lib/auth/codes.ts re-exports these) and the admin
 * script that runs in the Railway shell (scripts/ops/auth-admin.mjs), so a claim code issued
 * by one is always recognised by the other. Plain JavaScript on purpose: the admin script runs
 * with bare `node` inside the container, where TypeScript isn't available.
 */
import { createHash, randomInt } from "node:crypto"

/** Crockford base32: no I, L, O or U, so codes survive being read aloud or retyped. */
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

/** 6-digit code for an email (sign-up, claim, reset). */
export function newEmailCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0")
}

/** Personal claim code, 10 characters (50 bits), shown as XXXXX-XXXXX. */
export function newClaimCode() {
  let out = ""
  for (let i = 0; i < 10; i++) out += CROCKFORD[randomInt(0, 32)]
  return `${out.slice(0, 5)}-${out.slice(5)}`
}

/** Accepts any spacing, dashes or case, and the usual look-alikes (O→0, I/L→1). */
export function normalizeClaimCode(input) {
  return String(input ?? "")
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
}

export function hashClaimCode(code) {
  return createHash("sha256").update(`claim:${normalizeClaimCode(code)}`).digest("hex")
}

/** Emailed codes are salted with their row id; only the latest one per address is live. */
export function hashEmailCode(id, code) {
  return createHash("sha256").update(`email:${id}:${String(code ?? "").replace(/\D/g, "")}`).digest("hex")
}

/** PINs anyone would try first. A profile with one of these can't claim with its PIN. */
export function isWeakPin(pin) {
  const p = String(pin ?? "")
  if (!/^\d{4,8}$/.test(p)) return true
  if (/^(\d)\1+$/.test(p)) return true
  const digits = [...p].map(Number)
  const step = digits[1] - digits[0]
  if ((step === 1 || step === -1) && digits.every((d, i) => i === 0 || d - digits[i - 1] === step)) return true
  if (/^(\d\d)\1+$/.test(p) || /^(\d\d\d)\1$/.test(p)) return true
  const year = Number(p)
  if (p.length === 4 && year >= 1950 && year <= 2030) return true
  return COMMON_PINS.has(p)
}

const COMMON_PINS = new Set(["1122", "2580", "0852", "6969", "1004", "2468", "1357", "1313", "112233", "102030", "696969", "8008", "5683", "0007"])
