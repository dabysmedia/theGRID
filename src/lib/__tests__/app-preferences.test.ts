import { describe, expect, it } from "vitest"
import { DEFAULT_APP_PREFERENCES, parseAppPreferences } from "@/lib/app-preferences"

describe("parseAppPreferences", () => {
  it("returns the defaults when nothing is stored", () => {
    expect(parseAppPreferences(null)).toEqual(DEFAULT_APP_PREFERENCES)
    expect(parseAppPreferences("")).toEqual(DEFAULT_APP_PREFERENCES)
  })

  it("defaults keep the app behaving as it did before the settings existed", () => {
    expect(DEFAULT_APP_PREFERENCES).toEqual({
      reduceMotion: false,
      haptics: true,
      keepAwake: true,
      pullToRefresh: true,
    })
  })

  it("merges stored flags over the defaults", () => {
    expect(parseAppPreferences(JSON.stringify({ haptics: false }))).toEqual({
      ...DEFAULT_APP_PREFERENCES,
      haptics: false,
    })
  })

  it("ignores unknown keys and non-boolean values", () => {
    const parsed = parseAppPreferences(
      JSON.stringify({ reduceMotion: "yes", keepAwake: 0, extra: true, pullToRefresh: false }),
    )
    expect(parsed).toEqual({ ...DEFAULT_APP_PREFERENCES, pullToRefresh: false })
    expect(parsed).not.toHaveProperty("extra")
  })

  it("falls back to the defaults on corrupt or non-object storage", () => {
    expect(parseAppPreferences("{not json")).toEqual(DEFAULT_APP_PREFERENCES)
    expect(parseAppPreferences("[true]")).toEqual(DEFAULT_APP_PREFERENCES)
    expect(parseAppPreferences("true")).toEqual(DEFAULT_APP_PREFERENCES)
  })
})
