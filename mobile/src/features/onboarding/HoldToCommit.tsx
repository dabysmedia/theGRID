/**
 * A fingerprint set in the hub's grade emblem. Port of
 * src/components/onboarding/HoldToCommit.tsx. Press and hold: the dial fills,
 * its ticks light as the arc passes, and the print lights from the bottom up;
 * letting go early drains it. A pulse at each quarter, a success tap at the end.
 *
 * VoiceOver's double tap (the "activate" action) commits too, so the gesture
 * is never the only way through.
 */
import { Fingerprint } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native"
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import Svg, { Circle, Line } from "react-native-svg"

import { DIAL_TICK } from "~/features/onboarding/areas"
import { useArea } from "~/features/onboarding/parts"
import { alpha, colors, rem, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease, useMotionReduced } from "~/ui/motion"

/** How long the print has to be held. Long enough to mean it, short enough not to drag. */
export const HOLD_TO_COMMIT_MS = 1600

const SIZE = rem(9.25)
const PRINT = rem(3.75)
const RADIUS = 50
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const TICKS = Array.from({ length: 40 }, (_, index) => index)

const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedLine = Animated.createAnimatedComponent(Line)

/** One of the dial's ticks in the area colour, lit once the arc has passed it. */
function LitTick({ index, hold, color }: { index: number; hold: SharedValue<number>; color: string }) {
  const at = index / TICKS.length
  const major = index % 5 === 0
  const props = useAnimatedProps(() => ({ strokeOpacity: hold.value > at ? 1 : 0 }))
  return (
    <AnimatedLine
      x1={60}
      y1={2}
      x2={60}
      y2={major ? 6.5 : 4.5}
      stroke={color}
      strokeWidth={major ? 1.2 : 0.8}
      transform={`rotate(${index * 9} 60 60)`}
      animatedProps={props}
    />
  )
}

