/**
 * The water bottle that fills as the day's ounces add up. Port of
 * `LiquidBottle` in WaterTracker.tsx and its `.water-bottle-*` styles in
 * globals.css (the compact scene), drawn as one SVG.
 *
 * Motion, as on the web: the level glides to each new total (`height 900ms`
 * ease-out), the sheet's bottle fills from empty once it has arrived
 * (`water-level-rise`), the surface sways (`water-surface-drift`, 3.4s) and
 * three bubbles keep rising through it (`water-bubble-rise`, 3.8s). With
 * motion reduced the level jumps and the surface and bubbles hold still.
 */
import { useEffect, useId, useRef } from "react"
import { View } from "react-native"
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg"

import { rem } from "~/theme"
import { ease, easeOut, useMotionReduced } from "~/ui/motion"

const AnimatedRect = Animated.createAnimatedComponent(Rect)
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse)
const AnimatedCircle = Animated.createAnimatedComponent(Circle)

// The compact scene in units of 1/20 rem: 3.55rem × 6.15rem around a 2.45rem × 4.8rem bottle.
const SCENE_W = 71
const SCENE_H = 123
/** The cap sits above the scene box. */
const CAP_RISE = 12
const SHELL = { x: 11, y: 1, w: 49, h: 96 }
const SHELL_PATH =
  `M${SHELL.x + 16.7},${SHELL.y} H${SHELL.x + SHELL.w - 16.7} ` +
  `A16.7,13.4 0 0 1 ${SHELL.x + SHELL.w},${SHELL.y + 13.4} V${SHELL.y + SHELL.h - 8.6} ` +
  `A10.3,8.6 0 0 1 ${SHELL.x + SHELL.w - 10.3},${SHELL.y + SHELL.h} H${SHELL.x + 10.3} ` +
  `A10.3,8.6 0 0 1 ${SHELL.x},${SHELL.y + SHELL.h - 8.6} V${SHELL.y + 13.4} ` +
  `A16.7,13.4 0 0 1 ${SHELL.x + 16.7},${SHELL.y} Z`
const LIQUID = { x: SHELL.x + 2.8, w: SHELL.w - 5.6, bottom: SHELL.y + SHELL.h - 2.8 }
const BUBBLES = [
  { left: 0.24, bottom: 0.1, size: 7.6, delay: 0 },
  { left: 0.62, bottom: 0.06, size: 4.8, delay: 1100 },
  { left: 0.43, bottom: 0.18, size: 4, delay: 2200 },
]
/** `water-surface-drift` and `water-bubble-rise` loop lengths. */
const DRIFT_MS = 3400
const BUBBLE_MS = 3800
/** Both loops end together after this long (19 drifts, 17 bubble rises), so one clock drives them. */
const LOOP_MS = 64600
const SURFACE_RX = LIQUID.w * 0.62

/** CSS `ease-in-out` and `ease-in`, near enough for a loop. */
const easeInOut = (t: number) => {
  "worklet"
  return 0.5 - 0.5 * Math.cos(Math.PI * t)
}
const easeIn = (t: number) => {
  "worklet"
  return 1 - Math.cos((Math.PI / 2) * t)
}

/** A loop's place (0 → 1) at `clock` ms, `delay` ms behind the start. */
const phase = (clock: number, length: number, delay = 0) => {
  "worklet"
  return ((((clock - delay) % length) + length) % length) / length
}

