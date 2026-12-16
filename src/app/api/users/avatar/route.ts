import { NextRequest, NextResponse } from "next/server"
import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { getAvatarsUploadDir } from "@/lib/uploads-path"
import { AVATAR_IMAGE, prepareUploadImage } from "@/lib/upload-image"

function ensureDir() {
  const dir = getAvatarsUploadDir()
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

function unlinkStoredAvatar(url: string | null | undefined) {
  if (!url?.startsWith("/uploads/avatars/")) return
  const name = path.basename(url)
  if (name.includes("..") || name.includes("/") || !name) return
  const fp = path.join(getAvatarsUploadDir(), name)
  try {
    if (fs.existsSync(fp)) fs.unlinkSync(fp)
  } catch {
    /* ignore */
  }
}

function publicPathForFile(filename: string) {
  return `/uploads/avatars/${filename}`
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const formData = await req.formData()
    // Squared, shrunk and turned upright before anything on disk changes.
    const { bytes, ext } = await prepareUploadImage(formData.get("file"), AVATAR_IMAGE)

    const existing = await prisma.user.findFirst({
      where: { id: userId },
      select: { avatarUrl: true },
    })
    if (existing?.avatarUrl) unlinkStoredAvatar(existing.avatarUrl)

    ensureDir()
    const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, "")
    const filename = `${safeId || "user"}-${randomUUID()}.${ext}`
    const filePath = path.join(getAvatarsUploadDir(), filename)
    fs.writeFileSync(filePath, bytes)

    const avatarUrl = publicPathForFile(filename)
    const user = await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl },
      select: { id: true, name: true, avatarColor: true, avatarUrl: true },
    })

    return NextResponse.json({ user }, { status: 201 })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    console.error("[users/avatar POST]", e)
    return NextResponse.json({ error: "Upload failed." }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const existing = await prisma.user.findFirst({
      where: { id: userId },
      select: { avatarUrl: true },
    })
    if (existing?.avatarUrl) unlinkStoredAvatar(existing.avatarUrl)

    const user = await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: null },
      select: { id: true, name: true, avatarColor: true, avatarUrl: true },
    })

    return NextResponse.json({ user })
  } catch (e) {
    if (e instanceof UserError) {
      return NextResponse.json({ error: e.message }, { status: e.status })
    }
    console.error("[users/avatar DELETE]", e)
    return NextResponse.json({ error: "Failed to remove avatar." }, { status: 500 })
  }
}
