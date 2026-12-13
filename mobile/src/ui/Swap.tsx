/**
 * One view giving way to another in place: the old one fades out as the new
 * one fades in, and the space between them resizes smoothly. Change `swapKey`
 * to swap (a status, a step, a tab):
 *
 *   <Swap swapKey={status}>{status === "saved" ? <Saved /> : <Saving />}</Swap>
 *
 * Nothing animates on first render.
 */
import type { ReactNode } from "react"
import type { StyleProp, ViewStyle } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { enter, exit, layout } from "~/ui/motion"

export function Swap({
  swapKey,
  children,
  style,
}: {
  swapKey: string | number | boolean
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Animated.View layout={layout.smooth} style={style}>
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={String(swapKey)} entering={enter.swap} exiting={exit.swap}>
          {children}
        </Animated.View>
      </LayoutAnimationConfig>
    </Animated.View>
  )
}
