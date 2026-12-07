import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"

/** Weight privacy: when on, the community sees this profile's weight trend, not its number. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { weightPrivate: true },
    })
    return NextResponse.json({ weightPrivate: Boolean(user?.weightPrivate) })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error("[user weight-privacy GET]", error)
    return NextResponse.json({ error: "Failed to load weight privacy." }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json().catch(() => ({}))
    if (typeof body?.weightPrivate !== "boolean") {
      return NextResponse.json({ error: "weightPrivate must be true or false." }, { status: 400 })
    }
    const user = await prisma.user.update({
      where: { id: userId },
      data: { weightPrivate: body.weightPrivate },
      select: { weightPrivate: true },
    })
    return NextResponse.json({ weightPrivate: user.weightPrivate })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error("[user weight-privacy PATCH]", error)
    return NextResponse.json({ error: "Failed to save weight privacy." }, { status: 500 })
  }
}
