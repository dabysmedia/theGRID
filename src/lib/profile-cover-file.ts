import "server-only"

import fs from "node:fs"
import path from "node:path"

import { getAvatarsUploadDir } from "@/lib/uploads-path"

/**
 * Banner photos live with the avatars (`/uploads/avatars/cover-…`), so they are served, kept on
 * the uploads volume and cleaned up on account deletion the way avatars already are.
 */
export const COVER_PREFIX = "cover-"

/** Removes a stored banner photo; anything that isn't one is left alone. */
export function removeCoverFile(url: string | null | undefined) {
  if (!url?.startsWith(`/uploads/avatars/${COVER_PREFIX}`)) return
  const name = path.basename(url)
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) return
  try {
    const file = path.join(getAvatarsUploadDir(), name)
    if (fs.existsSync(file)) fs.unlinkSync(file)
  } catch {
    /* ignore */
  }
}
