/**
 * The full-screen wizard's chrome, plan setup's (OnboardingWizard): the hub's header row (wordmark, a close pill, the avatar), the
 * rail (back chevron, the area's breathing dot, the chapter, a counter), one progress pill per
 * step, and the big tinted action with its pass of light. Set on the hub's own background and
 * still top grid, so a wizard reads as the hub, not a sheet over it.
 */
import { ArrowRight, ChevronLeft, X } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Rect, Stop, Text as SvgText } from "react-native-svg"

import type { Profile } from "~/api/session"
import { Avatar } from "~/components/Avatar"
import { Tick } from "~/features/onboarding/parts"
import { UI_SCALE, alpha, colors, fg, mutedFg, radius, rem, sp, tint, wash, white } from "~/theme"
import { TopGrid } from "~/ui/AppBackground"
import { absoluteFill } from "~/ui/layout"
import { ease, enter, exit, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T, kellySlab } from "~/ui/Text"

/** Header row height under the status bar, the hub's HUB_BAR. */
export const WIZARD_BAR = sp(14)
/** The chrome's inset from the screen edge: the web card's 0.5rem plus its px-3. */
export const WIZARD_GUTTER = sp(5)

/** THEGRID in Kelly Slab with the glass gradient and the accent underline, as in the hub header. */
export function Wordmark() {
  const { width } = useWindowDimensions()
  const size = width / UI_SCALE >= 430 ? rem(1.125) : rem(1)
  const wordWidth = size * 4.75
  const height = size * 1.45
  return (
    <Svg width={wordWidth} height={height}>
      <Defs>
        <LinearGradient id="obWordmark" x1="0" y1="0" x2="0.5" y2="1">
          <Stop offset="0" stopColor="#f1f3f6" stopOpacity={0.96} />
          <Stop offset="0.38" stopColor="#d2d53a" />
          <Stop offset="1" stopColor="#a6adb8" stopOpacity={0.92} />
        </LinearGradient>
      </Defs>
      <SvgText
        x={0}
        y={size * 0.98}
        fontFamily={kellySlab}
        fontSize={size}
        fontWeight="600"
        letterSpacing={size * -0.03}
        fill="url(#obWordmark)"
      >
        THEGRID
      </SvgText>
      <Rect x={0} y={size * 1.2} width={wordWidth - size * 0.3} height={2} rx={1} fill={colors.primary} />
    </Svg>
  )
}

/** The hub's top grid at rest: a wizard never scrolls the page, so it stays whole. */
export function StillTopGrid() {
  const still = useSharedValue(0)
  return <TopGrid scrolled={still} />
}

/** The user the header's avatar shows. */
type HeaderUser = Profile

/** The hub's header row: the wordmark, a close pill ("Not now ×") when there is one, and the avatar. */
export function WizardHeader({
  close,
  user,
}: {
  close: { text: string; label: string; onPress: () => void } | null
  user: HeaderUser | null
}) {
  return (
    <View style={styles.header}>
      <View accessibilityRole="header" accessibilityLabel="THEGRID">
        <Wordmark />
      </View>
      <View style={styles.headerEnd}>
        {close ? (
          <Animated.View entering={enter.fade} exiting={exit.fade}>
            <Press onPress={close.onPress} feedback="light" hitSlop={6} accessibilityLabel={close.label} style={styles.notNow}>
              <T v="xs" w="semibold" c={colors.mutedForeground}>
                {close.text}
              </T>
              <X size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2.2} />
            </Press>
          </Animated.View>
        ) : null}
      </View>
      {user ? (
        <View style={styles.avatar} accessible accessibilityLabel={user.name}>
          {user.avatarUrl ? (
            <Avatar profile={user} size={sp(8)} />
          ) : (
            <T v="sm" w="bold">
              {user.name.charAt(0).toUpperCase()}
            </T>
          )}
        </View>
      ) : null}
    </View>
  )
}

