import "server-only"

import { UserError } from "@/lib/current-user"

/**
 * Pictures people upload (profile photo, banner, community image) straight from a phone's
 * library: a 24–48 MP photo is 5–15 MB, far more than a banner or a tile needs, and every
 * viewer would download it. This turns an upload into a right-sized file: turned upright
 * (EXIF), shrunk to fit `maxWidth` × `maxHeight` (never enlarged), metadata dropped, and
 * re-encoded (JPEG stays JPEG, WebP stays WebP, PNG stays PNG only when it has transparency).
 */
export type UploadImageRules = {
  maxWidth: number
  maxHeight: number
  /** "inside": keep the whole picture; "cover": crop to exactly that shape, from the middle. */
  fit: "inside" | "cover"
  /** Largest file accepted before shrinking, in bytes. */
  maxBytes: number
}

export type PreparedImage = { bytes: Buffer; ext: "jpg" | "png" | "webp" }

const EXT: Record<string, PreparedImage["ext"]> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
/** What we keep when the image library can't run (it always can on the server; this is a guard). */
const FALLBACK_MAX_BYTES = 8 * 1024 * 1024

const megabytes = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`

/** Reads and checks an uploaded form field, then sizes it with `rules`. Throws UserError (400) for anything unusable. */
export async function prepareUploadImage(file: FormDataEntryValue | null, rules: UploadImageRules): Promise<PreparedImage> {
  if (!file || typeof file === "string") throw new UserError("No file provided.", 400)
  const declared = EXT[file.type]
  if (!declared) {
    throw new UserError(
      /hei[cf]/i.test(file.type) ? "HEIC photos can't be used yet. Choose a JPEG, PNG, or WebP image." : "Only JPEG, PNG, and WebP images are allowed.",
      400,
    )
  }
  if (file.size > rules.maxBytes) throw new UserError(`File too large. Maximum size is ${megabytes(rules.maxBytes)}.`, 400)
  const input = Buffer.from(await file.arrayBuffer())

  let sharp: typeof import("sharp")
  try {
    sharp = (await import("sharp")).default
  } catch (error) {
    console.error("[upload-image] sharp unavailable; storing the original", error)
    if (input.byteLength > FALLBACK_MAX_BYTES) {
      throw new UserError(`File too large. Maximum size is ${megabytes(FALLBACK_MAX_BYTES)}.`, 400)
    }
    return { bytes: input, ext: declared }
  }

  try {
    const source = sharp(input, { failOn: "error", limitInputPixels: 100_000_000 })
    const meta = await source.metadata()
    const format = meta.format === "jpeg" || meta.format === "png" || meta.format === "webp" ? meta.format : null
    if (!format) throw new UserError("That file isn't a JPEG, PNG, or WebP image.", 400)
    const pipeline = source
      .rotate()
      .resize({ width: rules.maxWidth, height: rules.maxHeight, fit: rules.fit, position: "centre", withoutEnlargement: true })
    if (format === "webp") return { bytes: await pipeline.webp({ quality: 84 }).toBuffer(), ext: "webp" }
    if (format === "png" && meta.hasAlpha) return { bytes: await pipeline.png({ compressionLevel: 9 }).toBuffer(), ext: "png" }
    return {
      bytes: await pipeline.flatten({ background: "#000000" }).jpeg({ quality: 84, mozjpeg: true }).toBuffer(),
      ext: "jpg",
    }
  } catch (error) {
    if (error instanceof UserError) throw error
    throw new UserError("That image couldn't be read. Try another one.", 400)
  }
}

/** Profile banner: wide, shown full-width at about 3:1. */
export const COVER_IMAGE: UploadImageRules = { maxWidth: 1800, maxHeight: 1800, fit: "inside", maxBytes: 25 * 1024 * 1024 }
/** Community tile: square, at most 4 rem on screen. */
export const COMMUNITY_IMAGE: UploadImageRules = { maxWidth: 512, maxHeight: 512, fit: "cover", maxBytes: 25 * 1024 * 1024 }
/** Profile photo: square, shown up to the profile card's size. */
export const AVATAR_IMAGE: UploadImageRules = { maxWidth: 640, maxHeight: 640, fit: "cover", maxBytes: 25 * 1024 * 1024 }
