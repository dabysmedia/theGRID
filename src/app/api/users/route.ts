import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { hashPin } from "@/lib/pin-hash"
import { createUserSession, revokeRequestSession, setUserSessionCookie } from "@/lib/user-session"
import { joinAutoJoinCommunities } from "@/lib/communities/scope"
import { authFlags } from "@/lib/auth/flags"
import { clientKind } from "@/lib/auth/request"

const AVATAR_COLORS = [
  "#3b82f6", "#ef4444", "#22c55e", "#a855f7", "#f59e0b",
  "#ec4899", "#6366f1", "#14b8a6", "#f97316", "#06b6d4",
]

const userListBaseSelect = {
  id: true,
  name: true,
  avatarColor: true,
  avatarUrl: true,
} as const

const workCycleSelect = {
  workCycleEnabled: true,
  workCycleAnchorDate: true,
  workCycleLength: true,
  workCyclePatternJson: true,
  workoutGoalPerCycle: true,
  trainingStyle: true,
  trainingSplit: true,
  protocolEnabled: true,
} as const

export async function GET() {
  try {
    // The picker goes away at the switch-over; switching LEGACY_PIN_LOGIN back on restores it.
    if (!authFlags().legacyPinLogin) {
      return NextResponse.json(
        { error: "Sign in with your email.", code: "legacy-off" },
        { status: 410, headers: { "Cache-Control": "no-store" } },
      )
    }
    const users = await prisma.user.findMany({
      // This endpoint powers the locked profile picker, so expose identity only.
      // Private settings are restored from the authenticated session endpoint.
      select: { ...userListBaseSelect, account: { select: { origin: true } } },
      orderBy: { createdAt: "asc" },
    })
    // Profiles made by sign-up never appear in the picker; claimed ones are marked so the
    // client sends them to email sign-in instead of the PIN pad.
    return NextResponse.json(
      users
        .filter((u) => u.account?.origin !== "signup")
        .map(({ account, ...u }) => ({ ...u, claimed: !!account })),
      // Never cached: the answer flips with LEGACY_PIN_LOGIN, and a cached 410 would outlive a rollback.
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (e) {
    console.error("[users GET]", e)
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!authFlags().legacyPinLogin) {
      return NextResponse.json({ error: "Create an account in the app.", code: "legacy-off" }, { status: 403 })
    }
    const body = await req.json()
    const name = typeof body.name === "string" ? body.name.trim() : ""
    if (!name) {
      return NextResponse.json({ error: "Name is required." }, { status: 400 })
    }
    if (name.length > 40) {
      return NextResponse.json({ error: "Name must be 40 characters or fewer." }, { status: 400 })
    }
    const pin = typeof body.pin === "string" ? body.pin : ""
    if (!/^\d{4,8}$/.test(pin)) {
      return NextResponse.json({ error: "PIN must be 4–8 digits." }, { status: 400 })
    }

    const count = await prisma.user.count()
    const avatarColor = body.avatarColor || AVATAR_COLORS[count % AVATAR_COLORS.length]

    const user = await prisma.user.create({
      data: {
        name,
        pinHash: hashPin(pin),
        avatarColor,
      },
      select: {
        id: true,
        name: true,
        avatarColor: true,
        avatarUrl: true,
        vacationResumeDate: true,
        // Null on a new profile; with createdAt, what opens the setup wizard.
        onboardingCompletedAt: true,
        createdAt: true,
        ...workCycleSelect,
      },
    })
    // New profiles join the communities that take everyone (the original crew), as every
    // profile always has. A failure here must not lose the new profile.
    await joinAutoJoinCommunities(user.id).catch((err) =>
      console.error("[users POST] could not join auto-join communities", err),
    )
    await revokeRequestSession(req)
    const session = await createUserSession(user.id, { method: "pin", client: clientKind(req) })
    const response = NextResponse.json(user, { status: 201 })
    setUserSessionCookie(response, session)
    return response
  } catch (e) {
    console.error("[users POST]", e)
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 })
  }
}
