/**
 * The lightning bolt that charges as the day's cardio minutes add up. Port of
 * `LightningBolt` in CardioTracker.tsx and its `.cardio-bolt-*` styles in
 * globals.css, drawn as one SVG.
 */
import { useEffect, useId, useRef } from "react"
import { View } from "react-native"
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Polygon, RadialGradient, Rect, Stop } from "react-native-svg"

import { rem } from "~/theme"
import { useMotionReduced } from "~/ui/motion"

const AnimatedRect = Animated.createAnimatedComponent(Rect)
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse)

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
  { left: 0.3, bottom: 0.08, size: 6 },
  { left: 0.58, bottom: 0.05, size: 4 },
  { left: 0.44, bottom: 0.16, size: 3.2 },
]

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
    const timing = withTiming(share, { duration: reduced ? 0 : 900, easing: Easing.bezier(0.16, 1, 0.3, 1) })
    level.value = animateFill && first.current && !reduced ? withDelay(420, timing) : timing
    first.current = false
  }, [share, animateFill, reduced, level])
  const charge = useAnimatedProps(() => {
    const height = level.value * core.h
    return { y: bottom - height, height }
  })
  const surface = useAnimatedProps(() => ({ cy: bottom - level.value * core.h + 1 }))

  // A full bolt breathes, like the web's `cardio-goal-pulse`.
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.value =
      charged && !reduced
        ? withRepeat(
            withSequence(
              withTiming(0.82, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
              withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
            ),
            -1,
          )
        : withTiming(1, { duration: 200 })
  }, [charged, reduced, pulse])
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }))

  const chargeHeight = share * core.h

  return (
    <View style={{ width: SCENE_W * unit, height: SCENE_H * unit }}>
      <Animated.View style={pulseStyle}>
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
          </Defs>

          {/* The glow around the bolt and the pool of light it stands in. */}
          <Ellipse cx={SCENE_W / 2} cy={SCENE_H / 2} rx={SCENE_W / 2} ry={SCENE_H / 2} fill={`url(#${id}halo)`} />
          <Ellipse cx={SCENE_W * 0.44} cy={SCENE_H - 9} rx={31} ry={7} fill={`url(#${id}shadow)`} />

          <Polygon points={polygon(BOLT)} fill={`url(#${id}rim)`} />
          <Polygon points={polygon(core)} fill={`url(#${id}core)`} />
          <Polygon points={polygon(core)} fill={`url(#${id}sheen)`} />

          <G clipPath={`url(#${id}clip)`}>
            <AnimatedRect x={core.x} width={core.w} fill={`url(#${id}charge)`} animatedProps={charge} />
            {SPARKS.map((spark, index) => {
              const cx = core.x + spark.left * core.w + spark.size / 2
              const cy = bottom - spark.bottom * chargeHeight - spark.size / 2
              return chargeHeight > spark.size * 3 ? (
                <Rect
                  key={index}
                  x={cx - spark.size / 2}
                  y={cy - spark.size / 2}
                  width={spark.size}
                  height={spark.size}
                  rx={0.5}
                  fill="#fef08a"
                  fillOpacity={0.3}
                  stroke="#fffbeb"
                  strokeOpacity={0.65}
                  strokeWidth={1 / unit}
                  opacity={0.7}
                  transform={`rotate(45 ${cx} ${cy})`}
                />
              ) : null
            })}
            <AnimatedEllipse cx={core.x + core.w / 2} rx={core.w * 0.64} ry={5} fill={`url(#${id}surface)`} animatedProps={surface} />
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
      </Animated.View>
    </View>
  )
}
