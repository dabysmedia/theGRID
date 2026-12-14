import "server-only"

import type { NextRequest } from "next/server"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { clientKind } from "@/lib/auth/request"
import {
  createUserSession,
  revokeRequestSession,
  setUserSessionCookie,
  type SessionMethod,
} from "@/lib/user-session"

/**
 * Opens a session for `userId` on this device and answers like the picker's unlock does
 * (`{ success, user }` + the session cookie), so clients handle both the same way.
 */
export async function signedInResponse(
  req: NextRequest,
  userId: string,
  method: SessionMethod,
  extra: Record<string, unknown> = {},
): Promise<NextResponse> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, avatarColor: true, avatarUrl: true },
  })
  await revokeRequestSession(req)
  const session = await createUserSession(userId, { method, client: clientKind(req) })
  const response = NextResponse.json({ success: true, user, ...extra }, { headers: { "Cache-Control": "no-store" } })
  setUserSessionCookie(response, session)
  return response
}

export function ok(body: Record<string, unknown> = {}): NextResponse {
  return NextResponse.json({ success: true, ...body }, { headers: { "Cache-Control": "no-store" } })
}
