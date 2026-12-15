/**
 * The profile's header, as the member sets it: a banner (one of the designs below, or a photo
 * they upload) and a line about themselves under the name. Pure, shared by the server (which
 * checks what is saved) and the app (which draws the designs).
 */

/** The banner designs, in the order the picker shows them. The app draws each one. */
export const COVER_PRESETS = ["grid", "track", "topo", "sunrise", "aurora", "carbon", "podium"] as const

export type CoverPreset = (typeof COVER_PRESETS)[number]

export const DEFAULT_COVER: CoverPreset = "grid"

export const BIO_MAX = 160

export function isCoverPreset(value: unknown): value is CoverPreset {
  return typeof value === "string" && (COVER_PRESETS as readonly string[]).includes(value)
}

/** The design to draw: the saved one, or the default when none (or an unknown one) is saved. */
export function coverPresetOf(value: string | null | undefined): CoverPreset {
  return isCoverPreset(value) ? value : DEFAULT_COVER
}

/**
 * A bio as saved: one paragraph, trimmed, at most BIO_MAX characters (by code point, so an emoji
 * is never cut in half). Empty becomes null. Undefined when the value isn't text.
 */
export function cleanBio(value: unknown): string | null | undefined {
  if (value === null) return null
  if (typeof value !== "string") return undefined
  const oneLine = value.replace(/\s+/g, " ").trim()
  if (!oneLine) return null
  return Array.from(oneLine).slice(0, BIO_MAX).join("")
}
