/**
 * The lightning bolt that charges as the day's cardio minutes add up. Port of
 * `LightningBolt` in CardioTracker.tsx and its `.cardio-bolt-*` styles in
 * globals.css, drawn as one SVG.
 *
 * Motion, as on the web: the charge glides to each new total (`height 900ms`
 * ease-out), the sheet's bolt charges from empty once it has arrived
 * (`cardio-charge-rise`), the charge's surface flickers (2.6s), three sparks
 * keep rising (3.4s), an arc strikes across now and then (5.2s), and a full
 * bolt brightens and settles (`cardio-goal-pulse`, 2.4s). With motion reduced
 * the charge jumps and the rest holds still.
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
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from "react-native-svg"

import { rem } from "~/theme"
import { ease, easeOut, useMotionReduced } from "~/ui/motion"

const AnimatedRect = Animated.createAnimatedComponent(Rect)
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse)
const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedG = Animated.createAnimatedComponent(G)

// The compact scene in units of 1/20 rem: 5rem × 5.6rem around a 4.3rem × 4.8rem bolt.
const SCENE_W = 100
const SCENE_H = 112
const BOLT = { x: 7, y: 8, w: 86, h: 96 }
const RIM = 2.22
/** The web's `--bolt-path`, as fractions of the bolt's box. */
const SHAPE: Array<[number, number]> = [
  [0.556, 0],
  [0, 0.6],
  [0.5, 0.6],
  [0.444, 1],
  [1, 0.4],
  [0.5, 0.4],
]
const SPARKS = [
  { left: 0.3, bottom: 0.08, size: 6, delay: 0 },
  { left: 0.58, bottom: 0.05, size: 4, delay: 1000 },
  { left: 0.44, bottom: 0.16, size: 3.2, delay: 2100 },
]
/** `cardio-charge-flicker`, `cardio-spark-rise` and `cardio-arc-strike` loop lengths. */
const FLICKER_MS = 2600
const SPARK_MS = 3400
const ARC_MS = 5200
/** All three loops end together after this long, so one clock drives them. */
const LOOP_MS = 88400

/** CSS `ease-in-out`, `ease-in` and `ease-out`, near enough for a loop. */
const easeInOut = (t: number) => {
  "worklet"
  return 0.5 - 0.5 * Math.cos(Math.PI * t)
}
const easeIn = (t: number) => {
  "worklet"
  return 1 - Math.cos((Math.PI / 2) * t)
}
const easeOutLoop = (t: number) => {
  "worklet"
  return Math.sin((Math.PI / 2) * t)
}

/** A loop's place (0 → 1) at `clock` ms, `delay` ms behind the start. */
const phase = (clock: number, length: number, delay = 0) => {
  "worklet"
  return ((((clock - delay) % length) + length) % length) / length
}

/** Value along keyframes [[offset, value], …] at `t`, each step eased by `curve`. */
const keyframes = (t: number, frames: Array<[number, number]>, curve: (t: number) => number) => {
  "worklet"
  for (let i = 1; i < frames.length; i++) {
    const [at, value] = frames[i]
    if (t <= at) {
      const [from, start] = frames[i - 1]
      return start + (value - start) * curve(at > from ? (t - from) / (at - from) : 1)
    }
  }
  return frames[frames.length - 1][1]
}

const polygon = (box: { x: number; y: number; w: number; h: number }) =>
  SHAPE.map(([px, py]) => `${(box.x + px * box.w).toFixed(2)},${(box.y + py * box.h).toFixed(2)}`).join(" ")

