/**
 * A machine manufacturer's emblem (src/components/workouts/MachineBrandMark.tsx, its `plate` variant, the one
 * the live workout shows): a tile in the brand's colour and shape with its monogram.
 */
import { getMachineBrand, type BrandShape } from "@/lib/workouts/machine-brands"
import { useId } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg"

import { colors, px, radius, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { fontFamily, T } from "~/ui/Text"

export type MachineMarkSize = "xs" | "sm" | "md" | "lg"

const SIZES: Record<MachineMarkSize, { tile: number; monogram: number }> = {
  xs: { tile: sp(4), monogram: px(7) },
  sm: { tile: sp(5), monogram: px(8) },
  md: { tile: sp(7), monogram: px(10) },
  lg: { tile: sp(10), monogram: rem(0.875) },
}

/** The web's clip-path polygons, on a 100-unit square. */
const SHAPE_PATH: Partial<Record<BrandShape, string>> = {
  hex: "M25 1 L75 1 L99 50 L75 99 L25 99 L1 50 Z",
  shield: "M3 3 L97 3 L97 62 L50 98 L3 62 Z",
  chevron: "M50 1 L98 27 L98 97 L2 97 L2 27 Z",
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`
}

/** Catalogue colours are hex; a typed machine gets `hsl(h s% l%)`, which is turned into hex here. */
function brandHex(color: string): string {
  const hsl = /^hsl\(\s*([\d.]+)[,\s]+([\d.]+)%[,\s]+([\d.]+)%\s*\)$/i.exec(color.trim())
  if (!hsl) return color
  const h = Number(hsl[1]) / 360
  const s = Number(hsl[2]) / 100
  const l = Number(hsl[3]) / 100
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
    return p
  }
  return toHex(channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255)
}

/** Darken a #rrggbb colour; anything else is returned unchanged. */
function darken(hex: string, amount: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return hex
  const value = parseInt(match[1], 16)
  const f = 1 - amount
  return toHex(((value >> 16) & 255) * f, ((value >> 8) & 255) * f, (value & 255) * f)
}

export function MachineBrandMark({
  machineId,
  machineName,
  size = "sm",
}: {
  /** Catalogue id (e.g. "hammer") or a `custom:…` id. */
  machineId: string | null | undefined
  /** Display name used for custom machines. */
  machineName?: string | null
  size?: MachineMarkSize
}) {
  const id = useId()
  const brand =
    getMachineBrand(machineId) ?? (machineName?.trim() ? getMachineBrand(`custom:${machineName.trim()}`) : null)
  if (!brand) return null
  const { tile, monogram } = SIZES[size]
  const color = brandHex(brand.color)
  const fill = `url(#${id}-fill)`
  const sheen = `url(#${id}-sheen)`
  const path = SHAPE_PATH[brand.shape]
  const shape = (paint: string, opacity = 1) =>
    path ? (
      <Path d={path} fill={paint} opacity={opacity} />
    ) : brand.shape === "round" ? (
      <Circle cx={50} cy={50} r={50} fill={paint} opacity={opacity} />
    ) : (
      <Rect width={100} height={100} rx={28} fill={paint} opacity={opacity} />
    )

  return (
    <View style={{ width: tile, height: tile }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={`${id}-fill`} x1="25%" y1="0%" x2="75%" y2="100%">
            <Stop offset="0" stopColor={color} />
            <Stop offset="1" stopColor={darken(color, 0.42)} />
          </LinearGradient>
          <LinearGradient id={`${id}-sheen`} x1="0%" y1="30%" x2="100%" y2="70%">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.45} />
            <Stop offset="0.42" stopColor="#ffffff" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {shape(fill)}
        {shape(sheen, 0.4)}
      </Svg>
      <View style={styles.monogram}>
        <T
          maxFontSizeMultiplier={1}
          style={{
            fontFamily: fontFamily.extrabold,
            fontSize: monogram,
            lineHeight: monogram * 1.1,
            letterSpacing: monogram * -0.04,
            color: brand.ink,
          }}
        >
          {brand.monogram}
        </T>
      </View>
    </View>
  )
}

/** The web’s `chip` variant: the emblem with the brand’s short name in a pill. */
export function MachineBrandChip({ machineId, machineName }: { machineId: string | null | undefined; machineName?: string | null }) {
  const brand =
    getMachineBrand(machineId) ?? (machineName?.trim() ? getMachineBrand(`custom:${machineName.trim()}`) : null)
  if (!brand) return null
  return (
    <View style={styles.chip} accessibilityLabel={brand.name}>
      <MachineBrandMark machineId={machineId} machineName={machineName} size="sm" />
      <T numberOfLines={1} style={styles.chipLabel}>
        {brand.short}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
  },
  chipLabel: {
    fontFamily: fontFamily.bold,
    fontSize: px(10),
    lineHeight: px(10) * 1.2,
    letterSpacing: px(10) * 0.06,
    textTransform: "uppercase",
    color: colors.foreground,
  },
  monogram: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
})
