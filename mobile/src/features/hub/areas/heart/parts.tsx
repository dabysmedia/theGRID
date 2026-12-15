/**
 * Small parts the heart area's charts share: its colours, the web feed's
 * `.feed-wipe-x` mark (a line drawn in from the left as the area arrives), a
 * dashed rule, and the corner colour wash of a tile.
 */
import { useId, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, Line, RadialGradient, Rect, Stop } from "react-native-svg"

import { useGrow, type Stagger } from "~/features/hub/feed/marks"

export const HEART_COLOR = "#fb7185"
export const HRV_COLOR = "#a78bfa"

/** The web app's inherited line height (1.625) for text set with an arbitrary size. */
export const lh = (size: number) => Math.round(size * 1.625 * 100) / 100

/** CSS `color-mix(in srgb, <hex> <pct>%, rgb(255 255 255 / 7%))`: an accent border over the hairline white. */
export function accentHairline(hex: string, pct: number): string {
  const h = hex.replace("#", "")
  const share = pct / 100
  const rest = (1 - share) * 0.07
  const opacity = share + rest
  const channel = (at: number) => Math.round((parseInt(h.slice(at, at + 2), 16) * share + 255 * rest) / opacity)
  return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, ${Math.round(opacity * 1000) / 1000})`
}

/** How far a wiped mark may draw past its box on the left, top and bottom (the web's -12px inset). */
const WIPE_BLEED = 12

/**
 * Reveals its children from the left edge as the area arrives. `width` is the
 * plot's measured width; the children are laid out in a box of that width.
 */
export function WipeX({
  index,
  step,
  span,
  width,
  children,
}: Stagger & { index?: number; width: number; children: ReactNode }) {
  const g = useGrow(index, { step, span })
  // The clip slides left while its content slides right by the same amount,
  // so the content stays put and only the window over it moves.
  const clip = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - g.value) * width }] }))
  const hold = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - g.value) * width }] }))
  return (
    <Animated.View style={[styles.wipe, clip]} pointerEvents="none">
      <Animated.View style={[styles.wipeContent, hold]}>{children}</Animated.View>
    </Animated.View>
  )
}

/** A horizontal dashed rule (CSS `border-t border-dashed`). */
export function DashedLine({
  color,
  thickness = 1,
  dash = "3 3",
  style,
}: {
  color: string
  thickness?: number
  dash?: string
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[{ height: thickness }, style]} pointerEvents="none">
      <Svg width="100%" height={thickness}>
        <Line
          x1="0"
          y1={thickness / 2}
          x2="100%"
          y2={thickness / 2}
          stroke={color}
          strokeWidth={thickness}
          strokeDasharray={dash}
        />
      </Svg>
    </View>
  )
}

/**
 * A colour wash fading out of the top-left corner (CSS `radial-gradient(<rx>
 * <ry> at 0% 0%, color, transparent <fade>)`). Fills its parent, which should
 * clip it (`overflow: "hidden"`).
 */
export function CornerWash({
  color,
  opacity,
  rx,
  ry,
  fade,
}: {
  color: string
  opacity: number
  /** Radii as a share of the box: 1.3 = 130%. */
  rx: number
  ry: number
  /** Where the wash reaches transparent, 0–1. */
  fade: number
}) {
  // SVG ids are global in the browser build, so each wash needs its own.
  const id = "heartwash" + useId().replace(/[^a-zA-Z0-9]/g, "")
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx="0" cy="0" rx={rx} ry={ry} gradientUnits="objectBoundingBox">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset={fade} stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  )
}

const styles = StyleSheet.create({
  wipe: {
    position: "absolute",
    left: -WIPE_BLEED,
    right: 0,
    top: -WIPE_BLEED,
    bottom: -WIPE_BLEED,
    overflow: "hidden",
  },
  wipeContent: { position: "absolute", left: WIPE_BLEED, right: 0, top: WIPE_BLEED, bottom: WIPE_BLEED },
})
