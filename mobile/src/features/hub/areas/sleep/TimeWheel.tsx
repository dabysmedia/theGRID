/**
 * Bedtime and wake time entry for the Log sleep sheet: two fields that read
 * like the web dialog's time inputs, and a wheel (hour, minute, AM / PM) that
 * grows under them for the one being set. Stands in for the browser's time
 * picker in SleepLogFields.tsx; values are "HH:mm" strings, as on the web.
 */
import { format } from "date-fns"
import { Clock } from "lucide-react-native"
import { memo, useEffect, useRef, useState, type ComponentRef } from "react"
import {
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"

import { ColorLayer, twEase } from "~/features/hub/areas/grade/parts"
import { colors, fg, mutedFg, px, radius, rem, sp, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

const ROW = rem(2)
const VISIBLE = 5
const HOURS = ["12", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"]
const MINUTES = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0"))
const MERIDIEMS = ["AM", "PM"]
/** The field being set takes its colour like the web input's focus: `transition-colors`. */
const FIELD_FADE = { duration: 150, easing: twEase }

type TimeField = "bedtime" | "wake"

function parseTime(value: string): { hour: number; minute: number } {
  const [hour, minute] = value.split(":").map(Number)
  return { hour: Number.isFinite(hour) ? hour : 0, minute: Number.isFinite(minute) ? minute : 0 }
}

const toTime = (hour: number, minute: number) => `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`

/** "22:30" → "10:30 PM", the way the web's time input shows it. */
export function formatTimeValue(value: string): string {
  const { hour, minute } = parseTime(value)
  return format(new Date(2000, 0, 1, hour, minute), "hh:mm a")
}

export function SleepTimeFields({
  bedtime,
  wakeTime,
  onBedtimeChange,
  onWakeTimeChange,
  color,
}: {
  bedtime: string
  wakeTime: string
  onBedtimeChange: (value: string) => void
  onWakeTimeChange: (value: string) => void
  color: string
}) {
  const [open, setOpen] = useState(false)
  // Which field the wheel is set to; kept while it folds away so it does not change mid-motion.
  const [field, setField] = useState<TimeField>("bedtime")

  const toggle = (next: TimeField) => {
    if (open && field === next) {
      setOpen(false)
      return
    }
    setField(next)
    setOpen(true)
  }

  return (
    <View>
      <View style={styles.fields}>
        <TimeFieldButton
          label="Bedtime"
          value={bedtime}
          active={open && field === "bedtime"}
          color={color}
          onPress={() => toggle("bedtime")}
        />
        <TimeFieldButton
          label="Wake time"
          value={wakeTime}
          active={open && field === "wake"}
          color={color}
          onPress={() => toggle("wake")}
        />
      </View>

      <Collapse open={open} lazy duration={320}>
        <View style={styles.panelWrap}>
          <View style={styles.panel}>
            <View style={styles.panelHeader}>
              {/* Switching fields cross-fades the heading and the wheel instead of swapping them outright. */}
              <Swap swapKey={field}>
                <T v="hudMicro">{field === "bedtime" ? "Set bedtime" : "Set wake time"}</T>
              </Swap>
              <Press onPress={() => setOpen(false)} hitSlop={12} accessibilityLabel="Done setting the time">
                <T size={px(12)} w="semibold" c={colors.foreground}>
                  Done
                </T>
              </Press>
            </View>
            <Swap swapKey={field}>
              <TimeWheel
                key={field}
                value={field === "bedtime" ? bedtime : wakeTime}
                onChange={field === "bedtime" ? onBedtimeChange : onWakeTimeChange}
                color={color}
              />
            </Swap>
          </View>
        </View>
      </Collapse>
    </View>
  )
}

export function TimeFieldButton({
  label,
  value,
  active,
  color,
  onPress,
}: {
  label: string
  value: string
  active: boolean
  color: string
  onPress: () => void
}) {
  const shown = formatTimeValue(value)
  const reduced = useMotionReduced()
  const lit = useSharedValue(active ? 1 : 0)
  useEffect(() => {
    lit.value = reduced ? (active ? 1 : 0) : withTiming(active ? 1 : 0, FIELD_FADE)
  }, [active, reduced, lit])
  const restIcon = useAnimatedStyle(() => ({ opacity: 1 - lit.value }))
  const litIcon = useAnimatedStyle(() => ({ opacity: lit.value }))
  return (
    <View style={styles.field}>
      <T v="hudLabelSoft">{label}</T>
      <Press
        onPress={onPress}
        accessibilityLabel={`${label}, ${shown}`}
        accessibilityHint="Opens the time wheel"
        accessibilityState={{ expanded: active }}
        style={styles.input}
      >
        <ColorLayer
          bg={active ? wash(color, 9) : white(0.04)}
          border={active ? wash(color, 55) : white(0.1)}
          duration={FIELD_FADE.duration}
          style={styles.inputFace}
        />
        <T v="base" w="medium" tabular style={styles.inputText}>
          {shown}
        </T>
        <View style={styles.clock}>
          <Animated.View style={[styles.clockIcon, restIcon]}>
            <Clock size={sp(4.5)} color={mutedFg(0.6)} strokeWidth={2} />
          </Animated.View>
          <Animated.View style={[styles.clockIcon, litIcon]}>
            <Clock size={sp(4.5)} color={color} strokeWidth={2} />
          </Animated.View>
        </View>
      </Press>
    </View>
  )
}

/** Hour, minute and AM / PM wheels for one "HH:mm" value. */
export function TimeWheel({ value, onChange, color }: { value: string; onChange: (value: string) => void; color: string }) {
  // The wheels own the value while they are up: they start from it, then report every change.
  const [initial] = useState(() => {
    const { hour, minute } = parseTime(value)
    return { hour12: hour % 12, minute, pm: hour >= 12 }
  })
  const current = useRef(initial)

  const update = (patch: Partial<typeof initial>) => {
    const next = { ...current.current, ...patch }
    current.current = next
    onChange(toTime(next.hour12 + (next.pm ? 12 : 0), next.minute))
  }

  return (
    <View style={styles.wheels}>
      <View
        style={[styles.band, { backgroundColor: wash(color, 12), borderColor: wash(color, 30) }]}
        pointerEvents="none"
      />
      <Wheel
        label="Hour"
        items={HOURS}
        index={initial.hour12}
        onIndexChange={(hour12) => update({ hour12 })}
        cycles={5}
        width={rem(3.5)}
      />
      <T v="lg" w="semibold" c={fg(0.7)} style={styles.colon}>
        :
      </T>
      <Wheel
        label="Minute"
        items={MINUTES}
        index={initial.minute}
        onIndexChange={(minute) => update({ minute })}
        cycles={3}
        width={rem(3.5)}
      />
      <Wheel
        label="AM or PM"
        items={MERIDIEMS}
        index={initial.pm ? 1 : 0}
        onIndexChange={(index) => update({ pm: index === 1 })}
        cycles={1}
        width={rem(4)}
      />
    </View>
  )
}

/**
 * One snapping column. With `cycles` above 1 the list repeats and the wheel
 * quietly returns to its middle copy whenever it comes to rest, so it turns
 * without an end.
 */
function Wheel({
  label,
  items,
  index,
  onIndexChange,
  cycles,
  width,
}: {
  label: string
  items: string[]
  index: number
  onIndexChange: (index: number) => void
  cycles: number
  width: number
}) {
  const count = items.length
  const rows = count * cycles
  const base = Math.floor(cycles / 2) * count
  const ref = useRef<ComponentRef<typeof ScrollView>>(null)
  const [row, setRow] = useState(base + index)
  const live = useRef({ row: base + index, dragging: false, timer: null as ReturnType<typeof setTimeout> | null })

  useEffect(() => {
    const state = live.current
    // `contentOffset` places the wheel on iOS; this does it everywhere else.
    ref.current?.scrollTo({ y: state.row * ROW, animated: false })
    return () => {
      if (state.timer) clearTimeout(state.timer)
    }
  }, [])

  const settle = () => {
    const state = live.current
    if (state.dragging) return
    const target = base + (state.row % count)
    if (target !== state.row) {
      state.row = target
      setRow(target)
      ref.current?.scrollTo({ y: target * ROW, animated: false })
    } else if (Platform.OS === "web") {
      // Browsers have no snap interval: come to rest on the row.
      ref.current?.scrollTo({ y: target * ROW, animated: true })
    }
  }

  const settleSoon = () => {
    const state = live.current
    if (state.timer) clearTimeout(state.timer)
    state.timer = setTimeout(settle, 140)
  }

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const state = live.current
    const next = Math.max(0, Math.min(rows - 1, Math.round(event.nativeEvent.contentOffset.y / ROW)))
    if (next !== state.row) {
      state.row = next
      setRow(next)
      haptic("select")
      onIndexChange(next % count)
    }
    settleSoon()
  }

  const step = (by: number) => {
    const next = Math.max(0, Math.min(rows - 1, live.current.row + by))
    ref.current?.scrollTo({ y: next * ROW, animated: true })
  }

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "increment") step(1)
    if (event.nativeEvent.actionName === "decrement") step(-1)
  }

  return (
    <View
      style={{ width, height: ROW * VISIBLE }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: items[row % count] }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={onAccessibilityAction}
    >
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        snapToInterval={ROW}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentOffset={{ x: 0, y: (base + index) * ROW }}
        contentContainerStyle={styles.wheelContent}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          live.current.dragging = true
        }}
        onScrollEndDrag={() => {
          live.current.dragging = false
          settleSoon()
        }}
        onMomentumScrollEnd={settle}
      >
        {Array.from({ length: rows }, (_, i) => (
          <WheelRow key={i} label={items[i % count]} distance={Math.min(3, Math.abs(i - row))} />
        ))}
      </ScrollView>
    </View>
  )
}

