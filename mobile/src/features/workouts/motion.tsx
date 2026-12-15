/**
 * Motion pieces the Workouts screens share (routine editor, pickers, live workout, recap), on top of the app's
 * vocabulary in ~/ui/motion: a value that stays on screen while its view animates out, a chevron that turns, a
 * bar that grows to its value, a toggle's colour change, the incoming side of the web's `aw-row-swap`, its
 * `animate-pulse` skeletons, its `aw-check-pop` and its `aw-rest-done` glow.
 */
import { useEffect, useState, type ReactNode } from "react"
import { Platform, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  interpolateColor,
  Keyframe,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
  type WithTimingConfig,
} from "react-native-reanimated"

import { absoluteFill } from "~/ui/layout"
import { easeGlide, enter, useMotionReduced } from "~/ui/motion"

/** Tailwind's `transition-*` default: 150ms on cubic-bezier(0.4, 0, 0.2, 1). */
export const twEase = Easing.bezier(0.4, 0, 0.2, 1)
export const TW_MS = 150
/** CSS `ease-out`, as in the web's `duration-500 ease-out` bars. */
export const cssEaseOut = Easing.bezier(0, 0, 0.58, 1)

type Curve = NonNullable<WithTimingConfig["easing"]>

/** How long a system page sheet takes to slide away, with a little to spare. */
export const SHEET_LINGER_MS = 450

/**
 * Keeps a value for `ms` after it goes back to null, so the view showing it can play its way out (a dialog
 * closing, a sheet sliding down) instead of vanishing with its content. `open` is false from the moment the
 * value clears.
 */
export function useLinger<V>(value: V | null, ms: number): { value: V | null; open: boolean } {
  const [kept, setKept] = useState<V | null>(value)
  useEffect(() => {
    if (value != null) {
      setKept(value)
      return
    }
    const timer = setTimeout(() => setKept(null), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return { value: value ?? kept, open: value != null }
}

/** 0 → 1 as `on` turns true, and back: no motion on first render. */
export function useToggle(on: boolean, duration: number = TW_MS, easing: Curve = twEase): SharedValue<number> {
  const progress = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    progress.value = withTiming(on ? 1 : 0, { duration, easing, reduceMotion: ReduceMotion.System })
  }, [on, duration, easing, progress])
  return progress
}

export type Tint = { background: string; border: string }

/** A surface whose fill and border fade between two looks (the web's `transition-colors`). */
export function useTint(on: boolean, off: Tint, onTint: Tint, duration: number = TW_MS) {
  const progress = useToggle(on, duration)
  const offBackground = off.background
  const offBorder = off.border
  const onBackground = onTint.background
  const onBorder = onTint.border
  return useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [offBackground, onBackground]),
    borderColor: interpolateColor(progress.value, [0, 1], [offBorder, onBorder]),
  }))
}

/**
 * The fill and border of a pressable surface whose look depends on a state, as a layer under its content, so
 * it can fade between the two (`Press` takes plain styles only). Give the surface no fill or border of its
 * own, and the same corner radius here.
 */
export function TintLayer({
  on,
  off,
  onTint,
  radius,
  duration = TW_MS,
}: {
  on: boolean
  off: Tint
  onTint: Tint
  radius: number
  duration?: number
}) {
  const tint = useTint(on, off, onTint, duration)
  return <Animated.View pointerEvents="none" style={[absoluteFill, { borderRadius: radius, borderWidth: 1 }, tint]} />
}

