import { LinearGradient } from "expo-linear-gradient"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import { GestureDetector, usePanGesture, type PanGestureConfig } from "react-native-gesture-handler"
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

import { colors } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { easeGlide, useMotionReduced } from "~/ui/motion"

/** Where a swipe back can start: this close to the left edge, as with a pushed screen. */
const EDGE = 30
const IN = { duration: 360, easing: easeGlide }
const OUT = { duration: 260, easing: easeGlide }
const SETTLE = { duration: 220, easing: easeGlide }

/**
 * A view that slides in over the one under it the way a pushed screen does,
 * and goes back the same way: its own back control, or a swipe in from the
 * left edge that the view follows under the finger and that finishes or
 * springs back on release. The view underneath stays mounted (it keeps its
 * scroll and its search) and shows through, dimmed, while the swipe is under
 * way. While it slides out it keeps showing what it showed when it was closed,
 * so a caller can clear its state on close.
 *
 *   <SlideOver open={food != null} onBack={() => setFood(null)}>…</SlideOver>
 *
 * Put it last inside a `position: relative` box it should cover.
 */
export function SlideOver({ open, onBack, children }: { open: boolean; onBack: () => void; children: ReactNode }) {
  const { width } = useWindowDimensions()
  const reduced = useMotionReduced()
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const last = useRef<ReactNode>(children)
  const backRef = useRef(onBack)
  useLayoutEffect(() => {
    if (open) last.current = children
    backRef.current = onBack
  })
  // Stable, so the swipe is never reconfigured under the finger when the caller re-renders.
  const back = useCallback(() => backRef.current(), [])

  // How far the view is from home, in px: the screen's width while away.
  const x = useSharedValue(width)

  useEffect(() => {
    if (open) {
      x.value = reduced ? 0 : withTiming(0, IN)
      return
    }
    if (reduced) {
      x.value = width
      setMounted(false)
      return
    }
    x.value = withTiming(width, OUT, (done) => {
      if (done) runOnJS(setMounted)(false)
    })
    // Only a change of `open` moves it; the width is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reduced])

  const config = useMemo<PanGestureConfig>(
    () => ({
      enabled: open,
      hitSlop: { left: 0, width: EDGE },
      activeOffsetX: 8,
      failOffsetY: [-14, 14],
      onUpdate: (event) => {
        "worklet"
        x.value = Math.max(0, event.translationX)
      },
      onDeactivate: (event) => {
        "worklet"
        const far = event.translationX > width * 0.33
        const flung = event.velocityX > 700
        if ((far && event.velocityX > -300) || flung) {
          x.value = withTiming(width, OUT, (done) => {
            if (done) runOnJS(back)()
          })
        } else {
          x.value = withTiming(0, SETTLE)
        }
      },
    }),
    [open, width, x, back],
  )
  const swipe = usePanGesture(config)

  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  // The view underneath dims as this one covers it, like the screen behind a push.
  const dim = useAnimatedStyle(() => ({ opacity: 0.4 * (1 - x.value / Math.max(1, width)) }))

  if (!mounted) return null
  return (
    <View style={styles.host} pointerEvents={open ? "auto" : "none"}>
      <Animated.View style={[styles.dim, dim]} pointerEvents="none" />
      <GestureDetector gesture={swipe}>
        <Animated.View style={[styles.panel, panel]}>
          {/* Its left edge casts onto the view it covers. */}
          <LinearGradient
            colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.28)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.edgeShade}
            pointerEvents="none"
          />
          {open ? children : last.current}
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  host: { ...absoluteFill, zIndex: 10 },
  dim: { ...absoluteFill, backgroundColor: "#000" },
  panel: { ...absoluteFill, backgroundColor: colors.background },
  edgeShade: { position: "absolute", top: 0, bottom: 0, left: -14, width: 14 },
})
