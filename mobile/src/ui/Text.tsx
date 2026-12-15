import { PixelRatio, Platform, StyleSheet, Text as RNText, type TextProps, type TextStyle } from "react-native"

import { colors, mutedFg, rem, ui } from "~/theme"

export type Weight = "regular" | "medium" | "semibold" | "bold" | "extrabold"

/** Geist, one family name per weight (loaded in app/_layout.tsx). */
export const fontFamily: Record<Weight, string> = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  extrabold: "Geist_800ExtraBold",
}

export const kellySlab = "KellySlab_400Regular"

/**
 * Each family's natural line height, in ems (hhea ascender + descender; neither font has a line gap).
 * Kelly Slab: 962 + 250 per 1000. Geist: 1005 + 295.
 */
const naturalLine = (family: string | undefined) => (family === kellySlab ? 1.212 : 1.3)

/**
 * Where iOS and the web disagree. A browser centres a line's glyphs in its line height (half-leading), even
 * when the line height is less than the font's own. iOS does that only when the line height is at least the
 * font's; below it, the glyphs keep their descent at the bottom of the line and so sit higher, by half the
 * difference. A letter set to its own size in a circle (the grade) ends up visibly above centre. This puts
 * the text back where the web draws it: a pure shift, so layout is untouched.
 */
function iosLineShift(style: TextStyle, allowScaling: boolean | undefined, maxScale: number | undefined): number {
  const { fontSize, lineHeight, fontFamily: family } = style
  if (!fontSize || !lineHeight) return 0
  const natural = fontSize * naturalLine(family)
  if (lineHeight >= natural) return 0
  // Larger Text grows the size and the line height together, and so the gap.
  const scale = allowScaling === false ? 1 : Math.min(PixelRatio.getFontScale(), maxScale ?? Infinity)
  return ((natural - lineHeight) / 2) * Math.max(1, scale)
}

/**
 * The web app's named type styles (globals.css `.type-hud-*`, `.feed-area-title`)
 * and the Tailwind sizes it uses most. Letter spacing is em-based on the web, so
 * it is multiplied by the font size here.
 *
 * The `.type-hud-*` sizes are literal pixels: those classes `@apply text-[10px]`, which
 * bypasses the phone remap that scales a bare `text-[10px]` class with the root font.
 * Line height is the body value the web inherits (1.5) unless a style sets its own.
 */
function style(size: number, weight: Weight, extra: TextStyle = {}, trackingEm = 0.01): TextStyle {
  return {
    fontFamily: fontFamily[weight],
    fontSize: size,
    lineHeight: Math.round(size * 1.5 * 100) / 100,
    letterSpacing: size * trackingEm,
    color: colors.foreground,
    ...extra,
  }
}

const upper: TextStyle = { textTransform: "uppercase" }
const tabular: TextStyle = { fontVariant: ["tabular-nums"] }

export const type = {
  // HUD scale
  hudTitle: style(ui(11), "semibold", upper, 0.22),
  hudChip: style(ui(10), "semibold", upper, 0.2),
  hudLabel: style(ui(10), "medium", { ...upper, color: colors.mutedForeground }, 0.15),
  hudLabelSoft: style(ui(10), "medium", { ...upper, color: mutedFg(0.7) }, 0.15),
  hudSubsection: style(ui(10), "medium", { ...upper, color: mutedFg(0.6) }, 0.15),
  hudEyebrow: style(ui(10), "medium", { color: mutedFg(0.7) }, 0.12),
  hudCaption: style(ui(10), "regular", { color: mutedFg(0.6) }, 0.05),
  hudMicro: style(ui(9), "medium", { ...upper, color: mutedFg(0.65) }, 0.14),
  hudStat: style(rem(0.875), "bold", { ...tabular, lineHeight: rem(1.25) }),
  hudStatSm: style(ui(11), "semibold", tabular),
  hudUnit: style(ui(10), "medium", { ...upper, color: colors.mutedForeground }, 0.05),
  // Feed
  areaTitle: style(rem(1.25), "semibold", { lineHeight: rem(1.5) }, -0.018),
  // Tailwind sizes
  xs: style(rem(0.75), "regular", { lineHeight: rem(1) }),
  sm: style(rem(0.875), "regular", { lineHeight: rem(1.25) }),
  base: style(rem(1), "regular", { lineHeight: rem(1.5) }),
  lg: style(rem(1.125), "regular", { lineHeight: rem(1.75) }),
  xl: style(rem(1.25), "regular", { lineHeight: rem(1.75) }),
  "2xl": style(rem(1.5), "regular", { lineHeight: rem(2) }),
  "3xl": style(rem(1.875), "regular", { lineHeight: rem(2.25) }),
} as const

export type TypeVariant = keyof typeof type

type Props = TextProps & {
  /** Named style; defaults to body `sm`. */
  v?: TypeVariant
  /** Font weight override (also selects the Geist face). */
  w?: Weight
  /** Text colour override. */
  c?: string
  /**
   * Arbitrary size in points (use `px()` / `rem()` from the theme). Line height becomes 1.5× the size, as on
   * the web, where `text-[11px]` changes only the size and the body line height (1.5) carries through. Pass
   * `style={{ lineHeight }}` when the web sets a `leading-*` class.
   */
  size?: number
  /** Tabular figures, for numbers that change or line up. */
  tabular?: boolean
}

/** Every piece of text in the app goes through this, so type stays one system. */
export function T({ v = "sm", w, c, size, tabular: tab, style: styleProp, maxFontSizeMultiplier = 1.25, ...rest }: Props) {
  const base = type[v]
  const override: TextStyle = {
    ...(w ? { fontFamily: fontFamily[w] } : null),
    ...(c ? { color: c } : null),
    ...(size ? { fontSize: size, lineHeight: Math.round(size * 1.5 * 100) / 100 } : null),
    ...(tab ? { fontVariant: ["tabular-nums"] } : null),
  }
  let shift: TextStyle | null = null
  if (Platform.OS === "ios") {
    const flat = StyleSheet.flatten([base, override, styleProp]) as TextStyle
    const dy = iosLineShift(flat, rest.allowFontScaling, maxFontSizeMultiplier)
    if (dy > 0.25) {
      const existing = Array.isArray(flat.transform) ? flat.transform : []
      shift = { transform: [...existing, { translateY: dy }] as TextStyle["transform"] }
    }
  }
  return <RNText maxFontSizeMultiplier={maxFontSizeMultiplier} {...rest} style={[base, override, styleProp, shift]} />
}
