import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"
import { getWhoopConfig } from "@/lib/whoop/config"

const STATE_TTL_MS = 15 * 60 * 1000
const PURPOSE = "whoop-oauth"

function sign(payload: string): string {
  return createHmac("sha256", getWhoopConfig().clientSecret)
    .update(`${PURPOSE}.${payload}`)
    .digest("base64url")
}

/**
 * Signed, short-lived state binding the OAuth round trip to one profile.
 * (Whoop requires state to be at least 8 characters; this is far longer.)
 */
export function createWhoopOAuthState(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now() }), "utf8").toString(
    "base64url",
  )
  return `${payload}.${sign(payload)}`
}

export function parseWhoopOAuthState(state: string): { userId: string } {
  const [payload, sig] = state.split(".")
  if (!payload || !sig) throw new Error("Invalid OAuth state")
  const a = Buffer.from(sig)
  const b = Buffer.from(sign(payload))
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Invalid OAuth state signature")
  }
  const raw = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
    u?: string
    t?: number
  }
  if (!raw.u || typeof raw.t !== "number") throw new Error("Invalid OAuth state payload")
  if (Date.now() - raw.t > STATE_TTL_MS) throw new Error("OAuth state expired")
  return { userId: raw.u }
}
