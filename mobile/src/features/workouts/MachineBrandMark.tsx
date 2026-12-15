/**
 * The mark of a gym equipment manufacturer: a coloured emblem with a monogram,
 * optionally followed by the brand's wordmark. Port of the web app's
 * src/components/workouts/MachineBrandMark.tsx. The marks are drawn from the
 * catalogue metadata (@/lib/workouts/machine-brands), not logo files, so they
 * stay sharp at any size.
 */
import { useId } from "react"
import { Platform, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"
import Svg, { Circle, Defs, LinearGradient, Polygon, Rect, Stop } from "react-native-svg"

import {
  getMachineBrand,
  type BrandShape,
  type BrandWordmark,
  type MachineBrand,
} from "@/lib/workouts/machine-brands"

import { colors, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T, fontFamily } from "~/ui/Text"

export type MachineMarkSize = "xs" | "sm" | "md" | "lg"

export interface MachineBrandMarkProps {
  /** Catalogue id (e.g. "hammer") or a `custom:…` id. */
  machineId?: string | null
  /** Display name used for custom machines / fallback label. */
  machineName?: string | null
  size?: MachineMarkSize
  /** `plate` = emblem only, `chip` = emblem + short name, `row` = emblem + full name. */
  variant?: "plate" | "chip" | "row"
  style?: StyleProp<ViewStyle>
  /** Suppress the label even in chip/row variants. */
  hideLabel?: boolean
}

const SIZES: Record<
  MachineMarkSize,
  { tile: number; monogram: number; label: number; gap: number; padX: number; padY: number }
> = {
  xs: { tile: sp(4), monogram: px(7), label: px(9), gap: sp(1), padX: sp(1), padY: 3 },
  sm: { tile: sp(5), monogram: px(8), label: px(10), gap: sp(1.5), padX: sp(1.5), padY: sp(0.5) },
  md: { tile: sp(7), monogram: px(10), label: rem(0.75), gap: sp(2), padX: sp(2), padY: sp(1) },
  lg: { tile: sp(10), monogram: rem(0.875), label: rem(0.875), gap: sp(2.5), padX: sp(2.5), padY: sp(1.5) },
}

/** The web's `clip-path` polygons, as points in a 100 × 100 box. */
const SHAPE_POINTS: Partial<Record<BrandShape, string>> = {
  hex: "25,1 75,1 99,50 75,99 25,99 1,50",
  shield: "3,3 97,3 97,62 50,98 3,62",
  chevron: "50,1 98,27 98,97 2,97 2,27",
}

const SERIF = Platform.select({ ios: "Georgia", default: "serif" })
const MONO = Platform.select({ ios: "Menlo", default: "monospace" })

/** Typographic treatment of each wordmark (the web's `WORDMARK_CLASS`); tracking is in em. */
const WORDMARK: Record<BrandWordmark, { style: TextStyle; tracking: number }> = {
  condensed: { style: { fontFamily: fontFamily.extrabold }, tracking: -0.02 },
  italic: { style: { fontFamily: fontFamily.extrabold, fontStyle: "italic" }, tracking: -0.01 },
  wide: { style: { fontFamily: fontFamily.semibold }, tracking: 0.16 },
  serif: { style: { fontFamily: SERIF, fontWeight: "600" }, tracking: 0.02 },
  stencil: { style: { fontFamily: MONO, fontWeight: "700" }, tracking: 0.1 },
  mono: { style: { fontFamily: MONO, fontWeight: "600" }, tracking: 0.14 },
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0")
}

/** `hsl(210 62% 45%)` (a custom machine's generated colour) as #rrggbb; other values pass through. */
function hslToHex(color: string): string {
  const m = /^hsl\(\s*([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/i.exec(color.trim())
  if (!m) return color
  const h = Number(m[1]) / 360
  const s = Number(m[2]) / 100
  const l = Number(m[3]) / 100
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
    return p
  }
  return `#${toHexByte(channel(h + 1 / 3) * 255)}${toHexByte(channel(h) * 255)}${toHexByte(channel(h - 1 / 3) * 255)}`
}

/** Darken a #rrggbb colour; returns input unchanged for non-hex values. */
function darken(hex: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const value = parseInt(m[1], 16)
  const f = 1 - amount
  return `#${toHexByte(((value >> 16) & 255) * f)}${toHexByte(((value >> 8) & 255) * f)}${toHexByte((value & 255) * f)}`
}

function resolveBrand(machineId?: string | null, machineName?: string | null): MachineBrand | null {
  return getMachineBrand(machineId) ?? (machineName?.trim() ? getMachineBrand(`custom:${machineName.trim()}`) : null)
}

export function MachineBrandMark({
  machineId,
  machineName,
  size = "sm",
  variant = "chip",
  style,
  hideLabel = false,
}: MachineBrandMarkProps) {
  const brand = resolveBrand(machineId, machineName)
  if (!brand) return null

  const s = SIZES[size]
  const showLabel = !hideLabel && variant !== "plate"
  const label = variant === "row" ? brand.name : brand.short
  const wordmark = WORDMARK[brand.wordmark]

  return (
    <View
      accessibilityLabel={brand.name}
      style={[
        styles.mark,
        { gap: s.gap },
        variant !== "plate" ? [styles.chip, { paddingHorizontal: s.padX, paddingVertical: s.padY }] : null,
        style,
      ]}
    >
      <BrandEmblem brand={brand} size={size} />
      {showLabel ? (
        <T
          size={s.label}
          c={colors.foreground}
          numberOfLines={1}
          style={[
            styles.label,
            wordmark.style,
            { lineHeight: s.label, letterSpacing: s.label * wordmark.tracking },
          ]}
        >
          {label}
        </T>
      ) : null}
    </View>
  )
}

function BrandEmblem({ brand, size }: { brand: MachineBrand; size: MachineMarkSize }) {
  const s = SIZES[size]
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const fillId = `machineFill${id}`
  const sheenId = `machineSheen${id}`
  const base = hslToHex(brand.color)
  // A custom machine's colour is not hex on the web, so its gradient stays flat there too.
  const deep = /^#/.test(brand.color.trim()) ? darken(base, 0.42) : base
  const points = SHAPE_POINTS[brand.shape]
  const corner = brand.shape === "round" ? 50 : 28

  const shape = (fill: string) =>
    points ? (
      <Polygon points={points} fill={fill} />
    ) : brand.shape === "round" ? (
      <Circle cx={50} cy={50} r={50} fill={fill} />
    ) : (
      <Rect x={0} y={0} width={100} height={100} rx={corner} ry={corner} fill={fill} />
    )

  return (
    <View style={[styles.tile, { width: s.tile, height: s.tile }]} accessible={false}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.fill}>
        <Defs>
          {/* linear-gradient(150deg, color, deep) */}
          <LinearGradient id={fillId} x1="0.158" y1="-0.092" x2="0.842" y2="1.092">
            <Stop offset="0" stopColor={base} />
            <Stop offset="1" stopColor={deep} />
          </LinearGradient>
          {/* The diagonal sheen: linear-gradient(115deg, white 45%, clear at 42%) at 40% opacity. */}
          <LinearGradient id={sheenId} x1="-0.102" y1="0.219" x2="1.102" y2="0.781">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.18} />
            <Stop offset="0.42" stopColor="#ffffff" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {shape(`url(#${fillId})`)}
        {shape(`url(#${sheenId})`)}
      </Svg>
      {points ? null : (
        <View
          pointerEvents="none"
          style={[styles.fill, styles.bevel, { borderRadius: brand.shape === "round" ? 9999 : s.tile * 0.28 }]}
        />
      )}
      <T
        size={s.monogram}
        c={brand.ink}
        style={[styles.monogram, { lineHeight: s.monogram, letterSpacing: s.monogram * -0.04 }]}
      >
        {brand.monogram}
      </T>
    </View>
  )
}

/** Tiny leading dot for dense rows (set tables, trend legends). */
export function MachineBrandDot({
  machineId,
  machineName,
  style,
}: {
  machineId?: string | null
  machineName?: string | null
  style?: StyleProp<ViewStyle>
}) {
  const brand = resolveBrand(machineId, machineName)
  if (!brand) return null
  return <View accessible={false} style={[styles.dot, { backgroundColor: hslToHex(brand.color) }, style]} />
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", minWidth: 0, flexShrink: 1 },
  chip: {
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.06)",
  },
  label: { flexShrink: 1, minWidth: 0, textTransform: "uppercase" },
  tile: { alignItems: "center", justifyContent: "center", flexShrink: 0 },
  fill: { ...absoluteFill },
  bevel: { boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.35), inset 0 -1px 0 rgba(0, 0, 0, 0.25)" },
  monogram: { fontFamily: fontFamily.extrabold },
  dot: {
    width: sp(2),
    height: sp(2),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.15),
    flexShrink: 0,
  },
})
