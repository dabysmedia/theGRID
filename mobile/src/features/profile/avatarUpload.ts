/**
 * Choosing and uploading a profile photo (`POST /api/users/avatar`): the system picker crops it
 * to a square, in place of the web's crop dialog. Used by Edit profile and by plan setup's photo
 * step for a new profile. The banner photo (`POST /api/users/cover`) is chosen the same way.
 */
import * as ImagePicker from "expo-image-picker"
import { Platform } from "react-native"

import { apiFetch } from "~/api/client"

const MAX_FILE_BEFORE_CROP = 12 * 1024 * 1024
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"]

export type AvatarPick =
  | { kind: "picked"; asset: ImagePicker.ImagePickerAsset }
  | { kind: "cancelled" }
  /** Not usable: the message says why. */
  | { kind: "refused"; message: string }

/** Opens the photo library with a square crop. */
export async function pickAvatarImage(): Promise<AvatarPick> {
  let result: ImagePicker.ImagePickerResult
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    })
  } catch {
    return { kind: "refused", message: "Photos are not available here." }
  }
  const asset = result.canceled ? null : result.assets[0]
  if (!asset) return { kind: "cancelled" }
  if (asset.mimeType && !ALLOWED_TYPES.includes(asset.mimeType)) {
    return { kind: "refused", message: "Use a JPEG, PNG, or WebP image." }
  }
  if (asset.fileSize != null && asset.fileSize > MAX_FILE_BEFORE_CROP) {
    return { kind: "refused", message: "Image is too large. Choose one under 12 MB." }
  }
  return { kind: "picked", asset }
}

/** Uploads a picked photo for the signed-in profile. Throws when the server can't be reached. */
export async function uploadAvatar(asset: ImagePicker.ImagePickerAsset): Promise<{ ok: true } | { ok: false; message: string }> {
  const type = asset.mimeType ?? "image/jpeg"
  const name = type === "image/png" ? "avatar.png" : type === "image/webp" ? "avatar.webp" : "avatar.jpg"
  const form = new FormData()
  if (Platform.OS === "web") {
    // The browser build has a real File (or a blob URL) rather than a file on disk.
    const file = asset.file ?? (await (await fetch(asset.uri)).blob())
    form.append("file", file, name)
  } else {
    form.append("file", { uri: asset.uri, name, type } as unknown as Blob)
  }
  const response = await apiFetch("/api/users/avatar", { method: "POST", body: form })
  const data: { error?: string } = await response.json().catch(() => ({}))
  if (!response.ok) return { ok: false, message: data.error || "Upload failed" }
  return { ok: true }
}

/**
 * Opens the photo library for a banner. Android crops it to the banner's shape; iOS can only crop
 * to a square, which would spoil a banner, so there the whole picture is taken and the banner
 * shows its middle.
 */
export async function pickCoverImage(): Promise<AvatarPick> {
  let result: ImagePicker.ImagePickerResult
  try {
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: Platform.OS === "android",
      aspect: [3, 1],
      quality: 0.8,
    })
  } catch {
    return { kind: "refused", message: "Photos are not available here." }
  }
  const asset = result.canceled ? null : result.assets[0]
  if (!asset) return { kind: "cancelled" }
  if (asset.mimeType && !ALLOWED_TYPES.includes(asset.mimeType)) {
    return { kind: "refused", message: "Use a JPEG, PNG, or WebP image." }
  }
  return { kind: "picked", asset }
}

/** Uploads a picked banner for the signed-in profile (`POST /api/users/cover`). Throws when the server can't be reached. */
export async function uploadCover(asset: ImagePicker.ImagePickerAsset): Promise<{ ok: true } | { ok: false; message: string }> {
  const type = asset.mimeType ?? "image/jpeg"
  const name = type === "image/png" ? "cover.png" : type === "image/webp" ? "cover.webp" : "cover.jpg"
  const form = new FormData()
  if (Platform.OS === "web") {
    const file = asset.file ?? (await (await fetch(asset.uri)).blob())
    form.append("file", file, name)
  } else {
    form.append("file", { uri: asset.uri, name, type } as unknown as Blob)
  }
  const response = await apiFetch("/api/users/cover", { method: "POST", body: form })
  const data: { error?: string } = await response.json().catch(() => ({}))
  if (!response.ok) return { ok: false, message: data.error || "Upload failed" }
  return { ok: true }
}