export function LiquidBottle({
  ounces,
  capacity,
  scale = 1,
  animateFill = false,
}: {
  ounces: number
  capacity: number
  /** Size against the web's compact scene (0.56 in the feed header, 0.92 in the sheet). */
  scale?: number
  /** Let the level rise from empty when first shown (the sheet). */
  animateFill?: boolean
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const reduced = useMotionReduced()
  const share = Math.min(1, Math.max(0, ounces / Math.max(capacity, 1)))
  const level = useSharedValue(animateFill && !reduced ? 0 : share)
  const first = useRef(true)
  useEffect(() => {
    level.value =
      animateFill && first.current && !reduced
        ? withDelay(620, withTiming(share, { duration: 820, easing: ease }))
        : withTiming(share, { duration: reduced ? 0 : 900, easing: easeOut })
    first.current = false
  }, [share, animateFill, reduced, level])

  // One clock for the sway and the bubbles; still when motion is reduced.
  const clock = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    clock.value = 0
    clock.value = withRepeat(withTiming(LOOP_MS, { duration: LOOP_MS, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(clock)
  }, [reduced, clock])

  const liquid = useAnimatedProps(() => {
    const height = level.value * SHELL.h
    return { y: LIQUID.bottom - height, height }
  })
  const surface = useAnimatedProps(() => {
    // translateX(∓2%) scaleX(0.98 ↔ 1.02), there and back.
    const f = phase(clock.value, DRIFT_MS)
    const sway = reduced ? 0.5 : f < 0.5 ? easeInOut(f * 2) : 1 - easeInOut((f - 0.5) * 2)
    return {
      cy: LIQUID.bottom - level.value * SHELL.h + 0.6,
      cx: SCENE_W / 2 + (sway * 2 - 1) * 0.02 * SURFACE_RX * 2,
      rx: SURFACE_RX * (0.98 + sway * 0.04),
    }
  })

  const unit = (rem(1) / 20) * scale
  const hairline = 1 / unit
  return (
    <View style={{ width: SCENE_W * unit, height: SCENE_H * unit }}>
      <Svg
        width={SCENE_W * unit}
        height={(SCENE_H + CAP_RISE) * unit}
        viewBox={`0 ${-CAP_RISE} ${SCENE_W} ${SCENE_H + CAP_RISE}`}
        style={{ position: "absolute", left: 0, top: -CAP_RISE * unit }}
      >
        <Defs>
          <ClipPath id={`${id}clip`}>
            <Path d={SHELL_PATH} />
          </ClipPath>
          <RadialGradient id={`${id}shadow`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#22d3ee" stopOpacity={0.26} />
            <Stop offset="1" stopColor="#22d3ee" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`${id}glass`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.04} />
            <Stop offset="0.18" stopColor="#bae6fd" stopOpacity={0.1} />
            <Stop offset="0.47" stopColor="#bae6fd" stopOpacity={0} />
            <Stop offset="0.78" stopColor="#0e7490" stopOpacity={0.06} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0.03} />
          </LinearGradient>
          <LinearGradient id={`${id}depth`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#e0f2fe" stopOpacity={0.08} />
            <Stop offset="1" stopColor="#082f49" stopOpacity={0.05} />
          </LinearGradient>
          <LinearGradient id={`${id}liquid`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#0ea5e9" stopOpacity={0.65} />
            <Stop offset="0.46" stopColor="#22d3ee" stopOpacity={0.78} />
            <Stop offset="1" stopColor="#0891b2" stopOpacity={0.72} />
          </LinearGradient>
          <LinearGradient id={`${id}surface`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#cffafe" stopOpacity={0.82} />
            <Stop offset="1" stopColor="#22d3ee" stopOpacity={0.44} />
          </LinearGradient>
          <LinearGradient id={`${id}gloss`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.38} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0.03} />
          </LinearGradient>
          <LinearGradient id={`${id}cap`} x1="0" y1="0" x2="1" y2="0.18">
            <Stop offset="0" stopColor="#082f49" stopOpacity={0.95} />
            <Stop offset="0.5" stopColor="#0e7490" stopOpacity={0.86} />
            <Stop offset="1" stopColor="#082f49" stopOpacity={0.95} />
          </LinearGradient>
        </Defs>

        {/* The glow the bottle stands in. */}
        <Ellipse cx={SCENE_W / 2} cy={SCENE_H - 11} rx={29} ry={8} fill={`url(#${id}shadow)`} />

        {/* Glass */}
        <Path d={SHELL_PATH} fill={`url(#${id}glass)`} />
        <Path d={SHELL_PATH} fill={`url(#${id}depth)`} />

        <G clipPath={`url(#${id}clip)`}>
          <AnimatedRect x={LIQUID.x} width={LIQUID.w} fill={`url(#${id}liquid)`} animatedProps={liquid} />
          {BUBBLES.map((bubble, index) => (
            <Bubble key={index} bubble={bubble} level={level} clock={clock} still={reduced} hairline={hairline} />
          ))}
          <AnimatedEllipse ry={6.2} fill={`url(#${id}surface)`} animatedProps={surface} />
          {/* Ridges pressed into the glass */}
          <Rect x={SHELL.x + 3.4} y={SHELL.y + SHELL.h * 0.29} width={SHELL.w * 0.86} height={hairline * 2} rx={hairline} fill="#e0f2fe" fillOpacity={0.12} />
          <Rect x={SHELL.x + 3.4} y={SHELL.y + SHELL.h * 0.76 - hairline * 2} width={SHELL.w * 0.86} height={hairline * 2} rx={hairline} fill="#e0f2fe" fillOpacity={0.12} />
          <Rect
            x={SHELL.x + SHELL.w * 0.13}
            y={SHELL.y + SHELL.h * 0.06}
            width={SHELL.w * 0.13}
            height={SHELL.h * 0.86}
            rx={SHELL.w * 0.065}
            fill={`url(#${id}gloss)`}
            opacity={0.65}
          />
        </G>
        <Path d={SHELL_PATH} fill="none" stroke="#e0f2fe" strokeOpacity={0.27} strokeWidth={hairline} />

        {/* Cap */}
        <Rect
          x={(SCENE_W - SCENE_W * 0.48) / 2}
          y={-11}
          width={SCENE_W * 0.48}
          height={SCENE_H * 0.08}
          rx={5}
          fill={`url(#${id}cap)`}
          stroke="#bae6fd"
          strokeOpacity={0.32}
          strokeWidth={hairline}
        />
      </Svg>
    </View>
  )
}

/**
 * One bubble: it starts a little way up the water and rises 62% of the
 * bottle, fading in and out (`water-bubble-rise`). Hidden while the water is
 * too shallow to hold it.
 */
function Bubble({
  bubble,
  level,
  clock,
  still,
  hairline,
}: {
  bubble: (typeof BUBBLES)[number]
  level: SharedValue<number>
  clock: SharedValue<number>
  still: boolean
  hairline: number
}) {
  const props = useAnimatedProps(() => {
    const liquidHeight = level.value * SHELL.h
    const deep = Math.min(1, Math.max(0, (liquidHeight - (bubble.bottom * liquidHeight + bubble.size + 4)) / 4))
    const base = LIQUID.bottom - bubble.bottom * liquidHeight - bubble.size / 2
    if (still) return { cy: base, opacity: 0.6 * deep }
    const p = phase(clock.value, BUBBLE_MS, bubble.delay)
    const fade =
      p < 0.18
        ? 0.7 * easeIn(p / 0.18)
        : p < 0.85
          ? 0.7 - 0.45 * easeIn((p - 0.18) / 0.67)
          : 0.25 - 0.25 * easeIn((p - 0.85) / 0.15)
    return { cy: base - easeIn(p) * SHELL.h * 0.62, opacity: fade * deep }
  })
  return (
    <AnimatedCircle
      cx={LIQUID.x + bubble.left * LIQUID.w + bubble.size / 2}
      r={bubble.size / 2}
      fill="#ffffff"
      fillOpacity={0.12}
      stroke="#ecfeff"
      strokeOpacity={0.5}
      strokeWidth={hairline}
      animatedProps={props}
    />
  )
}
