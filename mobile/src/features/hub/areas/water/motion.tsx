/**
 * Motion pieces the Water, Cardio, Food, Training, Weight and Protocol areas
 * and the quick-log sheets share, on top of ~/ui/motion: the web's
 * `water-value-change` settle for a number that just changed, values and
 * widths that glide to where they are going (the web's `transition-[width]`
 * bars), and the curves of Tailwind's `transition-colors` / `ease-out`.
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Platform, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  FadeIn,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
  type WithTimingConfig,
} from "react-native-reanimated"

import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"
import { ease, easeOut, enter, exit, timing, useMotionReduced } from "~/ui/motion"

/** Tailwind's `ease-out`, cubic-bezier(0, 0, 0.2, 1): the `transition-[width] duration-700 ease-out` bars. */
export const twEaseOut = Easing.bezier(0, 0, 0.2, 1)
/** Tailwind's default transition curve, cubic-bezier(0.4, 0, 0.2, 1): `transition-colors`, `transition-[width] duration-500`. */
export const twEase = Easing.bezier(0.4, 0, 0.2, 1)

/** `transition-colors`: 150ms on Tailwind's default curve. */
export const colorFade: WithTimingConfig = { duration: 150, easing: twEase, reduceMotion: ReduceMotion.System }
/** The web Button's own colour change (200ms on --motion-ease): chips and segmented choices. */
export const buttonFade: WithTimingConfig = { duration: 200, easing: ease, reduceMotion: ReduceMotion.System }
/** `transition-[width] duration-700 ease-out`: the trackers' progress bars. */
export const barGlide: WithTimingConfig = { duration: 700, easing: twEaseOut, reduceMotion: ReduceMotion.System }
/** `transition-[width] duration-500 ease-out`: the food blocks' bars. */
export const barGlideShort: WithTimingConfig = { duration: 500, easing: twEaseOut, reduceMotion: ReduceMotion.System }
/** `transition-[width] duration-500`: the protocol meters. */
export const meterGlide: WithTimingConfig = { duration: 500, easing: twEase, reduceMotion: ReduceMotion.System }

/**
 * ~/ui/motion's `enter.row` and `enter.fadeUp` on the phone. The browser
 * build gets a plain fade instead: there an entering animation with custom
 * start values leaves the view `position: absolute` once it ends
 * (react-native-reanimated's web layer), so a row logged later would sit on
 * top of whatever follows it.
 */
export const rowIn = Platform.OS === "web" ? FadeIn.duration(300).easing(easeOut) : enter.row
export const riseIn = Platform.OS === "web" ? FadeIn.duration(380).easing(easeOut) : enter.fadeUp

/** `<T>` that takes an animated style (a colour that fades instead of flipping). */
export const AnimatedT = Animated.createAnimatedComponent(T)

/**
 * A number that has just changed settles in: it dims to 35% and drops a few
 * points, then comes back (the web's `water-value-change`, 380ms ease-out,
 * keyed on the value). Nothing moves on first show.
 */
export function Settle({
  value,
  children,
  style,
  rise = 5,
  duration = 380,
}: {
  value: string | number
  children: ReactNode
  style?: StyleProp<ViewStyle>
  /** Points it drops before settling. */
  rise?: number
  duration?: number
}) {
  const reduced = useMotionReduced()
  const settle = useSharedValue(1)
  const shown = useRef(value)
  useEffect(() => {
    if (Object.is(shown.current, value)) return
    shown.current = value
    if (reduced) return
    settle.value = 0
    settle.value = withTiming(1, { duration, easing: easeOut })
  }, [value, reduced, settle, duration])
  const animated = useAnimatedStyle(() => ({
    opacity: 0.35 + settle.value * 0.65,
    transform: [{ translateY: (1 - settle.value) * rise }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/**
 * Two states of a large block crossfading in place (`swapKey` picks the
 * state), like ~/ui/Swap but without a layout transition on the block itself:
 * the browser build plays layout transitions as a scale, which would squash a
 * whole sheet or timeline for a moment. What sits below glides on its own.
 */
export function Crossfade({
  swapKey,
  children,
  style,
}: {
  swapKey: string | number | boolean
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <LayoutAnimationConfig skipEntering>
      <Animated.View key={String(swapKey)} entering={enter.swap} exiting={exit.swap} style={style}>
        {children}
      </Animated.View>
    </LayoutAnimationConfig>
  )
}

/**
 * A shared value that glides to `target` whenever it changes. It starts at
 * `from` when given (a bar growing in), otherwise at `target` (nothing moves
 * on first show). Pass a constant `config`.
 */
export function useGlide(target: number, config: WithTimingConfig = timing.settle, from?: number): SharedValue<number> {
  const value = useSharedValue(from ?? target)
  useEffect(() => {
    value.value = withTiming(target, config)
  }, [target, value, config])
  return value
}

/** 0 → 1 as `on` turns true, and back: drives a colour that fades between two states. */
export function useToggle(on: boolean, config: WithTimingConfig = buttonFade): SharedValue<number> {
  return useGlide(on ? 1 : 0, config)
}

/**
 * A control's "on" look (its fill and border) laid over its resting look,
 * fading in and out instead of flipping: the web's `transition-colors` on a
 * chip or tile. Give it the control's radius; `inset` is the control's
 * border width, so the layer covers the border too.
 */
export function OnLayer({
  on,
  style,
  inset = 1,
  config = colorFade,
}: {
  on: boolean
  style: StyleProp<ViewStyle>
  inset?: number
  config?: WithTimingConfig
}) {
  const shown = useToggle(on, config)
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Animated.View
      pointerEvents="none"
      style={[absoluteFill, { top: -inset, left: -inset, right: -inset, bottom: -inset }, style, animated]}
    />
  )
}

/** A fill whose width (a percentage) glides to each new value: the web's `transition-[width]` bars. */
export function GlideWidth({
  percent,
  config = barGlide,
  from,
  style,
  children,
}: {
  percent: number
  config?: WithTimingConfig
  /** Start here instead of at `percent` (fill in from empty). */
  from?: number
  style?: StyleProp<ViewStyle>
  children?: ReactNode
}) {
  const width = useGlide(percent, config, from)
  const animated = useAnimatedStyle(() => ({ width: `${width.value}%` }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/**
 * A number shown as text that counts to each new value instead of jumping
 * (ease-out cubic). Unlike ~/ui/motion's `useCountUp` it does not count up
 * from zero on first show: the web shows these numbers as they are.
 */
export function useCountTo(value: number, durationMs = 600): number {
  const reduced = useMotionReduced()
  const [shown, setShown] = useState(value)
  const current = useRef(value)

  useEffect(() => {
    let frame = 0
    const settle = (next: number) => {
      current.current = next
      setShown(next)
    }
    const from = current.current
    if (from === value) return
    if (reduced) {
      frame = requestAnimationFrame(() => settle(value))
      return () => cancelAnimationFrame(frame)
    }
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
  }, [durationMs, reduced, value])

  return shown
}
