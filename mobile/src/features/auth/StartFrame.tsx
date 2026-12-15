/**
 * The start screen's frame: the hub's page (AppBackground, with its yellow glow) and a grid band
 * across the top, the THEGRID wordmark in the hub's lettering, and a column for the form. Yellow is
 * an accent here, as on the hub: the underline, a field being typed in, the button that is ready.
 *
 * The column's children decide where things sit: put a `<StartSpacer />` before a footer (the
 * "Sign in with your PIN" button, "Back to sign in") and it drops to the bottom of the screen.
 * The space above the wordmark and the spacer share what the screen has left, so the brand and
 * the card sit a little above the middle and the footer at the foot; with the keyboard up both
 * close to a minimum and the column scrolls.
 */
import { useEffect, useId, type ReactNode } from "react"
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"
import { SafeAreaView } from "react-native-safe-area-context"
import Svg, { Defs, G, Line, LinearGradient, Mask, Pattern, Rect, Stop, Text as SvgText } from "react-native-svg"

import { colors, mutedFg, rem, sp, ui } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { absoluteFill } from "~/ui/layout"
import { ease } from "~/ui/motion"
import { T, kellySlab } from "~/ui/Text"

export function StartFrame({ children }: { children: ReactNode }) {
  return (
    <View style={styles.screen}>
      <StartBackdrop />
      <SafeAreaView style={styles.fill}>
        <KeyboardAvoidingView style={styles.fill} behavior="padding">
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.above} />
            <StartBrand />
            <View style={styles.column}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  )
}

/** Pushes what follows it to the bottom of the screen. */
export function StartSpacer() {
  return <View style={styles.spacer} />
}

/**
 * The hub's page, and over its top a band of the 32pt grid, whole across the middle where the hub
 * page leaves it out, gone by the middle of the screen. Page-aligned like AppBackground's own grid,
 * so the lines meet.
 */
function StartBackdrop() {
  return (
    <View style={absoluteFill} pointerEvents="none">
      <AppBackground />
      <Svg width="100%" height="100%" style={absoluteFill}>
        <Defs>
          <Pattern id="startGridLines" width={32} height={32} patternUnits="userSpaceOnUse">
            <Line x1={0} y1={0.5} x2={32} y2={0.5} stroke="#ffffff" strokeOpacity={0.055} strokeWidth={1} />
            <Line x1={0.5} y1={0} x2={0.5} y2={32} stroke="#ffffff" strokeOpacity={0.055} strokeWidth={1} />
          </Pattern>
          {/* The middle only: AppBackground already draws the grid at the sides. */}
          <LinearGradient id="startGridAcross" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" />
            <Stop offset="0.035" stopColor="#474747" />
            <Stop offset="0.09" stopColor="#c5c5c5" />
            <Stop offset="0.14" stopColor="#ffffff" />
            <Stop offset="0.86" stopColor="#ffffff" />
            <Stop offset="0.91" stopColor="#c5c5c5" />
            <Stop offset="0.965" stopColor="#474747" />
            <Stop offset="1" stopColor="#000000" />
          </LinearGradient>
          <LinearGradient id="startGridDown" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.22" stopColor="#d0d0d0" />
            <Stop offset="0.4" stopColor="#5a5a5a" />
            <Stop offset="0.56" stopColor="#000000" />
          </LinearGradient>
          <Mask id="startGridAcrossMask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#startGridAcross)" />
          </Mask>
          <Mask id="startGridDownMask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <Rect width="100%" height="100%" fill="url(#startGridDown)" />
          </Mask>
        </Defs>
        <G mask="url(#startGridDownMask)">
          <Rect width="100%" height="100%" fill="url(#startGridLines)" mask="url(#startGridAcrossMask)" />
        </G>
      </Svg>
    </View>
  )
}

/** The wordmark's size here: the hub's lettering, a hero's size. */
const WORD = rem(2.35)

/**
 * THEGRID as the hub's header draws it (Kelly Slab, the glass gradient, the yellow underline),
 * large and centred, with the App Store line under it. The underline draws
 * out from the middle once, as the screen opens.
 */
function StartBrand() {
  const id = useId()
  const size = WORD
  const width = size * 4.6
  const height = size * 1.3
  const baseline = size * 0.98
  const line = size * 3.9
  const drawn = useSharedValue(0)
  useEffect(() => {
    drawn.value = withDelay(180, withTiming(1, { duration: 760, easing: ease, reduceMotion: ReduceMotion.System }))
  }, [drawn])
  const underline = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.value }] }))
  return (
    <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="theGRID. Earn your day.">
      <View style={{ width, height: size * 1.2 + 3 }}>
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id={`${id}-word`} x1="0" y1="0" x2="0.5" y2="1">
              <Stop offset="0" stopColor="#f1f3f6" stopOpacity={0.96} />
              <Stop offset="0.38" stopColor="#d2d53a" />
              <Stop offset="1" stopColor="#a6adb8" stopOpacity={0.92} />
            </LinearGradient>
          </Defs>
          <SvgText
            x={width / 2}
            y={baseline}
            textAnchor="middle"
            fontFamily={kellySlab}
            fontSize={size}
            fontWeight="600"
            letterSpacing={size * -0.03}
            fill={`url(#${id}-word)`}
          >
            THEGRID
          </SvgText>
        </Svg>
        <Animated.View style={[styles.underline, { top: size * 1.2, left: (width - line) / 2, width: line }, underline]} />
      </View>
      <T v="hudTitle" size={ui(11.5)} c={mutedFg(0.85)} style={styles.tagline}>
        Earn your day
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: sp(6), paddingTop: sp(4), paddingBottom: sp(3) },
  /** Shares the free space with the column's spacer: about a third above the brand. */
  above: { flexGrow: 1, minHeight: sp(6) },
  column: { flexGrow: 2.2, width: "100%", maxWidth: ui(440), alignSelf: "center", gap: sp(3.5) },
  spacer: { flexGrow: 1, minHeight: sp(4) },
  brand: { alignItems: "center", marginBottom: sp(8) },
  underline: { position: "absolute", height: 2.5, borderRadius: 1.25, backgroundColor: colors.primary },
  tagline: { marginTop: sp(4), letterSpacing: ui(11.5) * 0.34 },
})
