import { NextRequest, NextResponse } from "next/server"
import { resolveUserId, UserError } from "@/lib/current-user"
import { setShowcase } from "@/lib/trophies-server"

const headers = { "Cache-Control": "private, no-store" }

/** `{ ids }`: the earned trophies to pin to the profile card, in order (at most three). */
export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null
    const ids = await setShowcase(userId, body?.ids)
    if (ids == null) return NextResponse.json({ error: "Choose trophies to show." }, { status: 400, headers })
    return NextResponse.json({ showcase: ids }, { headers })
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status, headers })
    console.error("[trophies showcase] PUT", error)
    return NextResponse.json({ error: "Could not save your showcase." }, { status: 500, headers })
  }
}
