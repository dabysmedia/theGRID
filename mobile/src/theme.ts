import { Dimensions } from "react-native"

/**
 * The web app's dark theme (src/app/globals.css), as native values.
 *
 * Sizes: on phones the web app's root font size is 18px, so 1rem = 18 and every
 * Tailwind size scales with it. Use `rem()` / `sp()` / `px()` with the numbers
 * the web source uses and the result matches the web app on the same phone.
 */

/**
 * How large the whole UI is drawn on this phone. Up to a 402pt-wide phone (iPhone 17 Pro) it is the web app at
 * full size. A wider phone uses its extra width for room rather than for bigger type: on a 440pt Pro Max
 * everything is drawn at 85%, which is how the web hub looks there, and phones in between ease from one to the other.
 * Fixed for the life of the app (the app is portrait only).
 */
export const UI_SCALE = (() => {
  const { width, height } = Dimensions.get("window")
  const short = Math.min(width, height) || 402
  const t = Math.min(1, Math.max(0, (short - 402) / (440 - 402)))
  return Math.round((1 - 0.15 * t) * 1000) / 1000
})()

const round = (n: number) => Math.round(n * 100) / 100

/** A literal web pixel size (`size-[18px]`, an icon's 14px) → points on this phone. */
export const ui = (n: number) => round(n * UI_SCALE)
/** Tailwind rem value → points (`text-base` = rem(1), `rounded-2xl` = rem(1)). */
export const rem = (n: number) => round(n * 18 * UI_SCALE)
/** Tailwind spacing step → points (`p-4` = sp(4), `gap-1.5` = sp(1.5)). */
export const sp = (n: number) => rem(n * 0.25)
/**
 * Tailwind arbitrary text size → points (`text-[11px]` = px(11)). The web rescales only `text-[8px]` to
 * `text-[12px]` with the root font; larger text sizes, and every non-text pixel size (`size-[18px]`,
 * `h-[3px]`), are literal: write those with `ui()`.
 */
export const px = (n: number) => (n <= 12 ? round(n * 1.125 * UI_SCALE) : ui(n))

export const colors = {
  background: "#070a0e",
  foreground: "#e1e5ea",
  card: "#101419",
  popover: "#14181e",
  muted: "#161b20",
  mutedForeground: "#8a9096",
  border: "rgba(255, 255, 255, 0.08)",
  input: "rgba(255, 255, 255, 0.10)",
  primary: "#cccd00",
  primaryForeground: "#0e1216",
  destructive: "#ff6467",
  positive: "#3fc66f",
  negative: "#f0645c",
  amber: "#fcd34d",
  white: "#ffffff",
} as const

/** Area accents, as the hub uses them. */
export const accents = {
  calories: "#ef4444",
  food: "#f87171",
  steps: "#22c55e",
  sleep: "#818cf8",
  sleepRing: "#6366f1",
  training: "#c4d632",
  weight: "#2dd4bf",
  cardio: "#facc15",
  water: "#22d3ee",
  crew: "#5eead4",
  heart: "#f43f5e",
  /** Fasting: a dark burnt orange, close to Claude's clay (asked 2026-12-15). */
  fasting: "#c96442",
} as const

export const radius = {
  sm: rem(0.4375),
  md: rem(0.65625),
  lg: rem(0.875),
  xl: rem(1.09375),
  "2xl": rem(1.3125),
  "3xl": rem(1.53125),
  "4xl": rem(1.75),
  full: 9999,
} as const

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", "")
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
}

/** A hex colour at the given opacity (0–1): Tailwind's `bg-[#c4d632]/[0.12]`. */
export function alpha(hex: string, opacity: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgba(${r}, ${g}, ${b}, ${Math.round(opacity * 1000) / 1000})`
}

/** CSS `color-mix(in srgb, <hex> <pct>%, white)`: a light tint of an accent. */
export function tint(hex: string, pct: number): string {
  const [r, g, b] = parseHex(hex)
  const w = 1 - pct / 100
  const c = (v: number) => Math.round(v * (pct / 100) + 255 * w)
  return `rgb(${c(r)}, ${c(g)}, ${c(b)})`
}

/** CSS `color-mix(in srgb, <hex> <pct>%, transparent)`: an accent wash. */
export function wash(hex: string, pct: number): string {
  return alpha(hex, pct / 100)
}

/** White at an opacity: Tailwind's `bg-white/[0.03]`, `border-white/10`. */
export const white = (opacity: number) => `rgba(255, 255, 255, ${opacity})`

/** Foreground / muted text at an opacity: `text-muted-foreground/75`. */
export const fg = (opacity: number) => alpha(colors.foreground, opacity)
export const mutedFg = (opacity: number) => alpha(colors.mutedForeground, opacity)

/** Motion, matching the web app's timings. */
export const motion = {
  press: 120,
  fast: 160,
  base: 240,
  section: 620,
} as const
