/**
 * Optional 0–100 sleep score for the Log sleep sheet: a slider, its readout
 * and the control that clears it. Port of `SleepScoreInput` in the web app's
 * SleepLogFields.tsx (the web uses a range input; this draws its own track).
 */
import { useEffect, useRef, useState } from "react"
import { PanResponder, StyleSheet, View, type AccessibilityActionEvent, type LayoutChangeEvent } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

import { SLEEP_SCORE_BAND_LABEL, displaySleepScore, sleepScoreBand, type SleepScoreBand } from "@/lib/sleep-score"

import { rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { ease, enter, exit, timing, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

const DEFAULT_COLOR = "#6366f1"
const SCORE_BAND_COLOR: Record<SleepScoreBand, string> = {
  excellent: "#22c55e",
  good: "#6366f1",
  fair: "#f59e0b",
  poor: "#ef4444",
}
const THUMB = sp(5)
/** The fill's colour easing between bands as the score crosses them. */
const COLOR_FADE = { duration: 160, easing: ease }

export function ScoreSlider({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const band = sleepScoreBand(value)
  const color = band ? SCORE_BAND_COLOR[band] : DEFAULT_COLOR
  const ratio = (value ?? 0) / 100

  const latest = useRef({ value, onChange })
  useEffect(() => {
    latest.current = { value, onChange }
  })

  // Under the finger the thumb follows exactly; cleared, it glides home instead of jumping.
  const reduced = useMotionReduced()
  const dragging = useRef(false)
  const position = useSharedValue(ratio)
  useEffect(() => {
    position.value = dragging.current || reduced ? ratio : withTiming(ratio, timing.base)
  }, [ratio, reduced, position])
  const fillStyle = useAnimatedStyle(() => ({
    width: `${position.value * 100}%`,
    backgroundColor: reduced ? color : withTiming(color, COLOR_FADE),
  }))
  const thumbStyle = useAnimatedStyle(() => ({
    left: `${position.value * 100}%`,
    backgroundColor: reduced ? color : withTiming(color, COLOR_FADE),
  }))

  const [track] = useState(() => {
    let width = 0
    let left = 0
    const set = (pageX: number) => {
      if (width <= 0) return
      // The thumb's centre runs from half a thumb in to half a thumb short of the far end.
      const travel = Math.max(1, width - THUMB)
      const next = Math.round(Math.max(0, Math.min(1, (pageX - left - THUMB / 2) / travel)) * 100)
      if (next === latest.current.value) return
      // A tick at every ten, like notches on a dial.
      if (next % 10 === 0) haptic("select")
      latest.current.onChange(next)
    }
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        dragging.current = true
        // The track view has no touchable children, so locationX is measured from its left edge.
        left = event.nativeEvent.pageX - event.nativeEvent.locationX
        set(event.nativeEvent.pageX)
      },
      onPanResponderMove: (event) => set(event.nativeEvent.pageX),
      onPanResponderRelease: () => {
        dragging.current = false
      },
      onPanResponderTerminate: () => {
        dragging.current = false
      },
      onPanResponderTerminationRequest: () => false,
    })
    return {
      ...responder.panHandlers,
      onLayout: (event: LayoutChangeEvent) => {
        width = event.nativeEvent.layout.width
      },
    }
  })

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const now = value ?? 0
    if (event.nativeEvent.actionName === "increment") onChange(Math.min(100, now + 1))
    if (event.nativeEvent.actionName === "decrement") onChange(Math.max(0, now - 1))
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.sliderRow}>
        <View
          {...track}
          style={styles.hit}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Sleep score"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: value ?? 0,
            text: value == null ? "No score" : `${value} out of 100`,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={onAccessibilityAction}
        >
          <View style={styles.inset} pointerEvents="none">
            <View style={styles.track}>
              <Animated.View style={[styles.fill, fillStyle]} />
            </View>
            <Animated.View style={[styles.thumb, thumbStyle]} />
          </View>
        </View>
        <View style={styles.readout}>
          <T v="hudStat" c={color}>
            {displaySleepScore(value)}
          </T>
          {value != null && <T v="hudCaption">/100</T>}
        </View>
      </View>

      <View style={styles.footer}>
        <Press onPress={() => onChange(null)} hitSlop={12}>
          {/* The label cross-fades between its two wordings. */}
          <Swap swapKey={value == null}>
            <T v="hudMicro">{value == null ? "No score (optional)" : "Clear score"}</T>
          </Swap>
        </Press>
        {band && (
          <Animated.View entering={enter.fade} exiting={exit.fade}>
            <T v="hudCaption" c={color} style={styles.plain}>
              {SLEEP_SCORE_BAND_LABEL[band]}
            </T>
          </Animated.View>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: sp(2) },
  sliderRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  // 44pt tall so the thin track is easy to catch.
  hit: { flex: 1, height: 44, justifyContent: "center" },
  // The thumb's centre travels the track from end to end without overhanging it.
  inset: { marginHorizontal: THUMB / 2, justifyContent: "center" },
  track: { height: sp(2), borderRadius: 9999, backgroundColor: white(0.08), overflow: "hidden" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 9999 },
  thumb: {
    position: "absolute",
    width: THUMB,
    height: THUMB,
    marginLeft: -THUMB / 2,
    borderRadius: 9999,
    boxShadow: "0 2px 6px rgba(0, 0, 0, 0.45)",
  },
  readout: {
    minWidth: rem(3.5),
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "flex-end",
    gap: sp(0.5),
  },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plain: { textTransform: "none" },
})
