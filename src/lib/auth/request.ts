import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import type { SessionClient } from "@/lib/user-session"

/** The caller's IP for rate limits. Railway's proxy puts the client first in X-Forwarded-For. */
export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  return forwarded || req.headers.get("x-real-ip")?.trim() || "unknown"
}

/** The app sends `x-grid-client: ios`; everything else is the web. */
export function clientKind(req: NextRequest): SessionClient {
  return req.headers.get("x-grid-client")?.trim().toLowerCase() === "ios" ? "ios" : "web"
}

/** Trimmed, lower-cased, plausibly an address; null otherwise. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const email = raw.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) return null
  return email
}

/** A refusal the routes turn into a JSON error with a stable `code` the apps can branch on. */
export class AuthError extends Error {
  status: number
  code: string
  retryAfterMs: number
  constructor(message: string, status: number, code: string, retryAfterMs = 0) {
    super(message)
    this.name = "AuthError"
    this.status = status
    this.code = code
    this.retryAfterMs = retryAfterMs
  }
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body = await req.json()
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export function str(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** Translates thrown errors into responses; never leaks internals. */
export function authErrorResponse(err: unknown, where: string): NextResponse {
  if (err instanceof AuthError) {
    const headers: Record<string, string> = { "Cache-Control": "no-store" }
    if (err.retryAfterMs > 0) headers["Retry-After"] = String(Math.ceil(err.retryAfterMs / 1000))
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status, headers })
  }
  console.error(`[auth ${where}]`, err)
  return NextResponse.json(
    { error: "Something went wrong. Try again.", code: "server-error" },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  )
}