export function LightningBolt({
  minutes,
  goal,
  scale = 1,
  animateFill = false,
}: {
  minutes: number
  goal: number
  /** Size against the web's compact scene (0.52 in the feed header, 2 in the sheet). */
  scale?: number
  /** Let the charge rise from empty when first shown (the sheet). */
  animateFill?: boolean
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const reduced = useMotionReduced()
  const share = Math.min(1, Math.max(0, minutes / Math.max(goal, 1)))
  const charged = share >= 1
  const unit = (rem(1) / 20) * scale
  // The rim is 2 CSS px of the unscaled scene: the compact one in the feed, the large one in the sheet.
  const rim = scale > 1 ? RIM / scale : RIM
  const core = { x: BOLT.x + rim, y: BOLT.y + rim, w: BOLT.w - rim * 2, h: BOLT.h - rim * 2 }
  const bottom = core.y + core.h

  const level = useSharedValue(animateFill && !reduced ? 0 : share)
  const first = useRef(true)
  useEffect(() => {
    level.value =
      animateFill && first.current && !reduced
        ? withDelay(620, withTiming(share, { duration: 820, easing: ease }))
        : withTiming(share, { duration: reduced ? 0 : 900, easing: easeOut })
    first.current = false
  }, [share, animateFill, reduced, level])
  const charge = useAnimatedProps(() => {
    const height = level.value * core.h
    return { y: bottom - height, height }
  })

  // One clock for the flicker, the sparks and the arc; still when motion is reduced.
  const clock = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    clock.value = 0
    clock.value = withRepeat(withTiming(LOOP_MS, { duration: LOOP_MS, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(clock)
  }, [reduced, clock])

  const surfaceRx = core.w * 0.64
  const surface = useAnimatedProps(() => {
    const cy = bottom - level.value * core.h + 1
    if (reduced) return { cy, cx: core.x + core.w / 2, rx: surfaceRx, opacity: 1 }
    // translateX(-2% → 2%) scaleX(0.98 → 1.03) by 52%, back by 100%; opacity 0.85 → 1 → 0.7 → 0.85.
    const f = phase(clock.value, FLICKER_MS)
    const sway = keyframes(f, [[0, 0], [0.52, 1], [1, 0]], easeInOut)
    return {
      cy,
      cx: core.x + core.w / 2 + (sway * 2 - 1) * 0.02 * surfaceRx * 2,
      rx: surfaceRx * (0.98 + sway * 0.05),
      opacity: keyframes(f, [[0, 0.85], [0.38, 1], [0.52, 0.7], [1, 0.85]], easeInOut),
    }
  })

  // A light band that strikes across the bolt late in each 5.2s loop.
  const arc = useAnimatedProps(() => ({
    opacity: reduced
      ? 0
      : keyframes(phase(clock.value, ARC_MS), [[0, 0], [0.84, 0], [0.88, 0.55], [0.91, 0.1], [0.94, 0.4], [1, 0]], easeOutLoop),
  }))

  // A full bolt brightens and settles (`cardio-goal-pulse`: brightness 1 → 1.22), drawn as a
  // brightened copy of the rim and charge fading in over them.
  const pulse = useSharedValue(0)
  useEffect(() => {
    pulse.value =
      charged && !reduced
        ? withRepeat(
            withSequence(
              withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
              withTiming(0, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
            ),
            -1,
          )
        : withTiming(0, { duration: 200 })
    return () => cancelAnimation(pulse)
  }, [charged, reduced, pulse])
  const rimPulse = useAnimatedProps(() => ({ opacity: pulse.value }))
  const chargePulse = useAnimatedProps(() => ({ opacity: pulse.value }))

  return (
    <View style={{ width: SCENE_W * unit, height: SCENE_H * unit }}>
      <Svg width={SCENE_W * unit} height={SCENE_H * unit} viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}>
        <Defs>
          <ClipPath id={`${id}clip`}>
            <Polygon points={polygon(core)} />
          </ClipPath>
          <RadialGradient id={`${id}halo`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#facc15" stopOpacity={0.2} />
            <Stop offset="1" stopColor="#facc15" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={`${id}shadow`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#facc15" stopOpacity={0.3} />
            <Stop offset="1" stopColor="#facc15" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`${id}rim`} x1="0.3" y1="0" x2="0.7" y2="1">
            <Stop offset="0" stopColor="#fef08a" stopOpacity={0.62} />
            <Stop offset="1" stopColor="#b45309" stopOpacity={0.45} />
          </LinearGradient>
          <LinearGradient id={`${id}core`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#291e06" stopOpacity={0.82} />
            <Stop offset="1" stopColor="#0c0a04" stopOpacity={0.88} />
          </LinearGradient>
          <LinearGradient id={`${id}sheen`} x1="0" y1="0.2" x2="1" y2="0.5">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.05} />
            <Stop offset="0.45" stopColor="#ffffff" stopOpacity={0} />
            <Stop offset="1" stopColor="#78350f" stopOpacity={0.12} />
          </LinearGradient>
          <LinearGradient id={`${id}charge`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fef9c3" stopOpacity={0.95} />
            <Stop offset="0.42" stopColor="#facc15" stopOpacity={0.92} />
            <Stop offset="1" stopColor="#d97706" stopOpacity={0.88} />
          </LinearGradient>
          <LinearGradient id={`${id}surface`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fffbeb" stopOpacity={0.95} />
            <Stop offset="1" stopColor="#fde047" stopOpacity={0.45} />
          </LinearGradient>
          <LinearGradient id={`${id}gloss`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.34} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0.02} />
          </LinearGradient>
          {/* `linear-gradient(118deg, transparent 44%, rgb(255 251 235 / 55%) 49%, transparent 54%)` */}
          <LinearGradient id={`${id}arc`} x1="0.06" y1="0.27" x2="0.94" y2="0.73">
            <Stop offset="0.44" stopColor="#fffbeb" stopOpacity={0} />
            <Stop offset="0.49" stopColor="#fffbeb" stopOpacity={0.55} />
            <Stop offset="0.54" stopColor="#fffbeb" stopOpacity={0} />
          </LinearGradient>
          {/* The rim and the charge at brightness(1.22), for the full bolt's pulse. */}
          <LinearGradient id={`${id}rimBright`} x1="0.3" y1="0" x2="0.7" y2="1">
            <Stop offset="0" stopColor="#ffffa8" stopOpacity={0.62} />
            <Stop offset="1" stopColor="#dc650b" stopOpacity={0.45} />
          </LinearGradient>
          <LinearGradient id={`${id}chargeBright`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffee" stopOpacity={0.95} />
            <Stop offset="0.42" stopColor="#fff91a" stopOpacity={0.92} />
            <Stop offset="1" stopColor="#ff9107" stopOpacity={0.88} />
          </LinearGradient>
        </Defs>

        {/* The glow around the bolt and the pool of light it stands in. */}
        <Ellipse cx={SCENE_W / 2} cy={SCENE_H / 2} rx={SCENE_W / 2} ry={SCENE_H / 2} fill={`url(#${id}halo)`} />
        <Ellipse cx={SCENE_W * 0.44} cy={SCENE_H - 9} rx={31} ry={7} fill={`url(#${id}shadow)`} />

        <Polygon points={polygon(BOLT)} fill={`url(#${id}rim)`} />
        {charged && (
          <AnimatedG animatedProps={rimPulse}>
            <Polygon points={polygon(BOLT)} fill={`url(#${id}rimBright)`} />
          </AnimatedG>
        )}
        <Polygon points={polygon(core)} fill={`url(#${id}core)`} />
        <Polygon points={polygon(core)} fill={`url(#${id}sheen)`} />

        <G clipPath={`url(#${id}clip)`}>
          <AnimatedRect x={core.x} width={core.w} fill={`url(#${id}charge)`} animatedProps={charge} />
          {charged && (
            <AnimatedRect x={core.x} y={core.y} width={core.w} height={core.h} fill={`url(#${id}chargeBright)`} animatedProps={chargePulse} />
          )}
          {SPARKS.map((spark, index) => (
            <Spark key={index} spark={spark} core={core} level={level} clock={clock} still={reduced} hairline={1 / unit} />
          ))}
          <AnimatedEllipse ry={5} fill={`url(#${id}surface)`} animatedProps={surface} />
          <AnimatedRect x={core.x} y={core.y} width={core.w} height={core.h} fill={`url(#${id}arc)`} animatedProps={arc} />
          <Rect
            x={core.x + core.w * 0.26}
            y={core.y + core.h * 0.08}
            width={core.w * 0.09}
            height={core.h * 0.82}
            rx={core.w * 0.045}
            fill={`url(#${id}gloss)`}
            opacity={0.6}
          />
        </G>
      </Svg>
    </View>
  )
}

/**
 * One spark: a small diamond that starts a little way up the charge and rises
 * half the bolt, fading in and out (`cardio-spark-rise`). Hidden while the
 * charge is too low to hold it.
 */
function Spark({
  spark,
  core,
  level,
  clock,
  still,
  hairline,
}: {
  spark: (typeof SPARKS)[number]
  core: { x: number; y: number; w: number; h: number }
  level: SharedValue<number>
  clock: SharedValue<number>
  still: boolean
  hairline: number
}) {
  const bottom = core.y + core.h
  const cx = core.x + spark.left * core.w + spark.size / 2
  // A square turned 45°: its half diagonal.
  const half = spark.size / Math.SQRT2
  const props = useAnimatedProps(() => {
    const chargeHeight = level.value * core.h
    const deep = Math.min(1, Math.max(0, (chargeHeight - spark.size * 3) / 4))
    const base = bottom - spark.bottom * chargeHeight - spark.size / 2
    let cy = base
    let opacity = 0.7 * deep
    if (!still) {
      const p = phase(clock.value, SPARK_MS, spark.delay)
      cy = base - easeIn(p) * core.h * 0.5
      opacity = keyframes(p, [[0, 0], [0.18, 0.85], [0.8, 0.3], [1, 0]], easeIn) * deep
    }
    return {
      d: `M${cx},${cy - half} L${cx + half},${cy} L${cx},${cy + half} L${cx - half},${cy} Z`,
      opacity,
    }
  })
  return (
    <AnimatedPath
      fill="#fef08a"
      fillOpacity={0.3}
      stroke="#fffbeb"
      strokeOpacity={0.65}
      strokeWidth={hairline}
      strokeLinejoin="round"
      animatedProps={props}
    />
  )
}
