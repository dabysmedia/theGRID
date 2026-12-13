import { BlurView } from "expo-blur"
import { useLayoutEffect, useRef, type ComponentRef } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedProps } from "react-native-reanimated"

import type { ProgressiveBlurProps } from "./ProgressiveBlur"

const AnimatedBlur = Animated.createAnimatedComponent(BlurView)

/** The browser build's ProgressiveBlur: the same fade, as a CSS mask on the blurred box. */
export function ProgressiveBlur({ solidUntil, tint = "dark", intensity, style }: ProgressiveBlurProps) {
  const animatedProps = useAnimatedProps(() => ({ intensity: intensity.value }))
  const ref = useRef<ComponentRef<typeof View>>(null)
  const solid = Math.round(Math.min(0.95, Math.max(0, solidUntil)) * 100)
  useLayoutEffect(() => {
    const node = ref.current as unknown as HTMLElement | null
    if (!node?.style) return
    const mask = `linear-gradient(to bottom, #000 0%, #000 ${solid}%, rgba(0,0,0,0.55) ${solid + (100 - solid) * 0.4}%, transparent 100%)`
    node.style.setProperty("mask-image", mask)
    node.style.setProperty("-webkit-mask-image", mask)
  }, [solid])
  return (
    <View ref={ref} style={style} pointerEvents="none">
      <AnimatedBlur tint={tint} animatedProps={animatedProps} style={StyleSheet.absoluteFill} />
    </View>
  )
}
