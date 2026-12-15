import Constants from "expo-constants"
import { Platform } from "react-native"

/** Port the local web server listens on (see scripts/dev-api.mjs). */
const DEV_API_PORT = 3100

/** In development, the address the phone loaded the app from: this computer, as the phone sees it. */
function devHost(): string | null {
  if (!__DEV__) return null
  return Constants.expoConfig?.hostUri?.split(":")[0] || null
}

function resolveApiUrl(): string | null {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim()
  if (configured) {
    const url = configured.replace(/\/+$/, "")
    // "localhost" means this computer to the browser build, but the phone itself
    // to a phone: there, swap in the computer's address the app was loaded from.
    const host = Platform.OS === "web" ? null : devHost()
    return host ? url.replace(/^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/, `$1${host}`) : url
  }
  // In development the phone reaches this computer at the address it loaded
  // the bundle from, so the local web server is on the same host.
  const host = devHost()
  if (host) return `http://${host}:${DEV_API_PORT}`
  // A release build never guesses: it talks to a server only when told which.
  return null
}

export const API_URL = resolveApiUrl()

export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached at all. */
  status: number
  /** The server's stable error code (`wrong-credentials`, `claimed`…), when it sent one. */
  code: string | null
  /** Seconds to wait before trying again (a 429's `Retry-After`), when given. */
  retryAfter: number | null
  constructor(message: string, status: number, code: string | null = null, retryAfter: number | null = null) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

let activeUserId: string | null = null
let onUnauthorized: (() => void) | null = null

export function setActiveUserId(id: string | null): void {
  activeUserId = id
}

/** The profile requests are sent for (null while signed out). */
export function getActiveUserId(): string | null {
  return activeUserId
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

/*
 * Some account steps replace the session cookie: confirming a claim signs the profile out on
 * every device, this one included, and hands this device a fresh cookie in the same answer.
 * A request that was already on its way with the old cookie then comes back 401, and must not
 * sign the app out. While such a step is in flight, and for any request sent before it ended,
 * a 401 is not taken as the session ending.
 */
let cookieSwaps = 0
let cookieEpoch = 0

/** Run `step`, which may replace the session cookie, without letting stray 401s sign the app out. */
export async function swappingSessionCookie<T>(step: () => Promise<T>): Promise<T> {
  cookieSwaps += 1
  try {
    return await step()
  } finally {
    cookieSwaps -= 1
    cookieEpoch += 1
  }
}

/*
 * Why the phone could not reach the server, in the system's own words: no connection, a name it
 * cannot find (a network or ad blocker filtering the domain), a certificate it will not trust (an
 * out-of-date iOS), or no answer. `fetch` only ever says "Network request failed"; React Native's
 * XMLHttpRequest keeps the system's reason as the response text, so a small request to
 * `/api/build` asks for it. Failures that land together share one question, and its answer holds
 * for a few seconds, so a screenful of failed requests sends one, not one each.
 */
const REASON_TTL_MS = 5_000
const REASON_TIMEOUT_MS = 10_000
let reasonAsked: { answeredAt: number | null; answer: Promise<string | null> } | null = null

function whyUnreachable(base: string): Promise<string | null> {
  if (Platform.OS === "web") return Promise.resolve(null) // a browser never says why
  if (reasonAsked && (reasonAsked.answeredAt === null || Date.now() - reasonAsked.answeredAt < REASON_TTL_MS)) {
    return reasonAsked.answer
  }
  const answer = new Promise<string | null>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.timeout = REASON_TIMEOUT_MS
    // It got through this time: the failure was a blip, with nothing more to say.
    xhr.onload = () => resolve(null)
    xhr.onerror = () => {
      const text = typeof xhr.responseText === "string" ? xhr.responseText.trim() : ""
      resolve(text ? text.slice(0, 240) : null)
    }
    xhr.ontimeout = () => resolve("The server did not answer in time.")
    try {
      xhr.open("GET", `${base}/api/build?_=${Date.now()}`)
      xhr.setRequestHeader("x-grid-client", "ios")
      xhr.send()
    } catch {
      resolve(null)
    }
  })
  const asked: { answeredAt: number | null; answer: Promise<string | null> } = { answeredAt: null, answer }
  void answer.then(() => {
    asked.answeredAt = Date.now()
  })
  reasonAsked = asked
  return answer
}

/** The phone's IANA time zone ("America/New_York"), sent with every request. */
const DEVICE_TIME_ZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
})()

/** Answers that are 401 for a reason other than the session ending (a wrong password). */
const NOT_A_SESSION_401 = new Set(["/api/auth/login"])

/**
 * The app's counterpart of the web app's `apiFetch`. The session itself is the
 * same `thegrid_session` cookie the browser uses; iOS stores it and sends it
 * back. Every request says it comes from the iOS app (`x-grid-client: ios`), so
 * an account session opened here lasts as long as an app session should.
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!API_URL) {
    throw new ApiError("No server address is set. Add EXPO_PUBLIC_API_URL.", 0)
  }
  const headers = new Headers(init?.headers)
  if (activeUserId) headers.set("x-user-id", activeUserId)
  headers.set("x-grid-client", "ios")
  // The server keeps the profile's time zone from this, so its "today" is the phone's.
  if (DEVICE_TIME_ZONE) headers.set("x-time-zone", DEVICE_TIME_ZONE)

  const epoch = cookieEpoch
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: "include" })
  } catch (error) {
    // A request the caller called off is not the server being out of reach.
    if (init?.signal?.aborted) throw error
    const reason = await whyUnreachable(API_URL)
    throw new ApiError(`Could not reach the server at ${API_URL}.${reason ? ` ${reason}` : ""}`, 0)
  }
  if (
    response.status === 401 &&
    cookieSwaps === 0 &&
    epoch === cookieEpoch &&
    !NOT_A_SESSION_401.has(path.split("?")[0])
  ) {
    onUnauthorized?.()
  }
  return response
}

export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(path, init)
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    // Not JSON; fall through to the status check.
  }
  if (!response.ok) {
    const body = data && typeof data === "object" ? (data as { error?: unknown; code?: unknown }) : null
    const message = typeof body?.error === "string" && body.error ? body.error : `Request failed (${response.status}).`
    const code = typeof body?.code === "string" ? body.code : null
    const retry = Number(response.headers.get("Retry-After"))
    throw new ApiError(message, response.status, code, Number.isFinite(retry) && retry > 0 ? retry : null)
  }
  return data as T
}
