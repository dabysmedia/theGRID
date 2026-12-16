/**
 * Choosing and uploading pictures: the profile photo (`POST /api/users/avatar`), the banner
 * (`POST /api/users/cover`) and, through `pickSquareImage` / `uploadImage`, a community's image.
 * The system picker crops squares, in place of the web's crop dialog. Used by Edit profile, plan
 * setup's photo step for a new profile, and the communities list.
 *
 * The server turns every upload upright and shrinks it to the size it is shown at, so a full
 * phone photo is fine to send. What it can't read is HEIC, the iPhone camera's own format: the
 * pickers ask iOS for its most compatible form, which hands HEIC photos over as JPEG.
 */
import * as ImagePicker from "expo-image-picker"
import { Platform } from "react-native"

import { apiFetch } from "~/api/client"
import { localFilePart } from "~/api/filePart"

/** The server's own limit (src/lib/upload-image.ts): checked here first, so nothing that big is sent. */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"]

export type AvatarPick =
  | { kind: "picked"; asset: ImagePicker.ImagePickerAsset }
  | { kind: "cancelled" }
  /** Not usable: the message says why. */
  | { kind: "refused"; message: string }

async function pick(options: ImagePicker.ImagePickerOptions): Promise<AvatarPick> {
  let result: ImagePicker.ImagePickerResult
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      // HEIC → JPEG on iOS (the picker's default keeps HEIC, which the server can't read).
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      ...options,
    })
  } catch {
    return { kind: "refused", message: "Photos are not available here." }
  }
  const asset = result.canceled ? null : result.assets[0]
  if (!asset) return { kind: "cancelled" }
  const type = asset.mimeType?.toLowerCase()
  if (type && !ALLOWED_TYPES.includes(type)) {
    return {
      kind: "refused",
      message: /hei[cf]/.test(type) ? "That photo is in HEIC. Choose another one, or a screenshot of it." : "Use a JPEG, PNG, or WebP image.",
    }
  }
  if (asset.fileSize != null && asset.fileSize > MAX_UPLOAD_BYTES) {
    return { kind: "refused", message: "Image is too large. Choose one under 25 MB." }
  }
  return { kind: "picked", asset }
}

/** Opens the photo library with a square crop: a profile photo or a community's image. */
export function pickSquareImage(): Promise<AvatarPick> {
  return pick({ allowsEditing: true, aspect: [1, 1], quality: 0.85 })
}

export const pickAvatarImage = pickSquareImage

/**
 * Opens the photo library for a banner. Android crops it to the banner's shape; iOS can only crop
 * to a square, which would spoil a banner, so there the whole picture is taken and the banner
 * shows its middle.
 */
export function pickCoverImage(): Promise<AvatarPick> {
  return pick({ allowsEditing: Platform.OS === "android", aspect: [3, 1], quality: 0.8 })
}

export type UploadResult<T = unknown> = { ok: true; data: T } | { ok: false; message: string }

/**
 * Sends a picked picture as the `file` field of a multipart POST. Resolves with the server's
 * answer, or its reason for refusing it; throws only when the server can't be reached.
 */
export async function uploadImage<T = unknown>(path: string, asset: ImagePicker.ImagePickerAsset, baseName: string): Promise<UploadResult<T>> {
  const type = asset.mimeType?.toLowerCase() || "image/jpeg"
  const name = `${baseName}.${type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"}`
  const form = new FormData()
  if (Platform.OS === "web") {
    // The browser build has a real File (or a blob URL) rather than a file on disk.
    const file = asset.file ?? (await (await fetch(asset.uri)).blob())
    form.append("file", file, name)
  } else {
    form.append("file", localFilePart(asset.uri, name, type))
  }
  // No Content-Type of our own: fetch sets multipart with its boundary.
  const response = await apiFetch(path, { method: "POST", body: form })
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = data && typeof (data as { error?: unknown }).error === "string" ? (data as { error: string }).error : ""
    return {
      ok: false,
      message: error || (response.status === 413 ? "Image is too large to upload. Choose a smaller one." : "Upload failed. Try again."),
    }
  }
  return { ok: true, data: data as T }
}

/** Uploads a picked photo for the signed-in profile. Throws when the server can't be reached. */
export async function uploadAvatar(asset: ImagePicker.ImagePickerAsset): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await uploadImage("/api/users/avatar", asset, "avatar")
  return result.ok ? { ok: true } : result
}

/** Uploads a picked banner for the signed-in profile (`POST /api/users/cover`). Throws when the server can't be reached. */
export async function uploadCover(asset: ImagePicker.ImagePickerAsset): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await uploadImage("/api/users/cover", asset, "cover")
  return result.ok ? { ok: true } : result
}