/** The hub's rail: back chevron, the area's dot and where you are, a counter on the right. */
export function WizardRail({
  chapter,
  counter,
  color,
  canGoBack,
  onBack,
}: {
  chapter: string
  counter: string
  color: string
  canGoBack: boolean
  onBack: () => void
}) {
  return (
    <View style={styles.rail}>
      <Pressable
        onPress={onBack}
        disabled={!canGoBack}
        accessibilityRole="button"
        accessibilityLabel={canGoBack ? `Back. ${chapter}` : chapter}
        accessibilityState={{ disabled: !canGoBack }}
        hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
        style={styles.railBack}
      >
        <BackChevron shown={canGoBack} />
        <AreaDot color={color} />
        <Tick value={chapter} style={styles.chapter}>
          <T v="hudTitle" c={fg(0.85)} numberOfLines={1}>
            {chapter}
          </T>
        </Tick>
      </Pressable>
      <Tick value={counter} style={styles.counter}>
        <T v="hudLabel" tabular importantForAccessibility="no" accessibilityElementsHidden>
          {counter}
        </T>
      </Tick>
    </View>
  )
}

/** One pill per step in its colour: filled up to `position`, the current one glowing. */
export function WizardProgress({
  steps,
  position,
  current,
  label,
  valueText,
}: {
  /** Each step's key and colour. */
  steps: { key: string; color: string }[]
  /** How many are done (the current one included). */
  position: number
  /** Whether the pill at `position` is the one under way (none on a last screen). */
  current: boolean
  label: string
  valueText: string
}) {
  return (
    <View
      style={styles.progress}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: steps.length, now: position, text: valueText }}
    >
      {steps.map((item, index) => (
        <Segment key={item.key} color={item.color} on={index < position} current={current && index === position - 1} />
      ))}
    </View>
  )
}

const CHEVRON = sp(3.5)

/** The rail's back chevron: folds away where there is nothing to go back to. */
export function BackChevron({ shown }: { shown: boolean }) {
  const open = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    open.value = withTiming(shown ? 1 : 0, { duration: 300, easing: ease, reduceMotion: ReduceMotion.System })
  }, [open, shown])
  const style = useAnimatedStyle(() => ({ width: CHEVRON * open.value, opacity: open.value }))
  return (
    <Animated.View style={[styles.chevron, style]}>
      <ChevronLeft size={CHEVRON} color={mutedFg(0.55)} strokeWidth={2.2} />
    </Animated.View>
  )
}

/** `.ob-dot`: the area's colour, glowing, breathing every 2.5s. */
export function AreaDot({ color }: { color: string }) {
  const reduced = useMotionReduced()
  const glow = useSharedValue(1)
  useEffect(() => {
    if (reduced) {
      cancelAnimation(glow)
      glow.value = 1
      return
    }
    const half = { duration: 1250, easing: Easing.inOut(Easing.ease) }
    glow.value = 0.55
    glow.value = withRepeat(withSequence(withTiming(1, half), withTiming(0.55, half)), -1)
    return () => cancelAnimation(glow)
  }, [glow, reduced])
  const style = useAnimatedStyle(() => ({ opacity: glow.value }))
  return (
    <Animated.View
      style={[
        styles.dot,
        { backgroundColor: color, boxShadow: `0 0 12px ${wash(color, 55)}, 0 0 24px ${wash(color, 28)}` },
        style,
      ]}
    />
  )
}

/** One progress pill, filled in its step's colour; the current one glows. */
export function Segment({ color, on, current }: { color: string; on: boolean; current: boolean }) {
  const fill = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    fill.value = withTiming(on ? 1 : 0, { duration: 520, easing: ease, reduceMotion: ReduceMotion.System })
  }, [fill, on])
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }))
  return (
    <View style={[styles.segment, current && { boxShadow: `0 0 10px -1px ${wash(color, 60)}` }]}>
      <View style={styles.segmentTrack}>
        <Animated.View style={[styles.segmentFill, { backgroundColor: color }, style]} />
      </View>
    </View>
  )
}

