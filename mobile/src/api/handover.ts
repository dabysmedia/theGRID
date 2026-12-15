import AsyncStorage from "@react-native-async-storage/async-storage"
import { Platform } from "react-native"

import { API_URL } from "~/api/client"

/*
 * The server moved address (2026-12-14: itslos.com → api.thegridfit.com, which some networks
 * don't block). The session is a cookie iOS keeps for the host that set it, so on the new address
 * the app would start out signed out. Once per phone, before the app first asks who is signed
 * in, it carries the session over: the old address hands back this phone's own session token,
 * and the new one sets that same session as its cookie (src/lib/auth/handover.ts on the server).
 *
 * Settled for good once the new address has a session (carried, or a fresh sign-in) or the old
 * one has none to give. A network that can't reach the old address (the reason for the move)
 * leaves it for a later launch; meanwhile the app is signed out and a sign-in settles it.
 */

/** Where this app used to talk to; drop an entry once no phone could still hold its session. */
const PREVIOUS_API_URLS = ["https://itslos.com"]

const SETTLED_KEY = "grid.sessionHandover.v1"
const TIMEOUT_MS = 5_000

type Outcome = "settled" | "later"

/** A request outside `apiFetch`: no 401 handling, nothing signs out. Null when there's no answer. */
async function ask(url: string, init: RequestInit = {}): Promise<Response | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const headers = new Headers(init.headers)
    headers.set("x-grid-client", "ios")
    return await fetch(url, { ...init, headers, credentials: "include", signal: controller.signal })
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function carryFrom(previous: string, current: string): Promise<Outcome> {
  // Signed in here already (a sign-in since the move, or an earlier hand-over): nothing to carry.
  const here = await ask(`${current}/api/users/session`)
  if (!here) return "later"
  if (here.ok) return "settled"

  const given = await ask(`${previous}/api/auth/handover`, { method: "POST" })
  if (!given) return "later"
  if (given.status === 401) return "settled" // nobody signed in there either
  if (!given.ok) return "later"
  const token: unknown = ((await given.json().catch(() => null)) as { token?: unknown } | null)?.token
  if (typeof token !== "string" || !token) return "later"

  const taken = await ask(`${current}/api/auth/handover/accept`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  })
  if (!taken) return "later"
  if (taken.status === 401) return "settled" // that session had ended
  return taken.ok ? "settled" : "later"
}

async function carry(): Promise<void> {
  const current = API_URL
  // Store builds only: a development build talks to a local server and has no session to carry.
  if (__DEV__ || Platform.OS === "web" || !current) return
  const previous = PREVIOUS_API_URLS.find((url) => url !== current)
  if (!previous) return
  const key = `${SETTLED_KEY}:${current}`
  if (await AsyncStorage.getItem(key).catch(() => null)) return
  if ((await carryFrom(previous, current)) === "settled") {
    await AsyncStorage.setItem(key, new Date().toISOString()).catch(() => {})
  }
}

let running: Promise<void> | null = null

/** Bring this phone's session over from the server's previous address, once. Never throws. */
export function carrySessionOver(): Promise<void> {
  running ??= carry()
    .catch(() => {})
    .finally(() => {
      running = null
    })
  return running
}
