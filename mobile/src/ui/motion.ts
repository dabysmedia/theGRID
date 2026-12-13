/**
 * The app's motion vocabulary, shared by every screen: the web app's easing
 * curves (globals.css `--motion-ease` and friends) and durations, and one
 * answer to "should this move at all?".
 *
 *   const reduced = useMotionReduced()
 *   value.value = withTiming(1, timing.section)
 *   <Animated.View entering={enter.fadeUp} exiting={exit.fade} layout={layout.smooth} />
 */
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useReducedMotion,
  ZoomIn,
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

/** Entering animations for things that appear in a list or a view. */
export const enter = {
  fade: FadeIn.duration(motion.base).easing(ease),
  /** The web's `fade-up`: rises a few points as it fades in. */
  fadeUp: FadeInDown.duration(380).easing(easeOut).withInitialValues({ transform: [{ translateY: 10 }] }),
  /** The web's `scale-in`. */
  pop: ZoomIn.duration(320).easing(easeOut).withInitialValues({ transform: [{ scale: 0.94 }] }),
}

/** Exiting animations: quicker than the way in, so a removal never holds up the next tap. */
export const exit = {
  fade: FadeOut.duration(motion.fast).easing(ease),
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