/** `.ob-cta`: the step's action, tinted glass in the step's colour, with one pass of light when it becomes ready. */
export function Action({
  label,
  onPress,
  hidden,
  complete,
  color,
  arrow,
}: {
  label: string
  onPress?: () => void
  hidden: boolean
  complete: boolean
  color: string
  arrow: boolean
}) {
  const reduced = useMotionReduced()
  const ready = !hidden && complete
  const ink = tint(color, 72)
  const background = wash(color, 13)
  const border = wash(color, 34)

  // Press already dims a disabled button to half; this takes it the rest of the way to the web's .38.
  const visible = useSharedValue(hidden ? 0 : ready ? 1 : 0.76)
  useEffect(() => {
    visible.value = withTiming(hidden ? 0 : ready ? 1 : 0.76, {
      duration: hidden ? 300 : 220,
      easing: Easing.ease,
      reduceMotion: ReduceMotion.System,
    })
  }, [hidden, ready, visible])

  // The area colour moves with the step (background and border, 180ms).
  const tone = useSharedValue(background)
  const edge = useSharedValue(border)
  useEffect(() => {
    tone.value = withTiming(background, { duration: 180, reduceMotion: ReduceMotion.System })
    edge.value = withTiming(border, { duration: 180, reduceMotion: ReduceMotion.System })
  }, [background, border, edge, tone])

  const [width, setWidth] = useState(0)
  const sheen = useSharedValue(-1.2)
  useEffect(() => {
    cancelAnimation(sheen)
    sheen.value = -1.2
    if (!ready || reduced) return
    sheen.value = withDelay(200, withTiming(1.2, { duration: 900, easing: Easing.out(Easing.ease) }))
  }, [ready, reduced, sheen])

  const wrapStyle = useAnimatedStyle(() => ({ opacity: visible.value }))
  const surface = useAnimatedStyle(() => ({ backgroundColor: tone.value, borderColor: edge.value }))
  const sheenStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sheen.value * width }] }))

  return (
    <Animated.View style={[styles.actionRow, wrapStyle]} pointerEvents={hidden ? "none" : "auto"}>
      <Press
        onPress={() => onPress?.()}
        disabled={!ready}
        feedback="light"
        pressedScale={0.985}
        accessibilityLabel={label}
        accessibilityState={{ disabled: !ready }}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
        accessibilityElementsHidden={hidden}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.actionPress}
      >
        <Animated.View
          style={[styles.action, { boxShadow: `inset 0 1px 0 ${white(0.07)}, 0 0 26px -10px ${wash(color, 70)}` }, surface]}
        >
          <View style={styles.actionClip} pointerEvents="none">
            <Animated.View style={[styles.sheen, { width }, sheenStyle]} />
          </View>
          <Tick value={label}>
            <T size={rem(0.9375)} w="semibold" c={ink} numberOfLines={1}>
              {label}
            </T>
          </Tick>
          {arrow ? <ArrowRight size={sp(4)} color={ink} strokeWidth={2.2} /> : null}
        </Animated.View>
      </Press>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  header: {
    height: WIZARD_BAR,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(0.5),
    marginBottom: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
  },
  headerEnd: { flex: 1, minWidth: 0, flexDirection: "row", justifyContent: "flex-end" },
  notNow: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(2.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  avatar: {
    width: sp(10),
    height: sp(10),
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: alpha(colors.primary, 0.7),
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#12161b",
    boxShadow: `0 0 10px ${alpha(colors.primary, 0.22)}`,
  },
  rail: {
    height: sp(7),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(0.5),
    marginBottom: sp(1.5),
  },
  railBack: { flexShrink: 1, minWidth: 0, height: sp(7), flexDirection: "row", alignItems: "center", gap: sp(2) },
  chevron: { height: CHEVRON, overflow: "hidden", alignItems: "flex-start" },
  dot: { width: rem(0.5625), height: rem(0.5625), borderRadius: 9999 },
  chapter: { flexShrink: 1, minWidth: 0 },
  counter: { marginLeft: "auto" },
  progress: { flexDirection: "row", gap: 3, paddingHorizontal: sp(0.5), marginBottom: sp(1) },
  segment: { flex: 1, minWidth: 0, height: rem(0.3125), borderRadius: 999 },
  segmentTrack: { flex: 1, overflow: "hidden", borderRadius: 999, backgroundColor: white(0.08) },
  segmentFill: { flex: 1, borderRadius: 999, transformOrigin: "left" },
  actionRow: { paddingHorizontal: sp(0.5), paddingTop: sp(1.5) },
  actionPress: { borderRadius: radius.xl * 1.25 },
  action: {
    minHeight: rem(3),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    paddingHorizontal: sp(4),
    borderRadius: radius.xl * 1.25,
    borderWidth: 1,
  },
  actionClip: { ...absoluteFill, overflow: "hidden", borderRadius: radius.xl * 1.25 },
  sheen: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundImage: "linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.16) 50%, transparent 62%)",
  },
})