/** A chevron that turns over as its section opens (the web's `transition-transform` + `rotate-180`). */
export function Turn({
  open,
  duration = TW_MS,
  easing = twEase,
  children,
}: {
  open: boolean
  duration?: number
  easing?: Curve
  children: ReactNode
}) {
  const progress = useToggle(open, duration, easing)
  const turned = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 180}deg` }] }))
  return <Animated.View style={turned}>{children}</Animated.View>
}

/** A bar's fill that grows or shrinks to `fraction` (0–1); drawn at its value on first render. */
export function FillWidth({
  fraction,
  duration = 500,
  style,
}: {
  fraction: number
  duration?: number
  style?: StyleProp<ViewStyle>
}) {
  const width = useSharedValue(fraction)
  useEffect(() => {
    width.value = withTiming(fraction, { duration, easing: cssEaseOut, reduceMotion: ReduceMotion.System })
  }, [fraction, duration, width])
  const fill = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }))
  return <Animated.View style={[style, fill]} />
}

/**
 * The browser build only: Reanimated's web layer pins an element whose entering animation has initial values or
 * is a Keyframe to `position: absolute` once it has played (layoutReanimation/web/componentUtils.ts,
 * `scheduleAnimationCleanup` with `shouldSavePosition`), which lifts a new row out of its list. There those
 * entrances fall back to a plain fade; the phone gets the real ones.
 */
const WEB = Platform.OS === "web"
/** `enter.row` (a new row rising into place), as a plain fade in the browser build. */
export const rowIn = WEB ? enter.fade : enter.row
/** `enter.pop` (a chip scaling in), as a plain fade in the browser build. */
export const popIn = WEB ? enter.fade : enter.pop

/**
 * The incoming side of the web's `aw-row-swap`: a row that just changed state settles in from a hair smaller
 * (260ms, scale .97 → 1 with a fade). Opacity only in the browser build (see `WEB`).
 */
export const rowSwapIn = WEB
  ? FadeIn.duration(260).easing(easeGlide)
  : new Keyframe({
      0: { opacity: 0, transform: [{ scale: 0.97 }] },
      100: { opacity: 1, transform: [{ scale: 1 }], easing: easeGlide },
    }).duration(260)

/** Tailwind's `animate-pulse`: the skeleton breathes between full and half opacity every two seconds. */
export function Pulse({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced()
  const glow = useSharedValue(1)
  useEffect(() => {
    if (reduced) {
      glow.value = 1
      return
    }
    const half = { duration: 1000, easing: Easing.bezier(0.4, 0, 0.6, 1) }
    glow.value = withRepeat(withSequence(withTiming(0.5, half), withTiming(1, half)), -1)
    return () => cancelAnimation(glow)
  }, [reduced, glow])
  const pulse = useAnimatedStyle(() => ({ opacity: glow.value }))
  return <Animated.View style={[style, pulse]}>{children}</Animated.View>
}

/** The web's `aw-check-pop`: a tick that lands with a small overshoot (420ms, .6 → 1.18 → 1). Plays on mount. */
export function CheckPop({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced()
  const scale = useSharedValue(reduced ? 1 : 0.6)
  useEffect(() => {
    if (reduced) return
    scale.value = withSequence(
      withTiming(1.18, { duration: 231, easing: easeGlide }),
      withTiming(1, { duration: 189, easing: easeGlide }),
    )
  }, [reduced, scale])
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return <Animated.View style={[style, pop]}>{children}</Animated.View>
}

/**
 * The web's `aw-rest-done`: a glow that swells 22pt off its box and fades from `from` to `to` (the same colour
 * at no opacity), twice, 900ms ease-out each. Put it first inside the box, so the content draws over it.
 */
export function RestDoneGlow({ from, to, radius = 0 }: { from: string; to: string; radius?: number }) {
  const reduced = useMotionReduced()
  const t = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    if (reduced) return
    t.value = withRepeat(withTiming(1, { duration: 900, easing: cssEaseOut }), 2, false)
  }, [reduced, t])
  const glow = useAnimatedStyle(() => {
    const spread = 22 * t.value
    return {
      top: -spread,
      left: -spread,
      right: -spread,
      bottom: -spread,
      borderWidth: spread,
      borderRadius: radius + spread,
      borderColor: interpolateColor(t.value, [0, 1], [from, to]),
    }
  })
  return <Animated.View pointerEvents="none" style={[{ position: "absolute" }, glow]} />
}
