import { ArrowRight, ChevronLeft, X } from "lucide-react-native"
import { useEffect, useState } from "react"
import { Image, StyleSheet, View } from "react-native"
import Animated, { Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

import { setGlass, setInk } from "./glass"
import { glassControl } from "~/features/hub/glass"
import { Tick } from "~/features/onboarding/parts"
import { wash, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { ease, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

export const WIZARD_GUTTER = 20

export function WizardHeader({ close, onBack, counter, editing }: {
  close: { text: string; label: string; skip?: boolean; onPress: () => void } | null
  editing?: boolean
  onBack?: () => void
  counter: string
}) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <Press onPress={onBack} hitSlop={4} style={styles.back} accessibilityLabel={editing ? "Cancel changes and return to review" : "Back"}>
          {editing ? <X color="#f6f8fa" size={18} /> : <ChevronLeft color="#f6f8fa" size={21} />}
        </Press>
      ) : (
        <View style={styles.logo}>
          <Image source={require("../../../assets/images/icon.png")} style={styles.art} accessible={false} />
        </View>
      )}
      <View style={styles.identity}>
        <T allowFontScaling={false} w="medium" style={styles.word}>the<T allowFontScaling={false} w="extrabold" style={styles.word}>GRID</T></T>
      </View>
      {close && (
        <Press onPress={close.onPress} hitSlop={6} accessibilityLabel={close.label} style={styles.close}>
          <T size={13} w="medium">{close.text}</T>
          {!close.skip && <X size={14} color="#afb6bc" />}
        </Press>
      )}
      <Tick value={counter} style={styles.counter}>
        <T size={12} tabular w="semibold" c="#b8c0ca">{counter}</T>
      </Tick>
    </View>
  )
}

/** One pill per step in its colour: filled up to `position`, the current one glowing. */
export function WizardProgress({
  steps,
  position,
  current,
  label,
  valueText,
}: {
  /** Each step's key and colour. */
  steps: { key: string; color: string }[]
  /** How many are done (the current one included). */
  position: number
  /** Whether the pill at `position` is the one under way (none on a last screen). */
  current: boolean
  label: string
  valueText: string
}) {
  return (
    <View
      style={styles.progress}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: steps.length, now: position, text: valueText }}
    >
      {steps.map((item, index) => (
        <Segment key={item.key} color={item.color} on={index < position} current={current && index === position - 1} />
      ))}
    </View>
  )
}

/** One progress pill, filled in its step's colour; the current one glows. */
export function Segment({ color, on, current }: { color: string; on: boolean; current: boolean }) {
  const fill = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    fill.value = withTiming(on ? 1 : 0, { duration: 520, easing: ease, reduceMotion: ReduceMotion.System })
  }, [fill, on])
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }))
  return (
    <View style={[styles.segment, current && { boxShadow: `0 0 10px -1px ${wash(color, 60)}` }]}>
      <View style={styles.segmentTrack}>
        <Animated.View style={[styles.segmentFill, { backgroundColor: color }, style]} />
      </View>
    </View>
  )
}

/** One short reflection as the action becomes available. */
export function Action({ label, onPress, hidden, complete, arrow, secondary }: {
  label: string
  onPress?: () => void
  hidden: boolean
  complete: boolean
  secondary?: boolean
  arrow: boolean
}) {
  const reduced = useMotionReduced()
  const ready = !hidden && complete
  const ink = ready && !secondary ? setInk : "#e1e5ea"
  const [width, setWidth] = useState(0)
  const sheen = useSharedValue(-1.2)
  useEffect(() => {
    cancelAnimation(sheen)
    sheen.value = -1.2
    if (!ready || reduced || secondary) return
    sheen.value = withDelay(200, withTiming(1.2, { duration: 900, easing: Easing.out(Easing.ease) }))
  }, [ready, reduced, sheen, secondary])

  const sheenStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sheen.value * width }] }))

  if (hidden) return null
  return (
    <View style={styles.actionRow}>
      <Press
        onPress={() => onPress?.()}
        disabled={!ready}
        feedback="light"
        pressedScale={0.985}
        accessibilityLabel={label}
        accessibilityState={{ disabled: !ready }}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
        accessibilityElementsHidden={hidden}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.actionPress}
      >
        <View style={[styles.action, ready && !secondary ? setGlass : styles.neutral]}>
          <View style={styles.actionClip} pointerEvents="none">
            <Animated.View style={[styles.sheen, { width }, sheenStyle]} />
          </View>
          <Tick value={label} style={styles.actionLabel}>
            <T size={17} w="semibold" c={ink} numberOfLines={1} adjustsFontSizeToFit>
              {label}
            </T>
          </Tick>
          {arrow ? <ArrowRight size={19} color={ink} strokeWidth={2.2} /> : null}
        </View>
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", minHeight: 56, gap: 9 },
  identity: { flex: 1 },
  word: { fontSize: 21, lineHeight: 28, letterSpacing: -1.25, color: "#f6f8fa" },
  logo: { width: 34, height: 34, borderWidth: 1, borderColor: white(0.12), borderRadius: 10, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  art: { width: "130%", height: "130%" },
  back: { ...glassControl("#84919e"), height: 38, width: 38, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  close: { flexDirection: "row", gap: 4, alignItems: "center", minHeight: 36, paddingHorizontal: 8 },
  counter: { borderLeftWidth: 1, borderLeftColor: white(0.14), paddingLeft: 13 },
  progress: { flexDirection: "row", gap: 4, marginTop: 6, marginBottom: 4 },
  segment: { flex: 1, height: 4, borderRadius: 4 },
  segmentTrack: { flex: 1, overflow: "hidden", borderRadius: 4, backgroundColor: white(0.115) },
  segmentFill: { flex: 1, borderRadius: 4, transformOrigin: "left" },
  actionRow: { paddingTop: 9, paddingBottom: 4 },
  actionPress: { borderRadius: 30 },
  actionLabel: { flexShrink: 1 },
  action: {
    minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 10, borderRadius: 30, paddingHorizontal: 20, borderWidth: 1,
  },
  neutral: glassControl("#929ea9"),
  actionClip: { ...absoluteFill, overflow: "hidden", borderRadius: 30 },
  sheen: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    backgroundImage: "linear-gradient(105deg, transparent 38%, rgba(255, 255, 255, 0.07) 50%, transparent 62%)",
  },
})
