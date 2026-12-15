import MaskedViewClass from "@react-native-masked-view/masked-view"
import { BlurView, type BlurTint } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import type { ComponentType, ReactElement } from "react"
import { StyleSheet, type StyleProp, type ViewProps, type ViewStyle } from "react-native"
import Animated, { useAnimatedProps, type SharedValue } from "react-native-reanimated"

const AnimatedBlur = Animated.createAnimatedComponent(BlurView)
// Its typings predate React 19's class component types; the component itself is fine.
const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>

export type ProgressiveBlurProps = {
  /** Full strength from the top down to here (0–1 of the height); it eases out to nothing at the bottom. */
  solidUntil: number
  tint?: BlurTint
  /** Blur strength, 0–100. */
  intensity: SharedValue<number>
  style?: StyleProp<ViewStyle>
}

/** The fade's alpha at each step after the solid part, on an ease-out so no edge shows. */
const FADE = [1, 0.82, 0.55, 0.28, 0.1, 0] as const
const FADE_AT = [0, 0.18, 0.4, 0.62, 0.82, 1] as const

/**
 * A blur that is full behind the status bar and fades out to nothing at its
 * bottom edge: the iOS scroll-edge look, with no line where the bar ends.
 * The alpha mask needs masked-view, which on the web would draw the mask
 * itself, so the web build has its own file.
 */
export function ProgressiveBlur({ solidUntil, tint = "dark", intensity, style }: ProgressiveBlurProps) {
  const animatedProps = useAnimatedProps(() => ({ intensity: intensity.value }))
  const solid = Math.min(0.95, Math.max(0, solidUntil))
  const colors = FADE.map((a) => `rgba(0,0,0,${a})`) as unknown as readonly [string, string, ...string[]]
  const locations = FADE_AT.map((t) => solid + (1 - solid) * t) as unknown as readonly [number, number, ...number[]]
  return (
    <MaskedView
      style={style}
      pointerEvents="none"
      maskElement={<LinearGradient colors={["#000", ...colors]} locations={[0, ...locations]} style={StyleSheet.absoluteFill} />}
    >
      <AnimatedBlur tint={tint} animatedProps={animatedProps} style={StyleSheet.absoluteFill} />
    </MaskedView>
  )
}
