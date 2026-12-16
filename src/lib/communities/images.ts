import "server-only"

import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { getCommunityImagesUploadDir } from "@/lib/uploads-path"
import { COMMUNITY_IMAGE, prepareUploadImage } from "@/lib/upload-image"

const URL_PREFIX = "/uploads/communities/"

/** Writes an uploaded image, squared and shrunk to a tile's size, and returns its public URL. */
export async function saveCommunityImage(communityId: string, file: FormDataEntryValue | null) {
  const { bytes, ext } = await prepareUploadImage(file, COMMUNITY_IMAGE)
  const dir = getCommunityImagesUploadDir()
  fs.mkdirSync(dir, { recursive: true })
  const safeId = communityId.replace(/[^a-zA-Z0-9_-]/g, "") || "community"
  const filename = `${safeId}-${randomUUID()}.${ext}`
  fs.writeFileSync(path.join(dir, filename), bytes)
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
