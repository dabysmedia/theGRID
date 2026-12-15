import "server-only"

import { createHash, randomBytes } from "node:crypto"
import type { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { authFlags } from "@/lib/auth/flags"

export const USER_SESSION_COOKIE = "thegrid_session"

const DAY_MS = 24 * 60 * 60 * 1000
/** Legacy PIN sessions: fixed 30 days from unlock, as before accounts. */
const PIN_SESSION_MS = 30 * DAY_MS
/** Account sessions last this long after their last use: shorter on the web, long in the app. */
const ACCOUNT_SESSION_MS = { web: 30 * DAY_MS, ios: 180 * DAY_MS } as const
/** Sliding sessions are written back at most this often, so reads stay reads. */
const TOUCH_EVERY_MS = 60 * 60 * 1000
/**
 * The cookie outlives every server-side lifetime (browsers cap cookies at 400 days); the
 * server's own expiry decides when a session ends.
 */
const ACCOUNT_COOKIE_MS = 180 * DAY_MS

export type SessionMethod = "pin" | "password" | "apple"
export type SessionClient = "web" | "ios"

export type SessionInfo = {
  id: string
  userId: string
  method: SessionMethod
  client: SessionClient
  expiresAt: Date
}

export function digestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

function lifetimeMs(method: SessionMethod, client: SessionClient): number {
  return method === "pin" ? PIN_SESSION_MS : ACCOUNT_SESSION_MS[client]
}

export async function createUserSession(
  userId: string,
  opts: { method?: SessionMethod; client?: SessionClient } = {},
): Promise<{ token: string; expiresAt: Date; cookieExpiresAt: Date }> {
  const method = opts.method ?? "pin"
  const client = opts.client ?? "web"
  const token = randomBytes(32).toString("base64url")
  const now = Date.now()
  const expiresAt = new Date(now + lifetimeMs(method, client))
  await prisma.userSession.create({
    data: {
      id: digestToken(token),
      userId,
      expiresAt,
      method,
      client,
      lastUsedAt: method === "pin" ? null : new Date(now),
    },
  })
  return { token, expiresAt, cookieExpiresAt: sessionCookieExpiry({ method, expiresAt }, now) }
}

/** When the cookie carrying a session expires: with a PIN session, long after an account one. */
export function sessionCookieExpiry(session: { method: SessionMethod; expiresAt: Date }, now = Date.now()): Date {
  return session.method === "pin" ? session.expiresAt : new Date(now + ACCOUNT_COOKIE_MS)
}

/**
 * The live session behind a cookie token, or null. Ends expired sessions, refuses PIN sessions
 * once the legacy picker is switched off (without deleting them, so switching it back on is a
 * full rollback), and slides account sessions forward as they're used.
 */
export async function resolveSession(token: string | undefined): Promise<SessionInfo | null> {
  if (!token) return null
  const id = digestToken(token)
  const session = await prisma.userSession.findUnique({
    where: { id },
    select: { userId: true, expiresAt: true, method: true, client: true, lastUsedAt: true },
  })
  if (!session) return null
  const now = new Date()
  if (session.expiresAt <= now) {
    await prisma.userSession.deleteMany({ where: { id } })
    return null
  }
  const method = (["pin", "password", "apple"].includes(session.method) ? session.method : "pin") as SessionMethod
  const client: SessionClient = session.client === "ios" ? "ios" : "web"
  if (method === "pin" && !authFlags().legacyPinLogin) return null

  let expiresAt = session.expiresAt
  if (method !== "pin" && (!session.lastUsedAt || now.getTime() - session.lastUsedAt.getTime() >= TOUCH_EVERY_MS)) {
    expiresAt = new Date(now.getTime() + lifetimeMs(method, client))
    await prisma.userSession
      .update({ where: { id }, data: { lastUsedAt: now, expiresAt } })
      .catch(() => {
        /* signed out in the meantime */
      })
  }
  return { id, userId: session.userId, method, client, expiresAt }
}

export async function resolveSessionUserId(req: NextRequest): Promise<string | null> {
  return (await resolveSession(req.cookies.get(USER_SESSION_COOKIE)?.value))?.userId ?? null
}

export async function resolveRequestSession(req: NextRequest): Promise<SessionInfo | null> {
  return resolveSession(req.cookies.get(USER_SESSION_COOKIE)?.value)
}

export async function resolveSessionTokenUserId(token: string | undefined): Promise<string | null> {
  return (await resolveSession(token))?.userId ?? null
}

export async function revokeRequestSession(req: NextRequest): Promise<void> {
  const token = req.cookies.get(USER_SESSION_COOKIE)?.value
  if (!token) return
  await prisma.userSession.deleteMany({ where: { id: digestToken(token) } })
}

/** Signs a profile out everywhere, optionally keeping one session (the device asking). */
export async function revokeUserSessions(userId: string, keepSessionId?: string): Promise<number> {
  const { count } = await prisma.userSession.deleteMany({
    where: { userId, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
  })
  return count
}

export function setUserSessionCookie(
  response: NextResponse,
  session: { token: string; expiresAt: Date; cookieExpiresAt?: Date },
): void {
  response.cookies.set(USER_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: session.cookieExpiresAt ?? session.expiresAt,
  })
}

export function clearUserSessionCookie(response: NextResponse): void {
  response.cookies.set(USER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  })
}
