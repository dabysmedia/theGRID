import "server-only"

import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { UserError } from "@/lib/current-user"
import { getCommunityImagesUploadDir } from "@/lib/uploads-path"

/** Same limits as profile photos (src/app/api/users/avatar/route.ts). */
export const COMMUNITY_IMAGE_MAX_BYTES = 5 * 1024 * 1024
const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}
const URL_PREFIX = "/uploads/communities/"

/** Writes an uploaded image and returns its public URL. */
export async function saveCommunityImage(communityId: string, file: FormDataEntryValue | null) {
  if (!file || typeof file === "string") throw new UserError("No file provided.", 400)
  const ext = EXTENSION[file.type]
  if (!ext) throw new UserError("Only JPEG, PNG, and WebP images are allowed.", 400)
  const bytes = await file.arrayBuffer()
  if (bytes.byteLength > COMMUNITY_IMAGE_MAX_BYTES)
    throw new UserError("File too large. Maximum size is 5 MB.", 400)
  const dir = getCommunityImagesUploadDir()
  fs.mkdirSync(dir, { recursive: true })
  const safeId = communityId.replace(/[^a-zA-Z0-9_-]/g, "") || "community"
  const filename = `${safeId}-${randomUUID()}.${ext}`
  fs.writeFileSync(path.join(dir, filename), Buffer.from(bytes))
  return URL_PREFIX + filename
}

/** Deletes a stored community image by its public URL; ignores anything else. */
export function removeCommunityImageFile(url: string | null | undefined) {
  if (!url?.startsWith(URL_PREFIX)) return
  const name = path.basename(url)
  if (!name || name !== url.slice(URL_PREFIX.length) || name.includes("..")) return
  try {
    fs.unlinkSync(path.join(getCommunityImagesUploadDir(), name))
  } catch {
    /* already gone */
  }
}
