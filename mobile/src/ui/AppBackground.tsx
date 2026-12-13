import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Defs, G, Line, LinearGradient, Mask, Pattern, RadialGradient, Rect, Stop } from "react-native-svg"

import { colors, sp } from "~/theme"
import { absoluteFill } from "~/ui/layout"

/**
 * The page every screen sits on. On the web the hub is a glass card floating on
 * a gridded page, so the grid only shows around its edges. A card would waste a
 * phone's width, so here the glass is the page itself: a smooth steel-to-black
 * wash fills the middle where the content is read, and the faint 32pt grid
 * shows only at the far left and right, fading in toward the screen's edges.
 * Behind the status bar and the header the page is bare, and the glass eases in
 * over the bar's lower edge, so it is whole by the time the content starts.
 * (The hub lays its TopGrid over that bare stretch.) The ladder-yellow glow
 * still falls in from the top. Static, so it costs nothing while scrolling.
 */
export function AppBackground() {
  const { top } = useSafeAreaInsets()
  // The header's row ends here; the glass comes in across it.
  const barBottom = top + BAR
  const glassFrom = barBottom - sp(4)
  const glassFull = barBottom + sp(12)
  return (
    <View style={styles.fill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="bgGrid" width={32} height={32} patternUnits="userSpaceOnUse">
            <Line x1={0} y1={0.5} x2={32} y2={0.5} stroke="#ffffff" strokeOpacity={0.05} strokeWidth={1} />
            <Line x1={0.5} y1={0} x2={0.5} y2={32} stroke="#ffffff" strokeOpacity={0.05} strokeWidth={1} />
          </Pattern>
          {/* The grid shows at the sides only: white is grid, black is none. */}
          <LinearGradient id="bgEdgeFade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.035" stopColor="#b8b8b8" />
            <Stop offset="0.09" stopColor="#3a3a3a" />
            <Stop offset="0.14" stopColor="#000000" />
            <Stop offset="0.86" stopColor="#000000" />
            <Stop offset="0.91" stopColor="#3a3a3a" />
            <Stop offset="0.965" stopColor="#b8b8b8" />
            <Stop offset="1" stopColor="#ffffff" />
          </LinearGradient>
          <Mask id="bgEdges" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#bgEdgeFade)" />
          </Mask>
          {/* And the glass the other way round: full in the middle, gone at the edges. */}
          <LinearGradient id="bgMiddleFade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" />
            <Stop offset="0.025" stopColor="#262626" />
            <Stop offset="0.085" stopColor="#b0b0b0" />
            <Stop offset="0.15" stopColor="#ffffff" />
            <Stop offset="0.85" stopColor="#ffffff" />
            <Stop offset="0.915" stopColor="#b0b0b0" />
            <Stop offset="0.975" stopColor="#262626" />
            <Stop offset="1" stopColor="#000000" />
          </LinearGradient>
          <Mask id="bgMiddle" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#bgMiddleFade)" />
          </Mask>
          {/* And from the top: none behind the status bar, easing in below the header. */}
          <LinearGradient id="bgTopFade" x1="0" y1={glassFrom} x2="0" y2={glassFull} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#000000" />
            <Stop offset="0.35" stopColor="#3d3d3d" />
            <Stop offset="0.7" stopColor="#b5b5b5" />
            <Stop offset="1" stopColor="#ffffff" />
          </LinearGradient>
          <Mask id="bgTop" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#bgTopFade)" />
          </Mask>
          {/* Ellipses are a unit circle plus a transform: standard SVG, so the browser build draws what the phone does. */}
          <RadialGradient id="bgGlow" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="translate(0.5 -0.12) scale(1.1 0.48)">
            <Stop offset="0" stopColor={colors.primary} stopOpacity={0.13} />
            <Stop offset="0.55" stopColor={colors.primary} stopOpacity={0.03} />
            <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
          </RadialGradient>
          {/* The web's glass panel (globals.css .glass-panel, dark): steel at the top
              settling to near black, as the hub card reads on a phone. */}
          <LinearGradient id="bgGlass" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1b1f24" stopOpacity={0.9} />
            <Stop offset="0.28" stopColor="#0e1216" stopOpacity={0.9} />
            <Stop offset="0.6" stopColor="#080b0f" stopOpacity={0.92} />
            <Stop offset="1" stopColor="#05080b" stopOpacity={0.94} />
          </LinearGradient>
          {/* Its sheen: light from the top left, gone a little past the middle. */}
          <LinearGradient id="bgSheen" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.04} />
            <Stop offset="0.55" stopColor="#ffffff" stopOpacity={0} />
          </LinearGradient>
          <RadialGradient id="bgHighlight" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="translate(0.5 0.06) scale(0.75 0.3)">
            <Stop offset="0" stopColor="#a5acb5" stopOpacity={0.1} />
            <Stop offset="1" stopColor="#a5acb5" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="bgCool" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="translate(1 1) scale(0.45 0.3)">
            <Stop offset="0" stopColor="#46616e" stopOpacity={0.07} />
            <Stop offset="1" stopColor="#46616e" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="bgSteel" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="translate(0.5 1.12) scale(1 0.55)">
            <Stop offset="0" stopColor="#262c34" stopOpacity={0.4} />
            <Stop offset="1" stopColor="#262c34" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={colors.background} />
        <Rect width="100%" height="100%" fill="url(#bgGrid)" mask="url(#bgEdges)" />
        <Rect width="100%" height="100%" fill="url(#bgGlow)" />
        <G mask="url(#bgTop)">
          <G mask="url(#bgMiddle)">
            <Rect width="100%" height="100%" fill="url(#bgGlass)" />
            <Rect width="100%" height="100%" fill="url(#bgSheen)" />
            <Rect width="100%" height="100%" fill="url(#bgHighlight)" />
            <Rect width="100%" height="100%" fill="url(#bgCool)" />
          </G>
        </G>
        <Rect width="100%" height="100%" fill="url(#bgSteel)" />
      </Svg>
    </View>
  )
}

