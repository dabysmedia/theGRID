import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { rememberTimeZone } from "@/lib/user-time-zone"
import { loadUserVacations } from "@/lib/vacation-server"
import {
  clearUserSessionCookie,
  resolveSessionUserId,
  revokeRequestSession,
} from "@/lib/user-session"

const sessionUserSelect = {
  id: true,
  name: true,
  avatarColor: true,
  avatarUrl: true,
  // The profile's header: its banner and the line under the name.
  coverPreset: true,
  coverUrl: true,
  bio: true,
  vacationResumeDate: true,
  workCycleEnabled: true,
  workCycleAnchorDate: true,
  workCycleLength: true,
  workCyclePatternJson: true,
  workoutGoalPerCycle: true,
  trainingStyle: true,
  trainingSplit: true,
  protocolEnabled: true,
  onboardingCompletedAt: true,
  // Guide me (null) or I'll plan myself: how loudly the hub asks for the week's plan.
  planMode: true,
  // With onboardingCompletedAt, decides whether setup opens on its own (lib/onboarding/auto-prompt).
  createdAt: true,
} as const

/*
 * GET only reads. It never clears the cookie: an answer about the cookie a request went out with
 * can land after a sign-in set a new one, and clearing then would sign that new session out. A
 * dead cookie is harmless; the next sign-in replaces it and the server refuses it until then.
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveSessionUserId(req)
    if (!userId) return NextResponse.json({ authenticated: false }, { status: 401 })
    // The phone's time zone becomes the profile's, so the server's "today" is the member's.
    const saved = await prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } })
    if (saved) await rememberTimeZone(req, userId, saved.timeZone).catch((error) => console.error("[users/session] time zone", error))
    // A planned vacation that starts (or ends) today flips `vacationResumeDate` here.
    await loadUserVacations(userId).catch((error) => console.error("[users/session] vacations", error))
    const user = await prisma.user.findUnique({ where: { id: userId }, select: sessionUserSelect })
    if (!user) return NextResponse.json({ authenticated: false }, { status: 401 })
    return NextResponse.json({ authenticated: true, user })
  } catch (error) {
    console.error("[users/session GET]", error)
    return NextResponse.json({ error: "Could not restore the session." }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await revokeRequestSession(req)
  } catch (error) {
    console.error("[users/session DELETE]", error)
  }
  const response = NextResponse.json({ success: true })
  clearUserSessionCookie(response)
  return response
}
