import { NextRequest, NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { removeCoverFile } from "@/lib/profile-cover-file"
import { cleanBio, isCoverPreset } from "@/lib/profile-look"

/**
 * The profile's header: `{ bio?, coverPreset? }`. Picking a design takes down an uploaded banner
 * photo (the photo wins while it is there).
 */
export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body: unknown = await req.json().catch(() => null)
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Nothing to save." }, { status: 400 })
    const input = body as { bio?: unknown; coverPreset?: unknown }

    const data: { bio?: string | null; coverPreset?: string; coverUrl?: null } = {}
    if ("bio" in input) {
      const bio = cleanBio(input.bio)
      if (bio === undefined) return NextResponse.json({ error: "Bio must be text." }, { status: 400 })
      data.bio = bio
    }
    if ("coverPreset" in input) {
      if (!isCoverPreset(input.coverPreset)) return NextResponse.json({ error: "Choose a banner." }, { status: 400 })
      data.coverPreset = input.coverPreset
      data.coverUrl = null
    }
    if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to save." }, { status: 400 })

    const before = data.coverUrl === null
      ? await prisma.user.findUnique({ where: { id: userId }, select: { coverUrl: true } })
      : null
    const user = await prisma.user.update({
      where: { id: userId },
      data,
      select: { bio: true, coverPreset: true, coverUrl: true },
    })
    if (before?.coverUrl) removeCoverFile(before.coverUrl)
    return NextResponse.json(user, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error("[user profile-look PATCH]", error)
    return NextResponse.json({ error: "Failed to save your profile." }, { status: 500 })
  }
}
