/**
 * Motion pieces the Profile, Habits, Settings and log-food screens share, on
 * top of ~/ui/motion:
 *
 * - `Reveal` / `Grow`: content that grows in place (a field a toggle opens,
 *   a result line, the meal tray) and follows its content's height while
 *   open; `Reveal` folds the column's `gap` into the motion so a shut reveal
 *   takes no room; `useHeld` keeps its last text on screen while it closes.
 * - `Settle` / `useSwapped`: a view that settles in as it mounts (a new
 *   view keyed in, a row just added), drawn with shared values. A custom
 *   `entering` (`withInitialValues`) would do on a phone, but the browser
 *   build pins such a view in place once it has played, so nothing below can
 *   resize it; this behaves the same on both.
 * - `ValueChange`: the web's `.ui-value-change`, a value that settles in
 *   when it changes (never on first show).
 * - `Pulse`: the web's `animate-pulse`.
 * - `useTween`: a number that eases to each new value, starting where it is.
 * - `TintSwap` / `useToneStyle`: colours that follow a selection fade, the
 *   way the web's `transition-colors` does, instead of flipping.
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated"

import { absoluteFill } from "~/ui/layout"
import { ease, useMotionReduced, useTimedValue } from "~/ui/motion"

/** Tailwind's default `transition-*` curve (`cubic-bezier(0.4, 0, 0.2, 1)`). */
export const TW_EASE = Easing.bezier(0.4, 0, 0.2, 1)
/** `animate-pulse`'s curve. */
const PULSE_EASE = Easing.bezier(0.4, 0, 0.6, 1)

/**
 * Grows its content in place and folds it away again (a measured height, so
 * whatever sits below glides instead of jumping). In a column with `gap`,
 * pass the gap: a shut reveal then adds no space at all.
 */
export function Reveal({
  open,
  gap = 0,
  duration = 280,
  children,
}: {
  open: boolean
  /** The parent column's `gap`, so a shut reveal does not leave an empty slot. */
  gap?: number
  duration?: number
  children: ReactNode
}) {
  return (
    <Grow open={open} duration={duration} style={gap ? { marginTop: -gap } : undefined}>
      <View style={gap ? { paddingTop: gap } : undefined}>{children}</View>
    </Grow>
  )
}

/**
 * `Collapse` that also follows its content while open: a row added to or
 * removed from what it holds changes its height smoothly instead of at once,
 * so whatever sits below (or above, in a footer) glides. Content stays
 * mounted while shut; the first measurement lands without motion.
 */
export function Grow({
  open,
  duration = 280,
  children,
  style,
}: {
  open: boolean
  duration?: number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useMotionReduced()
  const [measured, setMeasured] = useState<number | null>(null)
  const height = useSharedValue(0)
  const shown = useSharedValue(open ? 1 : 0)
  const settled = useRef(false)

  useEffect(() => {
    const target = open ? (measured ?? 0) : 0
    if (!settled.current) {
      // Nothing to animate from yet: take the first real size as it is.
      if (measured == null && open) return
      settled.current = true
      height.value = target
      shown.value = open ? 1 : 0
      return
    }
    const config = { duration: reduced ? 0 : duration, easing: ease }
    height.value = withTiming(target, config)
    shown.value = withTiming(open ? 1 : 0, config)
  }, [open, measured, reduced, duration, height, shown])

  const animated = useAnimatedStyle(() => ({ height: height.value, opacity: Math.min(1, shown.value * 1.5) }))
  return (
    <Animated.View
      style={[styles.clip, animated, style]}
      pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
    >
      <View
        style={styles.measure}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.height
          if (measured == null || Math.abs(next - measured) > 0.5) setMeasured(next)
        }}
      >
        {children}
      </View>
    </Animated.View>
  )
}

/**
 * The value while there is one, and the last one after it clears, so a
 * message or a prompt can fold away with its words still on it.
 */
export function useHeld<V>(value: V | null | undefined | false | ""): V | undefined {
  const [held, setHeld] = useState<V | undefined>(value ? value : undefined)
  useEffect(() => {
    if (value) setHeld(value)
  }, [value])
  return value ? value : held
}

/**
 * Settles in as it mounts: from `x` / `y` points away and `from` opacity to
 * rest. With `animate={false}` (or motion reduced) it simply appears. Key it
 * to the view it shows, so each new view mounts afresh and settles in.
 */
