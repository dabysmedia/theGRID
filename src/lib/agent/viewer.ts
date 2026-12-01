import "server-only"

import type { NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { AgentAccessError, resolvePublicAgentProfile } from "@/lib/agent/access"
import { authenticatePersonalKey, personalKeyFromRequest } from "@/lib/agent/personal-key"
import { resolveSessionTokenUserId, USER_SESSION_COOKIE } from "@/lib/user-session"

export interface AgentViewer {
  id: string
  name: string
  via: "session" | "public" | "key"
}

export function agentViewerHeaders(viewer: AgentViewer) {
  return {
    "Cache-Control": viewer.via === "public"
      ? "public, max-age=60, stale-while-revalidate=300"
      : "private, no-store",
    "Vary": "Authorization, Cookie",
    "X-Robots-Tag": viewer.via === "public" ? "index, follow" : "noindex, nofollow",
  }
}

async function profileById(userId: string): Promise<{ id: string; name: string } | null> {
  return prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true } })
}

/**
 * Profile an agent read surface should serve. An authenticated browser session
 * always wins (so the signed-in user sees their own data); otherwise the public
 * crawl profile is used, which throws AgentAccessError when disabled.
 */
export async function resolveAgentViewer(
  sessionToken: string | undefined
): Promise<AgentViewer> {
  const sessionUserId = await resolveSessionTokenUserId(sessionToken)
  if (sessionUserId) {
    const user = await profileById(sessionUserId)
    if (!user) throw new AgentAccessError("Session profile not found.", 404)
    return { ...user, via: "session" }
  }
  const publicProfile = await resolvePublicAgentProfile()
  return { ...publicProfile, via: "public" }
}

export async function resolveAgentViewerFromRequest(req: NextRequest): Promise<AgentViewer> {
  const key = personalKeyFromRequest(req)
  if (key) {
    const { id, name } = await authenticatePersonalKey(key)
    const requestedUser = req.headers.get("x-user-id")
    if (requestedUser && requestedUser !== id) {
      throw new AgentAccessError("This key can only access its own profile.", 403)
    }
    return { id, name, via: "key" }
  }
  return resolveAgentViewer(req.cookies.get(USER_SESSION_COOKIE)?.value)
}
