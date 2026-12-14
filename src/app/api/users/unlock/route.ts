import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { verifyPin } from "@/lib/pin-hash"
import { createUserSession, revokeRequestSession, setUserSessionCookie } from "@/lib/user-session"
import { authFlags } from "@/lib/auth/flags"
import { clientIp, clientKind } from "@/lib/auth/request"
import { RATE_RULES, rateLimitHit, rateLimitPeek } from "@/lib/auth/rate-limit"

const MAX_FAILURES = 5
const LOCK_MINUTES = 15

export async function POST(req: NextRequest) {
  try {
    const flags = authFlags()
    if (!flags.legacyPinLogin) {
      return NextResponse.json({ error: "Sign in with your email.", code: "legacy-off" }, { status: 403 })
    }
    // Wrong PINs per IP, across profiles, on top of the per-profile lockout below.
    const ipKey = `pin:ip:${clientIp(req)}`
    const ipVerdict = await rateLimitPeek(ipKey, RATE_RULES.pinUnlockIp)
    if (!ipVerdict.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Try again in a few minutes.", code: "rate-limited" },
        { status: 429, headers: { "Retry-After": String(Math.ceil(ipVerdict.retryAfterMs / 1000)) } },
      )
    }
    const body = await req.json()
    const userId = typeof body.userId === "string" ? body.userId : ""
    const pin = typeof body.pin === "string" ? body.pin : ""

    if (!userId) {
      return NextResponse.json({ error: "userId is required." }, { status: 400 })
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        avatarColor: true,
        avatarUrl: true,
        pinHash: true,
        account: { select: { id: true } },
      },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 })
    }

    // A claimed profile signs in with its account, never its PIN again. Only while accounts
    // are on: switching ACCOUNT_LOGIN off is a rollback, and then the PIN must work.
    if (user.account && flags.accountLogin) {
      return NextResponse.json(
        { error: "This profile now signs in with email.", code: "claimed" },
        { status: 409 },
      )
    }

    const attempt = await prisma.userUnlockAttempt.findUnique({ where: { userId } })
    if (attempt?.blockedUntil && attempt.blockedUntil > new Date()) {
      return NextResponse.json(
        { error: "Too many attempts. Try again in a few minutes.", code: "rate-limited" },
        {
          status: 429,
          headers: { "Retry-After": String(Math.ceil((attempt.blockedUntil.getTime() - Date.now()) / 1000)) },
        },
      )
    }

    if (!user.pinHash) {
      await revokeRequestSession(req)
      const session = await createUserSession(user.id, { method: "pin", client: clientKind(req) })
      await prisma.userUnlockAttempt.deleteMany({ where: { userId } })
      const response = NextResponse.json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          avatarColor: user.avatarColor,
          avatarUrl: user.avatarUrl,
        },
      })
      setUserSessionCookie(response, session)
      return response
    }

    if (!verifyPin(pin, user.pinHash)) {
      await rateLimitHit(ipKey, RATE_RULES.pinUnlockIp)
      const failedCount = (attempt?.failedCount ?? 0) + 1
      await prisma.userUnlockAttempt.upsert({
        where: { userId },
        create: {
          userId,
          failedCount,
          blockedUntil:
            failedCount >= MAX_FAILURES
              ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000)
              : null,
        },
        update: {
          failedCount,
          blockedUntil:
            failedCount >= MAX_FAILURES
              ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000)
              : null,
        },
      })
      return NextResponse.json({ error: "Wrong PIN." }, { status: 403 })
    }

    await prisma.userUnlockAttempt.deleteMany({ where: { userId } })
    await revokeRequestSession(req)
    const session = await createUserSession(user.id, { method: "pin", client: clientKind(req) })
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl,
      },
    })
    setUserSessionCookie(response, session)
    return response
  } catch {
    return NextResponse.json({ error: "Unlock failed." }, { status: 500 })
  }
}
