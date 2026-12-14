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

  const epoch = cookieEpoch
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: "include" })
  } catch {
    throw new ApiError(`Could not reach the server at ${API_URL}.`, 0)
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
