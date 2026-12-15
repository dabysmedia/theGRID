/**
 * The rest timer of the live workout (src/app/workouts/page.tsx, `aw-rest-dock`): it folds up from the bottom
 * each time a set is logged (340ms, fading in over 220ms), counts the rest down, pulses through the last five
 * seconds (`aw-rest-urgent`), and says "Go" when it is over, glowing twice (`aw-rest-done`). It keeps its own
 * clock so the workout above it does not re-render four times a second.
 */
import { SkipForward } from "lucide-react-native"
import { useEffect, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"

import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

import { RestDoneGlow } from "../motion"

import { formatRestCountdown } from "./helpers"
import { ctaSurface, lime, SURFACE } from "./ui"

export function RestDock({
  restEndsAt,
  restTotalSec,
  flash,
  upNextLabel,
  bottomInset,
  onAdjust,
  onSkip,
}: {
  /** When the rest in progress ends (epoch ms), null when none. */
  restEndsAt: number | null
  restTotalSec: number
  /** The rest just ended: say "Go" for a moment. */
  flash: boolean
  upNextLabel: string
  bottomInset: number
  onAdjust: (deltaSec: number) => void
  onSkip: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (restEndsAt == null) return
    const tick = () => setNow(Date.now())
    tick()
    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [restEndsAt])

  const remaining = restEndsAt == null ? null : Math.max(0, (restEndsAt - now) / 1000)
  const counting = remaining != null && remaining > 0
  const open = counting || flash
  const progress = counting && restTotalSec > 0 ? Math.min(1, Math.max(0, 1 - remaining / restTotalSec)) : 0
  const urgent = counting && remaining <= 5
  const done = flash && !counting

  const reduced = useMotionReduced()
  const [contentHeight, setContentHeight] = useState(0)
  // grid-template-rows over 340ms on the dock's curve, opacity over 220ms `ease`.
  const fold = useSharedValue(0)
  const fade = useSharedValue(0)
  useEffect(() => {
    fold.value = withTiming(open ? 1 : 0, { duration: 340, easing: Easing.bezier(0.22, 1, 0.36, 1), reduceMotion: ReduceMotion.System })
    fade.value = withTiming(open ? 1 : 0, { duration: 220, easing: Easing.ease, reduceMotion: ReduceMotion.System })
  }, [open, fold, fade])
  const shell = useAnimatedStyle(() => ({ height: fold.value * contentHeight, opacity: fade.value }))

  const fill = useSharedValue(0)
  const target = counting ? progress : 1
  useEffect(() => {
    fill.value = withTiming(target, { duration: 300, easing: Easing.linear, reduceMotion: ReduceMotion.System })
  }, [target, fill])
  const bar = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }))

  const pulse = useSharedValue(1)
  useEffect(() => {
    if (urgent && !reduced) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(0.55, { duration: 500, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 500, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
      )
    } else {
      cancelAnimation(pulse)
      pulse.value = 1
    }
  }, [urgent, reduced, pulse])
  const countdown = useAnimatedStyle(() => ({ opacity: pulse.value }))

  return (
    <Animated.View
      style={[styles.shell, shell]}
      pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      <View style={styles.content} onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}>
        <View
          style={styles.rail}
          accessibilityRole="progressbar"
          accessibilityLabel="Rest progress"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(target * 100) }}
        >
          <Animated.View style={[styles.railFill, bar]} />
        </View>
        <View style={[styles.body, { paddingBottom: Math.max(rem(0.75), bottomInset) }]}>
          <View style={styles.readout}>
            <Swap swapKey={done}>
              {done ? (
                <View>
                  <RestDoneGlow from={GLOW_FROM} to={GLOW_TO} />
                  <T size={rem(1.55)} w="bold" c={colors.primary} style={styles.time}>
                    Go
                  </T>
                </View>
              ) : (
                <Animated.View style={countdown}>
                  <T
                    size={rem(1.55)}
                    w="bold"
                    tabular
                    c={urgent ? colors.primary : colors.foreground}
                    style={styles.time}
                    accessibilityRole="timer"
                    accessibilityLabel={`${formatRestCountdown(remaining ?? 0)} rest remaining`}
                  >
                    {formatRestCountdown(remaining ?? 0)}
                  </T>
                </Animated.View>
              )}
            </Swap>
            <T size={px(11)} c={mutedFg(0.6)} numberOfLines={1} style={styles.caption}>
              {done ? "Rest's up · " : "Resting · "}
              {upNextLabel}
            </T>
          </View>
          <Press
            onPress={() => onAdjust(-15)}
            pressedScale={0.95}
            style={styles.nudge}
            accessibilityLabel="Shorten rest by 15 seconds"
          >
            <T size={ui(13)} w="semibold" tabular c={fg(0.75)}>
              −15
            </T>
          </Press>
          <Press
            onPress={() => onAdjust(15)}
            pressedScale={0.95}
            style={styles.nudge}
            accessibilityLabel="Add 15 seconds of rest"
          >
            <T size={ui(13)} w="semibold" tabular c={fg(0.75)}>
              +15
            </T>
          </Press>
          <Press onPress={onSkip} pressedScale={0.95} style={[styles.skip, ctaSurface]} accessibilityLabel="Skip rest">
            <T size={ui(13)} w="semibold" c={colors.primary}>
              Skip
            </T>
            <SkipForward size={sp(3.5)} color={colors.primary} strokeWidth={2} />
          </Press>
        </View>
      </View>
    </Animated.View>
  )
}

/** The glow off "Go": `color-mix(in oklch, var(--primary) 55%, transparent)` fading to nothing. */
const GLOW_FROM = alpha(colors.primary, 0.55)
const GLOW_TO = alpha(colors.primary, 0)

const styles = StyleSheet.create({
  shell: { overflow: "hidden", backgroundColor: SURFACE },
  content: { position: "absolute", left: 0, right: 0, top: 0 },
  rail: { height: 1, backgroundColor: white(0.06) },
  railFill: {
    height: 1,
    backgroundColor: colors.primary,
    boxShadow: `0 0 10px ${lime(0.7)}`,
  },
  body: { flexDirection: "row", alignItems: "center", gap: sp(2.5), paddingHorizontal: sp(5), paddingTop: sp(3) },
  readout: { flex: 1, minWidth: 0 },
  time: { lineHeight: rem(1.55) * 1.05 },
  caption: { marginTop: sp(1) },
  nudge: {
    height: sp(10),
    width: sp(12),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.09),
    alignItems: "center",
    justifyContent: "center",
  },
  skip: {
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    paddingHorizontal: sp(3.5),
    borderRadius: radius.full,
  },
})
