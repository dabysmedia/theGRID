/**
 * The trophy in your hand: drag it and it tilts in 3D, the light sliding across it the other way;
 * left alone it sways a little. A newly won one arrives spinning like a tossed coin and lands with
 * a tap. Behind an earned one, a slow halo of light in its series' colour. Everything moves on the
 * UI thread.
 *
 * The moving glint is masked to the trophy's own outline (whatever its form), so it only ever
 * crosses the object. The browser build can't mask a view, so there the trophy keeps the light
 * drawn on it and goes without the moving glint.
 */
import MaskedViewClass from "@react-native-masked-view/masked-view"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, type ComponentType, type ReactElement } from "react"
import { Platform, StyleSheet, View, type ViewProps } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, G, Polygon, RadialGradient, Stop } from "react-native-svg"

import { SERIES_META, type TrophyDefinition } from "@/lib/trophies"

import { BOX_W, FORM_GEOMETRY } from "~/features/trophies/forms"
import { Trophy, trophyHeight } from "~/features/trophies/Trophy"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { useMotionReduced } from "~/ui/motion"

const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>
const CAN_MASK = Platform.OS !== "web"
const SPIN_MS = 1400
const RAYS = 18

export function TiltTrophy({
  trophy,
  earned,
  progress,
  size,
  reveal,
}: {
  trophy: TrophyDefinition
  earned: boolean
  progress: number
  size: number
  /** Arrives with the coin spin (a trophy opened for the first time). */
  reveal: boolean
}) {
  const reduced = useMotionReduced()
  const height = trophyHeight(size)
  const scale = size / BOX_W
  // It turns about its body (a medal's disc, a cup's bowl and stem), not the middle of the box.
  const pivotY = FORM_GEOMETRY[trophy.form].pivot * scale
  const pivotShift = pivotY - height / 2

  const tiltX = useSharedValue(0)
  const tiltY = useSharedValue(0)
  const sway = useSharedValue(0)
  const spin = useSharedValue(reveal && !reduced ? 1 : 0)
  const arrive = useSharedValue(reduced ? 1 : 0)
  const sweep = useSharedValue(-1)
  const rays = useSharedValue(0)

  useEffect(() => {
    if (reduced) return
    arrive.value = withTiming(1, { duration: reveal ? 700 : 420, easing: Easing.bezier(0.16, 1, 0.3, 1) })
    if (reveal) {
      spin.value = withTiming(0, { duration: SPIN_MS, easing: Easing.bezier(0.12, 0.9, 0.2, 1) })
      const landed = setTimeout(() => haptic("success"), SPIN_MS - 250)
      return () => clearTimeout(landed)
    }
  }, [reveal, reduced, arrive, spin])

  useEffect(() => {
    if (reduced) return
    sway.value = withDelay(
      reveal ? SPIN_MS : 300,
      withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true),
    )
    sweep.value = withDelay(
      reveal ? SPIN_MS - 300 : 350,
      withRepeat(
        withSequence(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.quad) }), withDelay(3800, withTiming(-1, { duration: 0 }))),
        -1,
        false,
      ),
    )
    rays.value = withRepeat(withTiming(1, { duration: 40000, easing: Easing.linear }), -1, false)
    return () => {
      cancelAnimation(sway)
      cancelAnimation(sweep)
      cancelAnimation(rays)
    }
  }, [reduced, reveal, sway, sweep, rays])

  const pan = usePanGesture({
    onUpdate: (event) => {
      "worklet"
      tiltX.value = Math.max(-1, Math.min(1, event.translationX / (size * 0.55)))
      tiltY.value = Math.max(-1, Math.min(1, event.translationY / (size * 0.55)))
    },
    onDeactivate: () => {
      "worklet"
      tiltX.value = withSpring(0, { damping: 9, stiffness: 120 })
      tiltY.value = withSpring(0, { damping: 9, stiffness: 120 })
    },
  })

  const turnStyle = useAnimatedStyle(() => {
    const swing = (sway.value - 0.5) * 2
    return {
      opacity: arrive.value,
      transform: [
        { translateY: pivotShift },
        { perspective: 900 },
        { scale: 0.7 + 0.3 * arrive.value },
        { rotateY: `${spin.value * 1080 + tiltX.value * 32 + swing * 9}deg` },
        { rotateX: `${-tiltY.value * 26}deg` },
        { rotateZ: `${swing * -1.5}deg` },
        { translateY: -pivotShift },
      ],
    }
  })

  // The light moves against the tilt, and now and then a glint runs across.
  const sheenStyle = useAnimatedStyle(() => {
    const swing = (sway.value - 0.5) * 2
    const lean = -(tiltX.value * 0.6 + swing * 0.12) + sweep.value * 1.1
    return { transform: [{ translateX: lean * size }, { translateY: tiltY.value * size * 0.25 }, { rotate: "22deg" }] }
  })
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -tiltX.value * size * 0.22 }, { translateY: -tiltY.value * size * 0.22 }],
  }))
  const raysStyle = useAnimatedStyle(() => ({ opacity: arrive.value, transform: [{ rotate: `${rays.value * 360}deg` }] }))

  const series = SERIES_META[trophy.series]
  const halo = size * 1.6
  const art = <Trophy trophy={trophy} size={size} earned={earned} progress={progress} />
  return (
    <View style={{ width: size, height, alignItems: "center" }}>
      {earned ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.abs, { width: halo, height: halo, left: (size - halo) / 2, top: pivotY - halo / 2 }, raysStyle]}
        >
          <Svg width={halo} height={halo} viewBox="-50 -50 100 100">
            <Defs>
              <RadialGradient id="trophy-halo" cx="0.5" cy="0.5" r="0.5">
                <Stop offset="0" stopColor={series.ribbon[1]} stopOpacity={0.5} />
                <Stop offset="0.45" stopColor={series.ribbon[1]} stopOpacity={0.1} />
                <Stop offset="1" stopColor={series.ribbon[1]} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={0} cy={0} r={50} fill="url(#trophy-halo)" />
            <G opacity={0.055}>
              {Array.from({ length: RAYS }, (_, i) => {
                const a = (i / RAYS) * Math.PI * 2
                const w = Math.PI / RAYS / 2.2
                return (
                  <Polygon
                    key={i}
                    points={`0,0 ${50 * Math.cos(a - w)},${50 * Math.sin(a - w)} ${50 * Math.cos(a + w)},${50 * Math.sin(a + w)}`}
                    fill="#ffffff"
                  />
                )
              })}
            </G>
          </Svg>
        </Animated.View>
      ) : null}

      <GestureDetector gesture={pan}>
        <Animated.View style={[{ width: size, height }, turnStyle]} accessible accessibilityLabel={`${trophy.name}. Drag to turn it.`}>
          {art}
          {CAN_MASK ? (
            <MaskedView style={StyleSheet.absoluteFill} maskElement={art} pointerEvents="none">
              <View style={styles.clip}>
                {/* The broad light, sliding against the tilt. */}
                <Animated.View style={[styles.abs, { width: size, height: size, left: 0, top: pivotY - size / 2 }, glowStyle]}>
                  <Svg width={size} height={size} viewBox="0 0 100 100">
                    <Defs>
                      <RadialGradient id="trophy-glow" cx="0.34" cy="0.26" r="0.55">
                        <Stop offset="0" stopColor="#ffffff" stopOpacity={earned ? 0.32 : 0.1} />
                        <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
                      </RadialGradient>
                    </Defs>
                    <Circle cx={50} cy={50} r={60} fill="url(#trophy-glow)" />
                  </Svg>
                </Animated.View>
                {/* The glint. */}
                <Animated.View style={[styles.abs, { width: size * 0.3, height: height * 1.6, left: size * 0.35, top: -height * 0.3 }, sheenStyle]}>
                  <LinearGradient
                    colors={["rgba(255,255,255,0)", earned ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.1)", "rgba(255,255,255,0)"]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>
              </View>
            </MaskedView>
          ) : null}
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  clip: { ...absoluteFill, overflow: "hidden" },
})
