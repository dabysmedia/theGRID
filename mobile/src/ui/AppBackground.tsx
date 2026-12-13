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
          {/* Ellipses are a unit circle plus a transform: standard SVG, so the browser build draws what the phone does. */}
          <RadialGradient id="bgGlow" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="translate(0.5 -0.12) scale(1.1 0.48)">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.13} />
            <Stop offset="0.55" stopColor={colors.primary} stopOpacity={0.03} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="bgSteel" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="translate(0.5 1.12) scale(1 0.55)">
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