const ROW_TONE = [colors.foreground, mutedFg(0.8), mutedFg(0.45), mutedFg(0.22)]

/** Memoized: as the wheel turns only the rows near the centre change. */
const WheelRow = memo(function WheelRow({ label, distance }: { label: string; distance: number }) {
  return (
    <View style={styles.row}>
      <T v="lg" w={distance === 0 ? "semibold" : "medium"} c={ROW_TONE[distance]} tabular>
        {label}
      </T>
    </View>
  )
})

const styles = StyleSheet.create({
  fields: { flexDirection: "row", gap: sp(3) },
  field: { flex: 1, minWidth: 0, gap: sp(1.5) },
  input: {
    minHeight: sp(12),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    paddingHorizontal: sp(3.5),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: "transparent",
  },
  inputFace: { top: -1, left: -1, right: -1, bottom: -1, borderRadius: rem(0.75), borderWidth: 1 },
  inputText: { letterSpacing: rem(1) * 0.025 },
  clock: { width: sp(4.5), height: sp(4.5) },
  clockIcon: { ...absoluteFill },
  panelWrap: { paddingTop: sp(3) },
  panel: {
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
    paddingBottom: sp(2),
  },
  panelHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: sp(1) },
  wheels: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1) },
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    top: ROW * ((VISIBLE - 1) / 2),
    height: ROW,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  colon: { marginBottom: sp(0.5) },
  wheelContent: { paddingVertical: ROW * ((VISIBLE - 1) / 2) },
  row: { height: ROW, alignItems: "center", justifyContent: "center" },
})
