import { NextRequest, NextResponse } from "next/server"
import { getPersonalKeyStatus, issuePersonalKey, revokePersonalKey } from "@/lib/agent/personal-key"
import { resolveSignedInUserId, UserError } from "@/lib/current-user"

const headers = { "Cache-Control": "private, no-store" }

async function manageKey(req: NextRequest, action: (userId: string) => Promise<object>) {
  try {
    const userId = await resolveSignedInUserId(req)
    return NextResponse.json(await action(userId), { headers })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    }
    console.error("[api/agent/key] Key management failed", error instanceof Error ? error.name : "Unknown error")
    return NextResponse.json({ error: "Could not manage your agent key." }, { status: 500, headers })
  }
}

export function GET(req: NextRequest) {
  return manageKey(req, async (userId) => ({ status: await getPersonalKeyStatus(userId) }))
}

export function POST(req: NextRequest) {
  return manageKey(req, issuePersonalKey)
}

export function DELETE(req: NextRequest) {
  return manageKey(req, async (userId) => {
    await revokePersonalKey(userId)
    return { status: null }
  })
}