export function HoldToCommit({
  onCommit,
  busy = false,
  done = false,
}: {
  /** Called once, when the hold completes. */
  onCommit: () => void
  /** The commit is being saved. */
  busy?: boolean
  /** The commit landed: the print stays lit. */
  done?: boolean
}) {
  const { color } = useArea()
  const reduced = useMotionReduced()
  const hold = useSharedValue(done ? 1 : 0)
  const holding = useSharedValue(0)
  const fired = useRef(false)
  const [isHolding, setIsHolding] = useState(false)
  const locked = busy || done

  const complete = () => {
    if (fired.current) return
    fired.current = true
    holding.value = 0
    setIsHolding(false)
    haptic("success")
    onCommit()
  }
  const pulse = () => haptic("light")

  const start = () => {
    if (locked || fired.current) return
    holding.value = 1
    setIsHolding(true)
    haptic("select")
    // The hold is the gesture itself, so it keeps its length with motion reduced.
    hold.value = withTiming(
      1,
      { duration: HOLD_TO_COMMIT_MS * (1 - hold.value), easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        if (finished) runOnJS(complete)()
      },
    )
  }
  const stop = () => {
    if (fired.current) return
    holding.value = 0
    setIsHolding(false)
    hold.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.quad), reduceMotion: ReduceMotion.System })
  }

  // A pulse each time the fill passes a quarter.
  useAnimatedReaction(
    () => Math.floor(hold.value * 4),
    (quarter, previous) => {
      if (holding.value === 1 && previous != null && quarter > previous && quarter < 4) runOnJS(pulse)()
    },
  )

  // A failed save hands the print back for another try; a landed one keeps it lit.
  useEffect(() => {
    if (done || busy) {
      cancelAnimation(hold)
      hold.value = 1
      return
    }
    if (fired.current) {
      fired.current = false
      hold.value = withTiming(0, { duration: 420, reduceMotion: ReduceMotion.System })
    }
  }, [busy, done, hold])

  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - hold.value) }))
  const glow = useAnimatedStyle(() => ({ transform: [{ scale: 1 + hold.value * 0.35 }], opacity: 0.55 + hold.value * 0.45 }))
  const lit = useAnimatedStyle(() => ({ height: PRINT * hold.value }))
  const scan = useAnimatedStyle(() => ({ bottom: PRINT * hold.value, opacity: holding.value * 0.9 }))
  const printScale = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - hold.value * 0.06 }],
    shadowOpacity: hold.value * 0.75,
  }))

  // The emblem's glow breathes while it waits for a finger.
  const breathe = useSharedValue(1)
  const waiting = !locked && !reduced && !isHolding
  useEffect(() => {
    if (!waiting) {
      cancelAnimation(breathe)
      breathe.value = 1
      return
    }
    breathe.value = withRepeat(
      withSequence(withTiming(0.55, { duration: 1300, easing: Easing.inOut(Easing.ease) }), withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.ease) })),
      -1,
    )
    return () => cancelAnimation(breathe)
  }, [breathe, waiting])
  const breathing = useAnimatedStyle(() => ({ opacity: breathe.value }))

  // Locked in: the print swells and settles, and two rings burst from the emblem.
  const lock = useSharedValue(1)
  const burstA = useSharedValue(0)
  const burstB = useSharedValue(0)
  const showDone = done || busy
  useEffect(() => {
    if (!showDone || reduced) return
    const config = { easing: ease, reduceMotion: ReduceMotion.System }
    lock.value = withSequence(withTiming(0.94, { duration: 0 }), withTiming(1.1, { duration: 280, ...config }), withTiming(1, { duration: 340, ...config }))
    burstA.value = 0
    burstB.value = 0
    burstA.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.ease), reduceMotion: ReduceMotion.System })
    burstB.value = withDelay(140, withTiming(1, { duration: 900, easing: Easing.out(Easing.ease), reduceMotion: ReduceMotion.System }))
  }, [burstA, burstB, lock, reduced, showDone])
  const locking = useAnimatedStyle(() => ({ transform: [{ scale: lock.value }] }))
  const burstStyleA = useAnimatedStyle(() => ({
    opacity: burstA.value > 0 && burstA.value < 1 ? 0.7 * (1 - burstA.value) : 0,
    transform: [{ scale: 0.92 + burstA.value * 0.78 }],
  }))
  const burstStyleB = useAnimatedStyle(() => ({
    opacity: burstB.value > 0 && burstB.value < 1 ? 0.7 * (1 - burstB.value) : 0,
    transform: [{ scale: 0.92 + burstB.value * 0.78 }],
  }))

  return (
    <Pressable
      onPressIn={start}
      onPressOut={stop}
      // A scroll under the finger must not end the hold (the web's `touch-action: none`).
      cancelable={false}
      accessibilityRole="button"
      accessibilityLabel="Press and hold to commit to this plan"
      accessibilityHint="Or double tap to commit"
      accessibilityState={{ disabled: locked, busy }}
      accessibilityActions={[{ name: "activate", label: "Commit to this plan" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName !== "activate" || locked || fired.current) return
        hold.value = 1
        complete()
      }}
      style={styles.hold}
    >
      <Animated.View pointerEvents="none" style={[styles.burst, { borderColor: color }, burstStyleA]} />
      <Animated.View pointerEvents="none" style={[styles.burst, { borderColor: color }, burstStyleB]} />
      <Animated.View pointerEvents="none" style={[styles.glowWrap, breathing]}>
        <Animated.View
          style={[
            styles.glow,
            { backgroundImage: `radial-gradient(circle, ${wash(color, 30)} 0%, ${wash(color, 0)} 70%)` },
            glow,
          ]}
        />
      </Animated.View>

      {/* The grade emblem: tick marks, a track, and an arc the held finger fills. */}
      <Svg width={SIZE} height={SIZE} viewBox="0 0 120 120" style={styles.layer} pointerEvents="none">
        {TICKS.map((tick) => {
          const major = tick % 5 === 0
          return (
            <Line
              key={tick}
              x1={60}
              y1={2}
              x2={60}
              y2={major ? 6.5 : 4.5}
              stroke={DIAL_TICK}
              strokeWidth={major ? 1 : 0.6}
              opacity={major ? 0.5 : 0.25}
              transform={`rotate(${tick * 9} 60 60)`}
            />
          )
        })}
        {TICKS.map((tick) => (
          <LitTick key={tick} index={tick} hold={hold} color={color} />
        ))}
      </Svg>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 120 120" style={[styles.layer, styles.rotated]} pointerEvents="none">
        <Circle cx={60} cy={60} r={RADIUS} fill="none" stroke={white(0.07)} strokeWidth={7} />
        <AnimatedCircle
          cx={60}
          cy={60}
          r={RADIUS}
          fill="none"
          stroke={color}
          strokeOpacity={0.16}
          strokeWidth={12}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          animatedProps={arc}
        />
        <AnimatedCircle
          cx={60}
          cy={60}
          r={RADIUS}
          fill="none"
          stroke={color}
          strokeWidth={7}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          animatedProps={arc}
        />
      </Svg>

      <View style={styles.center} pointerEvents="none">
        {busy ? (
          <ActivityIndicator color={color} size="large" />
        ) : (
          <Animated.View style={locking}>
            <Animated.View style={[styles.print, { shadowColor: color }, printScale]}>
              <View style={styles.printIcon}>
                <Fingerprint size={PRINT} color={alpha(colors.mutedForeground, 0.55)} strokeWidth={1.4} />
              </View>
              {/* The lit print is revealed bottom to top as the hold fills. */}
              <Animated.View style={[styles.litClip, lit]}>
                <View style={styles.litIcon}>
                  <Fingerprint size={PRINT} color={color} strokeWidth={1.4} />
                </View>
              </Animated.View>
              <Animated.View style={[styles.scan, { backgroundColor: color, boxShadow: `0 0 12px ${color}` }, scan]} />
            </Animated.View>
          </Animated.View>
        )}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  hold: { width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  layer: { position: "absolute", left: 0, top: 0 },
  rotated: { transform: [{ rotate: "-90deg" }] },
  glowWrap: { position: "absolute", top: "14%", left: "14%", right: "14%", bottom: "14%" },
  glow: { flex: 1, borderRadius: 999 },
  burst: { position: "absolute", top: "6%", left: "6%", right: "6%", bottom: "6%", borderRadius: 999, borderWidth: 2 },
  center: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  print: { width: PRINT, height: PRINT, shadowOffset: { width: 0, height: 0 }, shadowRadius: 8 },
  printIcon: { position: "absolute", left: 0, top: 0, width: PRINT, height: PRINT },
  litClip: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden" },
  litIcon: { position: "absolute", left: 0, bottom: 0, width: PRINT, height: PRINT },
  scan: { position: "absolute", left: "6%", right: "6%", height: 2, borderRadius: 2 },
})
