import { NextRequest, NextResponse } from "next/server"
import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"

import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { COVER_PREFIX, removeCoverFile } from "@/lib/profile-cover-file"
import { getAvatarsUploadDir } from "@/lib/uploads-path"

const MAX_SIZE_BYTES = 8 * 1024 * 1024
const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
const select = { coverPreset: true, coverUrl: true, bio: true } as const

/** Uploads the profile's banner photo (it replaces the last one, and shows over the design). */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const file = (await req.formData()).get("file")
    if (!file || typeof file === "string") return NextResponse.json({ error: "No file provided." }, { status: 400 })
    const ext = EXTENSIONS[file.type]
    if (!ext) return NextResponse.json({ error: "Only JPEG, PNG, and WebP images are allowed." }, { status: 400 })
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength > MAX_SIZE_BYTES) {
      return NextResponse.json({ error: "File too large. Maximum size is 8 MB." }, { status: 400 })
    }

    const dir = getAvatarsUploadDir()
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, "") || "user"
    const filename = `${COVER_PREFIX}${safeId}-${randomUUID()}.${ext}`
    fs.writeFileSync(path.join(dir, filename), Buffer.from(bytes))

    const before = await prisma.user.findUnique({ where: { id: userId }, select: { coverUrl: true } })
    const user = await prisma.user.update({
      where: { id: userId },
      data: { coverUrl: `/uploads/avatars/${filename}` },
      select,
    })
    removeCoverFile(before?.coverUrl)
    return NextResponse.json(user, { status: 201 })
  } catch (error) {
    if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error("[users/cover POST]", error)
    return NextResponse.json({ error: "Upload failed." }, { status: 500 })
  }
}

/** Takes the banner photo down: the design shows again. */
export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const before = await prisma.user.findUnique({ where: { id: userId }, select: { coverUrl: true } })
    const user = await prisma.user.update({ where: { id: userId }, data: { coverUrl: null }, select })
    removeCoverFile(before?.coverUrl)
    return NextResponse.json(user)
  } catch (error) {
    if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error("[users/cover DELETE]", error)
    return NextResponse.json({ error: "Failed to remove the banner." }, { status: 500 })
  }
}
