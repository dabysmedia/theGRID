/**
 * A pane of glass behind its children: iOS 26's Liquid Glass where the system has it
 * (expo-glass-effect, in every build since the scaffold), and a dark frosted blur everywhere
 * else (expo-blur; the browser build's backdrop-filter, Android's translucent tint). Rounded to
 * `radius`, with a hairline edge that catches the light along the top where the system doesn't
 * draw its own.
 *
 * Glass mustn't sit under a view that fades (a visual effect view under a parent's opacity
 * renders wrong), so the pane fades itself: `visible` brings the glass in and takes it away,
 * the system's own animation on Liquid Glass. Fade the content inside it, and any shadow beside
 * it, on your own.
 *
 *   <Glass radius={radius["2xl"]} visible={open}>…</Glass>
 */
import { BlurView } from "expo-blur"
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect"
import type { ReactNode } from "react"
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"

import { white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { easeOut, useTimedValue } from "~/ui/motion"

/** Whether panes here are the system's Liquid Glass (iOS 26 on), checked once. */
export const LIQUID_GLASS = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()

export function Glass({
  radius,
  visible = true,
  style,
  children,
}: {
  radius: number
  visible?: boolean
  style?: StyleProp<ViewStyle>
  children?: ReactNode
}) {
  const round = { borderRadius: radius }
  return (
    <View style={[round, style]}>
      {LIQUID_GLASS ? (
        <GlassView
          glassEffectStyle={{ style: visible ? "regular" : "none", animate: true, animationDuration: visible ? 0.35 : 0.2 }}
          colorScheme="dark"
          tintColor={TINT}
          style={[absoluteFill, round]}
        />
      ) : (
        <Frost radius={radius} visible={visible} />
      )}
      {children}
    </View>
  )
}

/** Everywhere else: a dark blur with a tint over it and a lit hairline edge. */
function Frost({ radius, visible }: { radius: number; visible: boolean }) {
  const shown = useTimedValue(visible ? 1 : 0, { duration: visible ? 300 : 180, easing: easeOut })
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }))
  const round = { borderRadius: radius }
  return (
    <Animated.View style={[absoluteFill, round, styles.clip, fade]} pointerEvents="none">
      {Platform.OS === "android" ? null : <BlurView intensity={42} tint="dark" style={absoluteFill} />}
      <View style={[absoluteFill, Platform.OS === "android" ? styles.androidTint : styles.tint]} />
      <View style={[absoluteFill, round, styles.edge]} />
    </Animated.View>
  )
}

/** Liquid Glass's tint: a breath of the page's near-black, so light type keeps its contrast. */
const TINT = "rgba(8, 10, 14, 0.28)"

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  tint: { backgroundColor: "rgba(18, 22, 28, 0.42)" },
  androidTint: { backgroundColor: "rgba(18, 22, 28, 0.9)" },
  edge: {
    borderWidth: 1,
    borderColor: white(0.1),
    borderTopColor: white(0.2),
    boxShadow: `inset 0 1px 0 ${white(0.08)}`,
  },
})
