import { Text as RNText, type TextProps, type TextStyle } from "react-native"

import { colors, mutedFg, px, rem } from "~/theme"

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
  hudTitle: style(11, "semibold", upper, 0.22),
  hudChip: style(10, "semibold", upper, 0.2),
  hudLabel: style(10, "medium", { ...upper, color: colors.mutedForeground }, 0.15),
  hudLabelSoft: style(10, "medium", { ...upper, color: mutedFg(0.7) }, 0.15),
  hudSubsection: style(10, "medium", { ...upper, color: mutedFg(0.6) }, 0.15),
  hudEyebrow: style(10, "medium", { color: mutedFg(0.7) }, 0.12),
  hudCaption: style(10, "regular", { color: mutedFg(0.6) }, 0.05),
  hudMicro: style(9, "medium", { ...upper, color: mutedFg(0.65) }, 0.14),
  hudStat: style(rem(0.875), "bold", { ...tabular, lineHeight: rem(1.25) }),
  hudStatSm: style(11, "semibold", tabular),
  hudUnit: style(10, "medium", { ...upper, color: colors.mutedForeground }, 0.05),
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
export function T({ v = "sm", w, c, size, tabular: tab, style: styleProp, ...rest }: Props) {
  const base = type[v]
  const override: TextStyle = {
    ...(w ? { fontFamily: fontFamily[w] } : null),
    ...(c ? { color: c } : null),
    ...(size ? { fontSize: size, lineHeight: Math.round(size * 1.5 * 100) / 100 } : null),
    ...(tab ? { fontVariant: ["tabular-nums"] } : null),
  }
  return <RNText maxFontSizeMultiplier={1.25} {...rest} style={[base, override, styleProp]} />
}