export function Settle({
  animate = true,
  x = 0,
  y = 0,
  from = 0,
  duration = 240,
  delay = 0,
  easing = ease,
  style,
  children,
}: {
  animate?: boolean
  x?: number
  y?: number
  /** Opacity it starts from. */
  from?: number
  duration?: number
  delay?: number
  /** One of ~/ui/motion's curves. */
  easing?: typeof ease
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const reduced = useMotionReduced()
  // Decided once, as it mounts. One that never moves is a plain view: a screen
  // shows dozens of values (ValueChange) that only settle when they change, and
  // each would otherwise set up an animation on the UI thread as it mounts.
  const [still] = useState(!animate || reduced)
  if (still) return <View style={style}>{children}</View>
  return (
    <SettleIn x={x} y={y} from={from} duration={duration} delay={delay} easing={easing} style={style}>
      {children}
    </SettleIn>
  )
}

function SettleIn({
  x,
  y,
  from,
  duration,
  delay,
  easing,
  style,
  children,
}: {
  x: number
  y: number
  from: number
  duration: number
  delay: number
  easing: typeof ease
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const p = useSharedValue(0)
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration, easing, reduceMotion: ReduceMotion.System }))
  }, [p, delay, duration, easing])
  const animated = useAnimatedStyle(() => ({
    opacity: from + (1 - from) * p.value,
    transform: [{ translateX: (1 - p.value) * x }, { translateY: (1 - p.value) * y }],
  }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/**
 * Whether the view keyed by `key` has been swapped for another since the
 * first render: the first view shown stays still, every later one settles in
 * (including a return to the first).
 */
export function useSwapped(key: string | number | boolean): boolean {
  const [first] = useState(key)
  const [moved, setMoved] = useState(false)
  useEffect(() => {
    if (key !== first) setMoved(true)
  }, [key, first])
  return moved || key !== first
}

/** A value that settles in each time it changes (`.ui-value-change`: from 35% opacity and 3pt low, 280ms); still on first render. */
export function ValueChange({
  value,
  children,
  style,
}: {
  value: string | number | boolean
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const changed = useSwapped(value)
  return (
    <Settle key={String(value)} animate={changed} y={3} from={0.35} duration={280} style={style}>
      {children}
    </Settle>
  )
}

/** The web's `animate-pulse`: down to half opacity and back every 2s, while `active`. */
export function Pulse({
  children,
  style,
  active = true,
}: {
  children?: ReactNode
  style?: StyleProp<ViewStyle>
  active?: boolean
}) {
  const reduced = useMotionReduced()
  const opacity = useSharedValue(1)
  useEffect(() => {
    if (reduced || !active) {
      cancelAnimation(opacity)
      opacity.value = 1
      return
    }
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.5, { duration: 1000, easing: PULSE_EASE }),
        withTiming(1, { duration: 1000, easing: PULSE_EASE }),
      ),
      -1,
    )
    return () => cancelAnimation(opacity)
  }, [opacity, reduced, active])
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/**
 * A number that eases (cubic out) from wherever it is to each new value. It
 * starts at its value, so nothing counts on first show; with motion reduced
 * it lands at once.
 */
export function useTween(value: number, durationMs = 360): number {
  const reduced = useMotionReduced()
  const [shown, setShown] = useState(value)
  const current = useRef(value)
  useEffect(() => {
    const from = current.current
    if (from === value) return
    let frame = 0
    if (reduced) {
      frame = requestAnimationFrame(() => {
        current.current = value
        setShown(value)
      })
      return () => cancelAnimationFrame(frame)
    }
    const startedAt = Date.now()
    const tick = () => {
      const progress = Math.min(1, (Date.now() - startedAt) / durationMs)
      const next = progress >= 1 ? value : from + (value - from) * (1 - Math.pow(1 - progress, 3))
      current.current = next
      setShown(next)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, durationMs, reduced])
  return shown
}

/**
 * Content drawn twice, resting and active, cross-faded as `on` changes: a
 * tab label and icon taking the accent colour as the thumb slides under it.
 * `style` lays out both copies the same way (padding, row, gap).
 */
export function TintSwap({
  on,
  render,
  duration = 200,
  style,
}: {
  on: boolean
  render: (active: boolean) => ReactNode
  duration?: number
  style?: StyleProp<ViewStyle>
}) {
  const p = useTimedValue(on ? 1 : 0, { duration, easing: TW_EASE, reduceMotion: ReduceMotion.System })
  const rest = useAnimatedStyle(() => ({ opacity: 1 - p.value }))
  const active = useAnimatedStyle(() => ({ opacity: p.value }))
  return (
    <View style={styles.swap} pointerEvents="none">
      <Animated.View style={[style, rest]}>{render(false)}</Animated.View>
      <Animated.View
        style={[styles.layer, style, active]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {render(true)}
      </Animated.View>
    </View>
  )
}

type Tone = { borderColor: string; backgroundColor: string }

/**
 * A surface's border and fill fading between two tones as `on` changes (the
 * web's `.ui-press` colour transition, 180ms). Put the result in a `Press` /
 * `Animated.View` style after the static styles.
 */
export function useToneStyle(on: boolean, off: Tone, onTone: Tone, duration = 180) {
  const p = useTimedValue(on ? 1 : 0, { duration, easing: TW_EASE, reduceMotion: ReduceMotion.System })
  return useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 1], [off.borderColor, onTone.borderColor]),
    backgroundColor: interpolateColor(p.value, [0, 1], [off.backgroundColor, onTone.backgroundColor]),
  }))
}

/**
 * The border and fill of a tappable card, drawn as a layer under its content
 * so they can fade (`useToneStyle`). Give the card itself a transparent
 * 1pt border so the layout is unchanged, and the same `radius`.
 */
export function ToneLayer({
  on,
  off,
  onTone,
  radius,
  duration = 180,
}: {
  on: boolean
  off: Tone
  onTone: Tone
  radius: number
  duration?: number
}) {
  const tone = useToneStyle(on, off, onTone, duration)
  return <Animated.View pointerEvents="none" style={[styles.toneLayer, { borderRadius: radius }, tone]} />
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  // Measured at its natural height whatever the clip above is doing.
  measure: { position: "absolute", left: 0, right: 0, top: 0 },
  swap: { alignSelf: "stretch", flexGrow: 1, minWidth: 0 },
  layer: { ...absoluteFill },
  // Over the card's own (transparent) 1pt border, so the two outlines coincide.
  toneLayer: { position: "absolute", left: -1, top: -1, right: -1, bottom: -1, borderWidth: 1 },
})
