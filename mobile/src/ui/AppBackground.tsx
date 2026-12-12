import { StyleSheet, View } from "react-native"
import Svg, { Defs, Line, Pattern, RadialGradient, Rect, Stop } from "react-native-svg"

import { colors } from "~/theme"
import { absoluteFill } from "~/ui/layout"

/**
 * The page background every screen sits on: near-black steel, a faint 32pt
 * grid, and the ladder-yellow glow falling in from the top (the web app's
 * `.page-bg`). Static, so it costs nothing while scrolling.
 */
export function AppBackground() {
  return (
    <View style={styles.fill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="bgGrid" width={32} height={32} patternUnits="userSpaceOnUse">
            <Line x1={0} y1={0.5} x2={32} y2={0.5} stroke="#ffffff" strokeOpacity={0.045} strokeWidth={1} />
            <Line x1={0.5} y1={0} x2={0.5} y2={32} stroke="#ffffff" strokeOpacity={0.045} strokeWidth={1} />
          </Pattern>
          <RadialGradient id="bgGlow" cx="50%" cy="-12%" rx="110%" ry="48%" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.13} />
            <Stop offset="0.55" stopColor={colors.primary} stopOpacity={0.03} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="bgSteel" cx="50%" cy="112%" rx="100%" ry="55%" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor="#262c34" stopOpacity={0.5} />
            <Stop offset="1" stopColor="#262c34" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={colors.background} />
        <Rect width="100%" height="100%" fill="url(#bgGrid)" />
        <Rect width="100%" height="100%" fill="url(#bgGlow)" />
        <Rect width="100%" height="100%" fill="url(#bgSteel)" />
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill, backgroundColor: colors.background },
})
