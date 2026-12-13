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
  constructor(message: string, status: number) {
    super(message)
    this.name = "ApiError"
    this.status = status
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

/**
 * The app's counterpart of the web app's `apiFetch`. The session itself is the
 * same `thegrid_session` cookie the browser uses; iOS stores it and sends it
 * back, so the server needs nothing app-specific.
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!API_URL) {
    throw new ApiError("No server address is set. Add EXPO_PUBLIC_API_URL.", 0)
  }
  const headers = new Headers(init?.headers)
  if (activeUserId) headers.set("x-user-id", activeUserId)

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: "include" })
  } catch {
    throw new ApiError(`Could not reach the server at ${API_URL}.`, 0)
  }
  if (response.status === 401) onUnauthorized?.()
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
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed (${response.status}).`
    throw new ApiError(message, response.status)
  }
  return data as T
}
