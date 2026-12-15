/**
 * The hub's areas as a list to pick and arrange: a switch on each to keep it
 * on the hub, and a drag to move it. Hold a row (or grab its handle) to pick it
 * up; the rows around it make room as it passes, and it settles into its slot
 * when let go. Used by the layout screen; setup asks the same question with it.
 */
import { GripVertical } from "lucide-react-native"
import { useEffect, useRef } from "react"
import { StyleSheet, View } from "react-native"
import { GestureDetector, usePanGesture } from "react-native-gesture-handler"
import Animated, {
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated"

import { HUB_AREA_META, type HubArea } from "~/features/hub/layout/hubLayout"
import { Toggle } from "~/features/settings/parts"
import { colors, mutedFg, radius, sp, white, wash } from "~/theme"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"
import { timing, useMotionReduced } from "~/ui/motion"

const ROW = sp(16)
const GAP = sp(2)
const STEP = ROW + GAP

/** Move one key from `from` to `to`, shifting the ones between. */
function moved<K>(list: K[], from: number, to: number): K[] {
  "worklet"
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function AreaPicker({
  order,
  hidden,
  onReorder,
  onToggle,
}: {
  /** The areas to list, in order. */
  order: HubArea[]
  hidden: HubArea[]
  onReorder: (order: HubArea[]) => void
  onToggle: (area: HubArea, shown: boolean) => void
}) {
  // The order lives on the UI thread while a row is dragged; the list adopts
  // the saved order whenever it changes from outside.
  const live = useSharedValue<HubArea[]>(order)
  const key = order.join(",")
  const lastKey = useRef(key)
  useEffect(() => {
    if (lastKey.current === key) return
    lastKey.current = key
    live.value = order
  }, [key, order, live])
  const dragging = useSharedValue<HubArea | null>(null)

  const commit = (next: HubArea[]) => {
    lastKey.current = next.join(",")
    onReorder(next)
  }

  return (
    <View style={{ height: order.length * STEP - GAP }} accessibilityRole="list">
      {order.map((area) => (
        <AreaRow
          key={area}
          area={area}
          count={order.length}
          live={live}
          dragging={dragging}
          shown={!hidden.includes(area)}
          onToggle={onToggle}
          onCommit={commit}
        />
      ))}
    </View>
  )
}

function AreaRow({
  area,
  count,
  live,
  dragging,
  shown,
  onToggle,
  onCommit,
}: {
  area: HubArea
  count: number
  live: SharedValue<HubArea[]>
  dragging: SharedValue<HubArea | null>
  shown: boolean
  onToggle: (area: HubArea, shown: boolean) => void
  onCommit: (order: HubArea[]) => void
}) {
  const meta = HUB_AREA_META[area]
  const Icon = meta.icon
  const reduced = useMotionReduced()
  const slot = useDerivedValue(() => live.value.indexOf(area))
  const y = useSharedValue(slot.value * STEP)
  const start = useSharedValue(0)
  const lifted = useSharedValue(0)
  const active = useDerivedValue(() => dragging.value === area)

  // Not being dragged: glide to the slot whenever it changes.
  useAnimatedReaction(
    () => slot.value,
    (next, previous) => {
      if (active.value || next === previous) return
      y.value = reduced || previous == null ? next * STEP : withTiming(next * STEP, timing.base)
    },
    [reduced],
  )

  const lift = () => {
    "worklet"
    dragging.value = area
    start.value = y.value
    lifted.value = reduced ? 1 : withTiming(1, timing.fast)
    runOnJS(haptic)("light")
  }
  const follow = (translationY: number) => {
    "worklet"
    if (!active.value) return
    const top = Math.max(0, Math.min((count - 1) * STEP, start.value + translationY))
    y.value = top
    const target = Math.round(top / STEP)
    const from = live.value.indexOf(area)
    if (target !== from) {
      live.value = moved(live.value, from, target)
      runOnJS(haptic)("select")
    }
  }
  const drop = () => {
    "worklet"
    if (!active.value) return
    dragging.value = null
    const target = live.value.indexOf(area) * STEP
    y.value = reduced ? target : withTiming(target, timing.base)
    lifted.value = reduced ? 0 : withTiming(0, timing.base)
    runOnJS(onCommit)(live.value)
  }

  // Hold anywhere on the row to pick it up, so a plain swipe still scrolls the screen…
  const hold = usePanGesture({
    activateAfterLongPress: 220,
    onActivate: () => {
      "worklet"
      lift()
    },
    onUpdate: (event) => {
      "worklet"
      follow(event.translationY)
    },
    onFinalize: () => {
      "worklet"
      drop()
    },
  })
  // …or take the handle, which moves at once.
  const handle = usePanGesture({
    minDistance: 2,
    onActivate: () => {
      "worklet"
      lift()
    },
    onUpdate: (event) => {
      "worklet"
      follow(event.translationY)
    },
    onFinalize: () => {
      "worklet"
      drop()
    },
  })

  const rowStyle = useAnimatedStyle(() => ({
    zIndex: active.value ? 10 : 0,
    transform: [{ translateY: y.value }, { scale: 1 + lifted.value * 0.025 }],
    shadowOpacity: lifted.value * 0.45,
  }))
  // Picked up, the row takes on its area's colour.
  const border = [white(0.08), wash(meta.color, 50)]
  const fill = [white(0.03), wash(meta.color, 11)]
  const plateStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(lifted.value, [0, 1], border),
    backgroundColor: interpolateColor(lifted.value, [0, 1], fill),
  }))

  return (
    <Animated.View style={[styles.row, rowStyle]} accessibilityLabel={`${meta.title}, ${shown ? "on the hub" : "hidden"}`}>
      <GestureDetector gesture={hold}>
        <Animated.View style={[styles.plate, plateStyle]}>
          <GestureDetector gesture={handle}>
            <View style={styles.handle} hitSlop={8} accessibilityLabel={`Move ${meta.title}`}>
              <GripVertical size={sp(4.5)} color={mutedFg(0.6)} strokeWidth={2} />
            </View>
          </GestureDetector>
          <View style={[styles.tile, { borderColor: wash(meta.color, 28), backgroundColor: wash(meta.color, 10) }, !shown && styles.dim]}>
            <Icon size={sp(4.5)} color={meta.color} strokeWidth={2} />
          </View>
          <View style={[styles.text, !shown && styles.dim]}>
            <T v="sm" w="semibold" numberOfLines={1}>
              {meta.title}
            </T>
            <T v="xs" c={colors.mutedForeground} numberOfLines={1}>
              {shown ? meta.caption : "Hidden from your hub"}
            </T>
          </View>
          <Toggle value={shown} onValueChange={(next) => onToggle(area, next)} label={`Show ${meta.title} on the hub`} />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  row: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: ROW,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 18,
  },
  plate: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingLeft: sp(1),
    paddingRight: sp(3),
    borderRadius: radius["2xl"],
    borderWidth: 1,
  },
  handle: { width: sp(8), alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  tile: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.xl,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, minWidth: 0, gap: sp(0.5) },
  dim: { opacity: 0.45 },
})
