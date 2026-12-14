/**
 * The app's motion vocabulary, shared by every screen: the web app's easing
 * curves (globals.css `--motion-ease` and friends) and durations, and one
 * answer to "should this move at all?".
 *
 *   const reduced = useMotionReduced()
 *   value.value = withTiming(1, timing.section)
 *   <Animated.View entering={enter.fadeUp} exiting={exit.fade} layout={layout.smooth} />
 *   const shown = useCountUp(total)
 *
 * A list the user adds to or removes from: give each row `entering={enter.row}
 * exiting={exit.row} layout={layout.smooth}` and wrap the list in
 * `<LayoutAnimationConfig skipEntering>` so the rows already there on first
 * render do not all animate in. A view that swaps for another: `<Swap>` in
 * ~/ui/Swap.
 */
import { useEffect, useRef, useState } from "react"
import { Platform } from "react-native"
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withTiming,
  ZoomIn,
  type SharedValue,
  type WithTimingConfig,
} from "react-native-reanimated"

import { useAppPreferences } from "~/features/settings/appPreferences"
import { motion } from "~/theme"

/** The web's `--motion-ease`: quick out of the gate, a long soft landing. Sections, sheets, growing views. */
export const ease = Easing.bezier(0.22, 0.7, 0.18, 1)
/** Stronger ease-out for things that arrive (cards, toasts, the water and cardio fills). */
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1)
/** The dock's curve on the web: slides and indicators that travel sideways. */
export const easeGlide = Easing.bezier(0.22, 1, 0.36, 1)

/** Timing presets. Every one bows out when motion is reduced (system or the app's own setting). */
export const timing = {
  press: { duration: motion.press, easing: easeOut, reduceMotion: ReduceMotion.System },
  fast: { duration: motion.fast, easing: easeOut, reduceMotion: ReduceMotion.System },
  base: { duration: motion.base, easing: ease, reduceMotion: ReduceMotion.System },
  /** A value settling (a count, a bar, a ring). */
  settle: { duration: 520, easing: easeOut, reduceMotion: ReduceMotion.System },
  /** The web hub's section motion (HUB_SECTION_MOTION_MS 780 on the web; a touch quicker under a finger). */
  section: { duration: motion.section, easing: ease, reduceMotion: ReduceMotion.System },
  glide: { duration: 420, easing: easeGlide, reduceMotion: ReduceMotion.System },
} satisfies Record<string, WithTimingConfig>

/**
 * The browser build (only used to look at the app on a computer) leaves an
 * entering view with custom start values pinned `position: absolute` once it
 * has played (Reanimated 4.7's web layer), so it would drop out of its list.
 * There those entrances are a plain fade; on a phone they play in full.
 */
const browser = Platform.OS === "web"

/** Entering animations for things that appear in a list or a view. */
export const enter = {
  fade: FadeIn.duration(motion.base).easing(ease),
  /** The web's `fade-up`: rises a few points as it fades in. */
  fadeUp: browser
    ? FadeIn.duration(380).easing(easeOut)
    : FadeInDown.duration(380).easing(easeOut).withInitialValues({ transform: [{ translateY: 10 }] }),
  /** The web's `scale-in`. */
  pop: browser
    ? FadeIn.duration(320).easing(easeOut)
    : ZoomIn.duration(320).easing(easeOut).withInitialValues({ transform: [{ scale: 0.94 }] }),
  /** A row the user just added: a short rise into its place while the rows around it make room. */
  row: browser
    ? FadeIn.duration(300).easing(easeOut)
    : FadeInDown.duration(300).easing(easeOut).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] }),
  /** The incoming side of a swap (see ~/ui/Swap): in just after the outgoing side has begun to leave. */
  swap: FadeIn.duration(motion.base).delay(60).easing(ease),
}

/** Exiting animations: quicker than the way in, so a removal never holds up the next tap. */
export const exit = {
  fade: FadeOut.duration(motion.fast).easing(ease),
  /** A removed row: gone quickly, while the rows below glide up (give them `layout.smooth`). */
  row: FadeOut.duration(motion.fast).easing(ease),
  swap: FadeOut.duration(120).easing(ease),
}

/** Layout transitions: neighbours glide into the space an added or removed row leaves. */
export const layout = {
  smooth: LinearTransition.duration(motion.base + 80).easing(ease),
}

/**
 * True when motion should be kept to a minimum: the phone's Reduce Motion, or
 * Settings → App experience → Reduce motion. Values then jump straight to
 * where they are going instead of travelling.
 */
export function useMotionReduced(): boolean {
  const system = useReducedMotion()
  const { prefs } = useAppPreferences()
  return system || prefs.reduceMotion
}

/**
 * A shared value that starts at `target` and tweens (`withTiming`) to each new
 * one. The same motion as
 * `useDerivedValue(() => withTiming(target, config), [target])`, without a
 * derived worklet kept running for every instance: each of those is set up on
 * the UI thread as it mounts, and a screen of buttons and tabs paid for one per
 * control before it could slide in.
 *
 *   const shown = useTimedValue(open ? 1 : 0, timing.fast)
 */
export function useTimedValue(target: number, config: WithTimingConfig): SharedValue<number> {
  const value = useSharedValue(target)
  const last = useRef(target)
  useEffect(() => {
    if (last.current === target) return
    last.current = target
    value.value = withTiming(target, config)
  }, [target, config, value])
  return value
}

/**
 * A number that counts to its value instead of jumping (the web's `useCountUp`):
 * from zero when it first appears, then from wherever it is to each new value.
 * Ease-out cubic over `durationMs`. Lands at once when motion is reduced.
 *
 *   const shown = useCountUp(steps)
 *   <T tabular>{shown == null ? "—" : Math.round(shown).toLocaleString()}</T>
 */
export function useCountUp(value: number | null, { durationMs = 1000, enabled = true }: { durationMs?: number; enabled?: boolean } = {}) {
  const reduced = useMotionReduced()
  const [shown, setShown] = useState<number | null>(value == null ? null : 0)
  const current = useRef<number | null>(shown)

  useEffect(() => {
    let frame = 0
    const settle = (next: number | null) => {
      current.current = next
      setShown(next)
    }
    if (value == null || !enabled || reduced) {
      frame = requestAnimationFrame(() => settle(value))
      return () => cancelAnimationFrame(frame)
    }
    const from = current.current ?? 0
    if (from === value) return
    const startedAt = Date.now()
    const tick = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / durationMs)
      if (progress >= 1) {
        settle(value)
        return
      }
      settle(from + (value - from) * (1 - Math.pow(1 - progress, 3)))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [durationMs, enabled, reduced, value])

  return shown
}
