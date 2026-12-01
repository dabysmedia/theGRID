import "server-only"

import { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveSessionUserId } from "@/lib/user-session"
import { AgentAccessError } from "@/lib/agent/access"
import { authenticatePersonalKey, personalKeyFromRequest } from "@/lib/agent/personal-key"
import { matchTrackingRoute } from "@/lib/agent/tracking-routes"

const HEADER_KEY = "x-user-id"

export async function resolveUserId(req: NextRequest): Promise<string> {
  const key = personalKeyFromRequest(req)
  if (key) {
    if (!matchTrackingRoute(req.nextUrl.pathname, req.method)) {
      throw new UserError("Agent keys are only allowed on tracking endpoints.", 403)
    }
    try {
      const user = await authenticatePersonalKey(key)
      const requestedUserId = req.headers.get(HEADER_KEY)
      if (requestedUserId && requestedUserId !== user.id) {
        throw new UserError("This key can only access its own profile.", 403)
      }
      return user.id
    } catch (error) {
      if (error instanceof AgentAccessError) throw new UserError(error.message, error.status)
      throw error
    }
  }
  return resolveSignedInUserId(req)
}

export async function resolveSignedInUserId(req: NextRequest): Promise<string> {
  if (req.headers.has("authorization")) {
    throw new UserError("This endpoint requires a signed-in browser session.", 401)
  }
  const sessionUserId = await resolveSessionUserId(req)
  if (!sessionUserId) {
    throw new UserError("Your session has expired. Please unlock your profile again.", 401)
  }

  const requestedUserId = req.headers.get(HEADER_KEY)
  if (requestedUserId && requestedUserId !== sessionUserId) {
    throw new UserError("This session cannot access the selected profile.", 403)
  }

  const user = await prisma.user.findUnique({
    where: { id: sessionUserId },
    select: { id: true },
  })
  if (!user) {
    throw new UserError("User not found.", 404)
  }
  return user.id
}

export async function requireProtocolEnabled(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { protocolEnabled: true },
  })
  if (!user) throw new UserError("User not found.", 404)
  if (!user.protocolEnabled) {
    throw new UserError("Protocol tracking is disabled for this profile.", 403)
  }
}

export class UserError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = "UserError"
    this.status = status
  }
}