/** The header row's height under the status bar (the hub's HUB_BAR). */
const BAR = sp(14)
/** Scroll over which the top grid goes. A number, not sp(), in a worklet. */
const TOP_GRID_SCROLL = sp(10)

/**
 * The hub's bare page above its content: the grid runs the full width behind
 * the status bar and the header row, the way the web's page shows above its
 * card, and is gone before the first area begins, so it never sits behind
 * content. It belongs to the page's top, so it fades out over the first bit of
 * scroll, as the header's glass comes in. Drawn behind the feed; it fills in
 * the middle that AppBackground's side grid leaves, on the same 32pt lines.
 */
export function TopGrid({ scrolled }: { scrolled: SharedValue<number> }) {
  const { top } = useSafeAreaInsets()
  const barBottom = top + BAR
  const wholeTo = barBottom - sp(6)
  const goneAt = barBottom + sp(1)
  const style = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, scrolled.value / TOP_GRID_SCROLL))
    return { opacity: 1 - t * t * (3 - 2 * t) }
  })
  return (
    <Animated.View style={[styles.topGrid, { height: goneAt }, style]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="topGridLines" width={32} height={32} patternUnits="userSpaceOnUse">
            <Line x1={0} y1={0.5} x2={32} y2={0.5} stroke="#ffffff" strokeOpacity={0.05} strokeWidth={1} />
            <Line x1={0.5} y1={0} x2={0.5} y2={32} stroke="#ffffff" strokeOpacity={0.05} strokeWidth={1} />
          </Pattern>
          {/* The middle only (the side grid has the edges), and down to the bar's lower edge. */}
          <LinearGradient id="topGridMiddle" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" />
            <Stop offset="0.035" stopColor="#474747" />
            <Stop offset="0.09" stopColor="#c5c5c5" />
            <Stop offset="0.14" stopColor="#ffffff" />
            <Stop offset="0.86" stopColor="#ffffff" />
            <Stop offset="0.91" stopColor="#c5c5c5" />
            <Stop offset="0.965" stopColor="#474747" />
            <Stop offset="1" stopColor="#000000" />
          </LinearGradient>
          <LinearGradient id="topGridDown" x1="0" y1={wholeTo} x2="0" y2={goneAt} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.5" stopColor="#6e6e6e" />
            <Stop offset="1" stopColor="#000000" />
          </LinearGradient>
          <Mask id="topGridAcross" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#topGridMiddle)" />
          </Mask>
          <Mask id="topGridFade" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#topGridDown)" />
          </Mask>
        </Defs>
        <G mask="url(#topGridFade)">
          <Rect width="100%" height="100%" fill="url(#topGridLines)" mask="url(#topGridAcross)" />
        </G>
      </Svg>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill, backgroundColor: colors.background },
  topGrid: { position: "absolute", top: 0, left: 0, right: 0 },
})
