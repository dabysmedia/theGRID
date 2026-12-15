/**
 * A horizontal ruler you scroll under a fixed needle, the way a scale reads.
 * Port of src/components/onboarding/RulerPicker.tsx.
 *
 * A native ScrollView does the momentum and snaps to each tick. The web draws
 * the ticks as one CSS background; here one strip of ticks, a little wider than
 * the ruler, rides along with the scroll and hops back by exactly one major
 * period whenever it has slid a whole period, so a weight ruler of 9,500 ticks
 * is still a few dozen views. Labels near the needle are real text in the
 * scrolled content.
 */
import MaskedViewClass from "@react-native-masked-view/masked-view"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactElement } from "react"
import { Platform, StyleSheet, View, type LayoutChangeEvent, type ViewProps } from "react-native"
import Animated, {
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated"

import { hapticTick, useArea } from "~/features/onboarding/parts"
import { mutedFg, px, rem } from "~/theme"
import { T } from "~/ui/Text"

const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>

type RulerPickerProps = {
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  /** Value of one tick. */
  step: number
  /** Points between ticks. */
  tickPx?: number
  /** A tall tick every this many ticks. */
  majorEvery: number
  /** A medium tick every this many ticks. Defaults to none. */
  midEvery?: number
  /** A label every this many ticks. Defaults to `majorEvery`. */
  labelEvery?: number
  formatLabel?: (value: number) => string
  /** Accessible name, e.g. "Weight". */
  label: string
  /** Spoken value, e.g. "183.4 pounds". */
  valueText?: string
}

/** Labels are only rendered this far either side of the needle. */
const LABEL_WINDOW = 520
const HEIGHT = rem(4.25)
const LABEL_BOX = 44

/** Tick colours: oklch(0.75 0.015 250 / 70%) and oklch(0.6 0.02 250 / 55%, 30%). */
const MAJOR = "rgba(174, 181, 191, 0.7)"
const MID = "rgba(124, 133, 145, 0.55)"
const MINOR = "rgba(124, 133, 145, 0.3)"

function decimalsOf(step: number): number {
  const text = String(step)
  const dot = text.indexOf(".")
  return dot < 0 ? 0 : text.length - dot - 1
}

export function RulerPicker({
  value,
  onChange,
  min,
  max,
  step,
  tickPx = 9,
  majorEvery,
  midEvery,
  labelEvery = majorEvery,
  formatLabel = String,
  label,
  valueText,
}: RulerPickerProps) {
  const { color } = useArea()
  const [width, setWidth] = useState(0)
  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const count = Math.round((max - min) / step)
  const decimals = decimalsOf(step)
  const toIndex = (v: number) => Math.max(0, Math.min(count, Math.round((v - min) / step)))
  const toValue = (index: number) => Number((min + index * step).toFixed(decimals))
  const currentIndex = toIndex(value)

  /** Index the needle currently reports, so our own scrolling never echoes back. */
  const indexRef = useRef(currentIndex)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  const pad = width / 2
  const period = tickPx * majorEvery
  const scrollX = useSharedValue(currentIndex * tickPx)
  const lastIndex = useSharedValue(currentIndex)

  const report = (index: number) => {
    if (index === indexRef.current) return
    indexRef.current = index
    hapticTick()
    onChangeRef.current(Number((min + index * step).toFixed(decimals)))
  }

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x
      const index = Math.max(0, Math.min(count, Math.round(event.contentOffset.x / tickPx)))
      if (index !== lastIndex.value) {
        lastIndex.value = index
        runOnJS(report)(index)
      }
    },
  })

  // A value set from outside (typed in, or a different default) moves the ruler.
  useLayoutEffect(() => {
    if (width <= 0) return
    const index = toIndex(value)
    if (index === indexRef.current && Math.abs(scrollX.value - index * tickPx) < tickPx) return
    indexRef.current = index
    lastIndex.value = index
    scrollRef.current?.scrollTo({ x: index * tickPx, animated: false })
    // toIndex only reads props that are deps already.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, width, tickPx, min, max, step])

  // The tick strip: from a whole period before what is in view to a period past it.
  const stripTicks = width > 0 ? Math.ceil(width / tickPx) + majorEvery * 3 : 0
  const strip = useAnimatedStyle(() => {
    // In the span's own coordinates the ruler shows from scrollX - pad to scrollX + pad.
    const first = Math.floor((scrollX.value - pad) / period) - 1
    return { transform: [{ translateX: first * period }] }
  })

  const labels = useMemo(() => {
    const reach = Math.ceil(LABEL_WINDOW / tickPx / labelEvery) * labelEvery
    const first = Math.max(0, Math.ceil((currentIndex - reach) / labelEvery) * labelEvery)
    const last = Math.min(count, currentIndex + reach)
    const out: { index: number; text: string }[] = []
    for (let index = first; index <= last; index += labelEvery) out.push({ index, text: formatLabel(toValue(index)) })
    return out
    // toValue only reads props that are deps already.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, currentIndex, formatLabel, labelEvery, tickPx, min, step])

  const stepBy = (ticks: number) => {
    const index = Math.max(0, Math.min(count, indexRef.current + ticks))
    if (index === indexRef.current) return
    indexRef.current = index
    lastIndex.value = index
    scrollRef.current?.scrollTo({ x: index * tickPx, animated: true })
    onChangeRef.current(toValue(index))
  }

  const ruler =
    width > 0 ? (
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={tickPx}
        decelerationRate="normal"
        contentOffset={{ x: currentIndex * tickPx, y: 0 }}
        onContentSizeChange={() => scrollRef.current?.scrollTo({ x: indexRef.current * tickPx, animated: false })}
        overScrollMode="never"
        bounces={false}
        style={StyleSheet.absoluteFill}
        contentContainerStyle={{ width: count * tickPx + width, height: HEIGHT }}
      >
        <View style={[styles.span, { left: pad, width: count * tickPx + 1 }]} pointerEvents="none">
          <Animated.View style={[styles.strip, strip]}>
            {Array.from({ length: stripTicks }, (_, j) => {
              const major = j % majorEvery === 0
              const mid = !major && midEvery != null && j % midEvery === 0
              return (
                <View
                  key={j}
                  style={[
                    styles.tick,
                    {
                      left: j * tickPx - (major ? 0.75 : 0.5),
                      width: major ? 1.5 : 1,
                      height: major ? rem(1.4) : mid ? rem(0.95) : rem(0.55),
                      backgroundColor: major ? MAJOR : mid ? MID : MINOR,
                    },
                  ]}
                />
              )
            })}
          </Animated.View>
        </View>
        {/* Labels sit outside the span's clip, so the first and last are not cut in half. */}
        <View style={[styles.labels, { left: pad }]} pointerEvents="none">
          {labels.map(({ index, text }) => (
            <T key={index} size={px(10)} w="medium" tabular c={mutedFg(0.75)} style={[styles.label, { left: index * tickPx - LABEL_BOX / 2 }]}>
              {text}
            </T>
          ))}
        </View>
      </Animated.ScrollView>
    ) : null

  return (
    <View
      style={styles.ruler}
      onLayout={(event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width))}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value, text: valueText }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "increment") stepBy(1)
        if (event.nativeEvent.actionName === "decrement") stepBy(-1)
      }}
    >
      {Platform.OS === "web" ? (
        ruler
      ) : (
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["transparent", "#000", "#000", "transparent"]}
              locations={[0, 0.22, 0.78, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          {ruler}
        </MaskedView>
      )}
      <View pointerEvents="none" style={[styles.needle, { backgroundColor: color, boxShadow: `0 0 10px ${color}b3` }]}>
        <View style={[styles.cap, { borderTopColor: color }]} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  ruler: { height: HEIGHT, overflow: "hidden" },
  span: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  strip: { position: "absolute", top: 0, bottom: 0, left: 0, width: 0 },
  labels: { position: "absolute", top: 0, bottom: 0, width: 0 },
  tick: { position: "absolute", bottom: 0 },
  label: { position: "absolute", top: rem(0.35), width: LABEL_BOX, textAlign: "center", letterSpacing: px(10) * 0.06 },
  needle: { position: "absolute", left: "50%", top: rem(0.15), bottom: 0, width: 2, marginLeft: -1, borderRadius: 2 },
  cap: {
    position: "absolute",
    top: -1,
    left: -3,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderTopWidth: 5,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
})
