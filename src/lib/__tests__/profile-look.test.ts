import { describe, expect, it } from "vitest"

import { BIO_MAX, cleanBio, COVER_PRESETS, coverPresetOf, DEFAULT_COVER, isCoverPreset } from "@/lib/profile-look"

describe("profile look", () => {
  it("keeps a bio to one trimmed line, at most BIO_MAX characters", () => {
    expect(cleanBio("  Lifting,\n running   and coffee  ")).toBe("Lifting, running and coffee")
    expect(cleanBio("   ")).toBeNull()
    expect(cleanBio(null)).toBeNull()
    expect(cleanBio(42)).toBeUndefined()
    expect(Array.from(cleanBio("🏃".repeat(200))!)).toHaveLength(BIO_MAX)
  })

  it("only takes known banner designs, and falls back to the default", () => {
    expect(COVER_PRESETS.every(isCoverPreset)).toBe(true)
    expect(isCoverPreset("lava")).toBe(false)
    expect(coverPresetOf("track")).toBe("track")
    expect(coverPresetOf("lava")).toBe(DEFAULT_COVER)
    expect(coverPresetOf(null)).toBe(DEFAULT_COVER)
  })
})
