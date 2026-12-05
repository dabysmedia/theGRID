import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"
import { getStravaConfig } from "@/lib/strava/config"

const STATE_TTL_MS = 15 * 60 * 1000
const PURPOSE = "strava-oauth"

function sign(payload: string): string {
  return createHmac("sha256", getStravaConfig().clientSecret)
    .update(`${PURPOSE}.${payload}`)
    .digest("base64url")
}

/** Signed, short-lived state binding the OAuth round trip to one profile. */
export function createStravaOAuthState(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, t: Date.now() }), "utf8").toString(
    "base64url",
  )
  return `${payload}.${sign(payload)}`
}

export function parseStravaOAuthState(state: string): { userId: string } {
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
