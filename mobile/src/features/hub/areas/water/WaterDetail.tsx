/**
 * Water, grown out of its feed section: the day's intake as a staircase with
 * one-tap drinks under it, then (More) the week against the goal and the
 * numbers behind it. Port of `WaterDetail` in HubWaterCardioDetails.tsx.
 *
 * The staircase wipes in with the area (the web's `.feed-wipe-x`). On the
 * phone a drink logged or undone no longer jumps it: the new step rises out of
 * the line's end (an undone one sinks back into it) and the dots ride along.
 *
 * Drag across the staircase (or rest a finger on it, then drag) to read each
 * drink: when, how much, and the total by then, over the finger, with a tick
 * at each drink. It runs on the UI thread (ui/scrub); a plain tap still opens
 * and closes the card.
 *
 * The full view ends with the day's drinks, newest first: the amount, a bar
 * for its size against the day's biggest, the time, and a bin to take back one
 * logged by accident (the bin, then "Remove"). The row folds away, then the
 * area reloads and the totals follow.
 */
import { format } from "date-fns"
import { LinearGradient as Gradient } from "expo-linear-gradient"
import { Plus } from "lucide-react-native"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { GestureDetector } from "react-native-gesture-handler"
import Animated, {
  LayoutAnimationConfig,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg"

import { parseLocalDate } from "@/lib/utils"
import { WATER_LOG_PRESETS } from "@/lib/water"

import { formatOunces, type WaterEntry, type WaterHistoryDay } from "~/features/hub/areas/water/data"
import { useGlide } from "~/features/hub/areas/water/motion"
import { WATER_TONE } from "~/features/hub/areas/water/palette"
import { WeekBars } from "~/features/hub/areas/water/WeekBars"
import { FeedDetailCard, FeedMore, type FeedMoreState } from "~/features/hub/feed/Feed"
import { DetailHeading, GoalLine, GrowX, MiniStat, Rise, Strong, hourLabel, useGrow } from "~/features/hub/feed/marks"
import { RemoveEntryButton, useRemovedIds } from "~/features/hub/RemoveEntryButton"
import { alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { enter, exit, timing, useMotionReduced } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { ScrubDot, ScrubLine, ScrubReadout, useScrub, useScrubIndex, useScrubTicks } from "~/ui/scrub"
import { T } from "~/ui/Text"

const WATER_COLOR = WATER_TONE.color
const DAY_MS = 24 * 60 * 60 * 1000
const PLOT_HEIGHT = sp(20)
/** The plot's top margin, where a finger's reading rides over it. */
const READOUT_ROOM = sp(5)
const READOUT_WIDTH = sp(50)
const SCRUB_DOT = sp(2.5)
/** Room around the plot so a dot on its edge is not cut by the wipe. */
const BLEED = 12
const DOT = sp(1.5)

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** One drink on the staircase: where it lands and the level before and after it, in points. */
type Step = { x: number; before: number; after: number }

/** Steps flattened for the UI thread: [x, before, after, …, end]. */
function flatten(steps: Step[], end: number): number[] {
  return [...steps.flatMap((step) => [step.x, step.before, step.after]), end]
}

/**
 * The staircase between two shapes `k` of the way along: flat until each
 * drink, then up by its size, then flat to the end. `close` returns the area under it.
 */
function staircase(from: number[], to: number[], k: number, close: boolean): string {
  "worklet"
  const n = (to.length - 1) / 3
  let d = `M0,${PLOT_HEIGHT}`
  let level = PLOT_HEIGHT
  for (let i = 0; i < n; i++) {
    const x = from[i * 3] + (to[i * 3] - from[i * 3]) * k
    const before = from[i * 3 + 1] + (to[i * 3 + 1] - from[i * 3 + 1]) * k
    level = from[i * 3 + 2] + (to[i * 3 + 2] - from[i * 3 + 2]) * k
    d += ` L${x.toFixed(2)},${before.toFixed(2)} L${x.toFixed(2)},${level.toFixed(2)}`
  }
  const end = from[n * 3] + (to[n * 3] - from[n * 3]) * k
  d += ` L${end.toFixed(2)},${level.toFixed(2)}`
  return close ? `${d} L${end.toFixed(2)},${PLOT_HEIGHT} Z` : d
}

/** "1:00p", as the web's `clock`. */
const clock = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : format(date, "h:mmaaaaa")
}

/** The current minute, so today's line keeps running up to now. */
function useCurrentMinute(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function WaterDetail({
  entries,
  totalOz,
  goalOz,
  history,
  date,
  isToday,
  onAdd,
  more,
  onRemoveDrink,
}: {
  /** Newest first. */
  entries: WaterEntry[]
  totalOz: number
  goalOz: number
  /** Last seven days, oldest first; null until loaded. */
  history: WaterHistoryDay[] | null
  /** Viewed day, yyyy-MM-dd. */
  date: string
  isToday: boolean
  onAdd: (amountOz: number) => void
  /** The full view, opened from the More toggle in the water header. */
  more: FeedMoreState
  /** Deletes a drink logged by accident; resolves true once it is gone. */
  onRemoveDrink?: (id: string) => Promise<boolean>
}) {
  const gradientId = "waterArea" + useId().replace(/[^a-zA-Z0-9]/g, "")
  // Removed drinks fold away at once; the reload that follows drops them for good.
  const { removed, markRemoved } = useRemovedIds()
  const largestDrink = Math.max(...entries.map((entry) => entry.amountOz), 1)
  const [width, setWidth] = useState(0)
  const now = useCurrentMinute()
  const dayStart = parseLocalDate(date).getTime()
  // Fraction of the day each drink landed at (logs entered later clamp to the day).
  const drinks = entries
    .map((entry) => ({
      ...entry,
      at: Math.min(1, Math.max(0, (new Date(entry.createdAt).getTime() - dayStart) / DAY_MS)),
    }))
    .filter((entry) => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at)
  // Today's line runs up to the current minute; a past day's runs to midnight.
  const nowAt = !isToday ? 1 : Math.min(1, Math.max(0, (now - dayStart) / DAY_MS))
  const end = Math.max(nowAt, drinks.at(-1)?.at ?? 0)
  const ceiling = Math.max(goalOz * 1.15, totalOz, 1)
  const y = (value: number) => PLOT_HEIGHT - (value / ceiling) * PLOT_HEIGHT
  const x = (at: number) => at * width

  // A staircase: flat until each drink, then up by its size.
  const steps: Step[] = []
  let running = 0
  for (const drink of drinks) {
    const before = y(running)
    running += drink.amountOz
    steps.push({ x: x(drink.at), before, after: y(running) })
  }

  // Scrubbing the staircase: the drink nearest the finger and the total by then.
  const scrub = useScrub(0, width, { enabled: width > 0 && steps.length > 0 })
  const scrubXs = steps.map((step) => step.x)
  const scrubYs = steps.map((step) => step.after)
  let soFar = 0
  const scrubTexts = drinks.map((drink) => {
    soFar += drink.amountOz
    return `${clock(drink.createdAt)}  ·  +${formatOunces(drink.amountOz)} oz  ·  ${formatOunces(soFar)} oz so far`
  })
  const picked = useScrubIndex(scrub, scrubXs)
  useScrubTicks(scrub, picked)
  const scrubText = useDerivedValue(() => (picked.value < 0 ? "" : (scrubTexts[picked.value] ?? "")))

  const remaining = Math.max(0, goalOz - totalOz)
  const days = (history ?? []).map((day) =>
    // Today's bar follows the live total, so a quick add moves it at once.
    day.date === date ? { date: day.date, value: totalOz } : { date: day.date, value: day.totalOz },
  )
  const logged = days.filter((day) => day.value > 0)
  const average = logged.length ? logged.reduce((sum, day) => sum + day.value, 0) / logged.length : 0
  const goalDays = days.filter((day) => day.value >= goalOz).length
  const lastDrink = entries[0]

  return (
    <>
      <FeedDetailCard accent={WATER_COLOR}>
        <DetailHeading title={isToday ? "Today's intake" : "Intake that day"}>
          <Strong>{formatOunces(totalOz)}</Strong> / {formatOunces(goalOz)} oz
        </DetailHeading>

        <GestureDetector gesture={scrub.gesture} touchAction="pan-y" userSelect="none">
          <View
            style={styles.plot}
            onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Water through the day: ${formatOunces(totalOz)} of ${formatOunces(goalOz)} ounces across ${drinks.length} ${drinks.length === 1 ? "drink" : "drinks"}.${drinks.length ? " Drag across to read each drink." : ""}`}
          >
            <GoalLine bottom={`${(goalOz / ceiling) * 100}%`} label="Goal" />
            {width > 0 && (
              <WipeX width={width}>
                <Staircase steps={steps} end={x(end)} width={width} gradientId={gradientId} />
              </WipeX>
            )}
            <View style={styles.baseline} />
            <ScrubLine scrub={scrub} color={white(0.4)} />
            <ScrubDot scrub={scrub} index={picked} xs={scrubXs} ys={scrubYs} size={SCRUB_DOT} style={styles.scrubDot} />
            <View pointerEvents="none" style={styles.readoutRoom}>
              <ScrubReadout scrub={scrub} text={scrubText} width={READOUT_WIDTH} right={width} style={styles.readoutText} />
            </View>
          </View>
        </GestureDetector>
        <View style={styles.hours} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 6, 12, 18, 24].map((hour) => (
            <T key={hour} size={px(9)} c={mutedFg(0.6)} tabular>
              {hourLabel(hour)}
            </T>
          ))}
        </View>

        {/* One tap logs a drink, right from the feed. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.presetScroll}
          contentContainerStyle={styles.presets}
        >
          {WATER_LOG_PRESETS.map((preset) => (
            <Press
              key={preset.id}
              onPress={() => onAdd(preset.amountOz)}
              feedback="light"
              accessibilityLabel={`Log ${preset.amountOz} ounces, ${preset.label}`}
              hitSlop={{ top: 4, bottom: 4 }}
              style={styles.preset}
            >
              <Plus size={sp(3.5)} color={alpha(WATER_TONE.s200, 0.7)} strokeWidth={2} />
              <T size={px(11)} w="semibold" c={alpha(WATER_TONE.s50, 0.9)} tabular>
                {preset.amountOz} oz
              </T>
              <T size={px(10)} c={alpha(WATER_TONE.s100, 0.55)}>
                {preset.label.split(" / ")[0]}
              </T>
            </Press>
          ))}
        </ScrollView>
      </FeedDetailCard>

      {/* Third size: the week and the numbers behind it. */}
      <FeedMore open={more.open} accent={WATER_COLOR}>
        <FeedDetailCard accent={WATER_COLOR}>
          {days.length > 0 && (
            <View>
              <DetailHeading title="Last 7 days">
                <Strong>{goalDays}</Strong> of {days.length} at goal
              </DetailHeading>
              <WeekBars
                days={days}
                goal={goalOz}
                goalLabel={`${formatOunces(goalOz)} oz`}
                color={WATER_COLOR}
                deep={WATER_TONE.deep}
                formatValue={(value) => String(Math.round(value))}
                describe={`Ounces of water on each of the last ${days.length} days against a ${formatOunces(goalOz)} ounce goal`}
              />
            </View>
          )}

          <View style={styles.stats}>
            <MiniStat
              index={0}
              label="To goal"
              value={remaining > 0 ? formatOunces(remaining) : "Met"}
              unit={remaining > 0 ? "oz" : undefined}
              detail={remaining > 0 ? `${Math.round((totalOz / Math.max(goalOz, 1)) * 100)}% there` : "goal hit"}
            />
            <MiniStat
              index={1}
              label="7-day avg"
              value={average > 0 ? String(Math.round(average)) : "—"}
              unit={average > 0 ? "oz" : undefined}
              detail="per day"
            />
            <MiniStat
              index={2}
              label="Drinks"
              value={entries.length}
              detail={lastDrink ? `last ${clock(lastDrink.createdAt)}` : "none yet"}
            />
          </View>

          {/* The day's drinks, newest first, each one removable if it was logged by accident. */}
          {entries.length > 0 && (
            <View style={styles.drinksBlock}>
              <DetailHeading title={isToday ? "Today's drinks" : "Drinks that day"}>
                <Strong>{entries.length}</Strong> {entries.length === 1 ? "drink" : "drinks"}
              </DetailHeading>
              <View style={styles.drinks}>
                {entries.map((entry, index) => (
                  <Rise key={entry.id} index={index} step={0.05} span={0.3}>
                    {/* The gap below each row folds with it, so a removed drink leaves no space behind. */}
                    <Collapse open={!removed.has(entry.id)}>
                      <View style={styles.drinkSlot}>
                        <View style={styles.drink}>
                          <View style={styles.drinkAmount}>
                            <T size={px(13)} w="semibold" c={fg(0.92)} tabular>
                              {formatOunces(entry.amountOz)}
                            </T>
                            <T size={px(10)} w="medium" c={colors.mutedForeground}>
                              oz
                            </T>
                          </View>
                          {/* Each drink's size against the day's biggest. */}
                          <View style={styles.drinkTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                            <GrowX
                              index={index}
                              step={0.05}
                              span={0.3}
                              style={[styles.drinkFill, { width: `${Math.max((entry.amountOz / largestDrink) * 100, 6)}%` }]}
                            >
                              <Gradient
                                colors={[WATER_TONE.deep, WATER_COLOR]}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={absoluteFill}
                              />
                            </GrowX>
                          </View>
                          <T size={px(11)} c={colors.mutedForeground} tabular style={styles.drinkTime}>
                            {clock(entry.createdAt)}
                          </T>
                          {onRemoveDrink && !entry.id.startsWith("pending-") ? (
                            <RemoveEntryButton
                              what={`${formatOunces(entry.amountOz)} ounce drink at ${clock(entry.createdAt)}`}
                              onRemove={async () => {
                                const ok = await onRemoveDrink(entry.id)
                                if (ok) markRemoved(entry.id)
                                return ok
                              }}
                            />
                          ) : onRemoveDrink ? (
                            // Still being saved: nothing to remove yet, but the row keeps its shape.
                            <View style={styles.removeRoom} />
                          ) : null}
                        </View>
                      </View>
                    </Collapse>
                  </Rise>
                ))}
              </View>
            </View>
          )}
        </FeedDetailCard>
      </FeedMore>
    </>
  )
}

/**
 * The day's staircase and a dot on each drink. When the drinks change it
 * morphs from the shape it shows to the new one, matching steps in time order:
 * a step that is new grows out of the old line's end, one that is gone sinks
 * into the new line's end. Lands at once when motion is reduced.
 */
function Staircase({ steps, end, width, gradientId }: { steps: Step[]; end: number; width: number; gradientId: string }) {
  const reduced = useMotionReduced()
  const target = flatten(steps, end)
  const targetKey = target.map((value) => value.toFixed(2)).join(",")
  const from = useSharedValue(target)
  const to = useSharedValue(target)
  const k = useSharedValue(1)
  /** The width the shown shape was laid out for: a new width redraws without morphing. */
  const laidOut = useRef(width)
  /** How many steps the last morph was heading to (any beyond are steps that sank away). */
  const heading = useRef(steps.length)

  useEffect(() => {
    const next = targetKey.split(",").map(Number)
    if (reduced || laidOut.current !== width) {
      laidOut.current = width
      heading.current = (next.length - 1) / 3
      from.value = next
      to.value = next
      k.value = 1
      return
    }
    // What is on screen now, mid-morph or not.
    const a = from.value
    const b = to.value
    const t = Math.min(1, Math.max(0, k.value))
    const shownLength = t >= 1 ? heading.current : (b.length - 1) / 3
    const shown: Step[] = []
    for (let i = 0; i < shownLength; i++) {
      const at = (j: number) => a[i * 3 + j] + (b[i * 3 + j] - a[i * 3 + j]) * t
      shown.push({ x: at(0), before: at(1), after: at(2) })
    }
    const shownEnd = a[a.length - 1] + (b[b.length - 1] - a[a.length - 1]) * t
    const nextSteps: Step[] = []
    for (let i = 0; i < (next.length - 1) / 3; i++) {
      nextSteps.push({ x: next[i * 3], before: next[i * 3 + 1], after: next[i * 3 + 2] })
    }
    const nextEnd = next[next.length - 1]
    // Steps only one side has stand flat at the other side's end, at its final level.
    const count = Math.max(shown.length, nextSteps.length)
    const shownFinal = shown.at(-1)?.after ?? PLOT_HEIGHT
    const nextFinal = nextSteps.at(-1)?.after ?? PLOT_HEIGHT
    const flatAt = (x: number, level: number): Step => ({ x, before: level, after: level })
    const start = Array.from({ length: count }, (_, i) => shown[i] ?? flatAt(shownEnd, shownFinal))
    const goal = Array.from({ length: count }, (_, i) => nextSteps[i] ?? flatAt(nextEnd, nextFinal))
    heading.current = nextSteps.length
    from.value = flatten(start, shownEnd)
    to.value = flatten(goal, nextEnd)
    k.value = 0
    k.value = withTiming(1, timing.settle)
  }, [targetKey, width, reduced, from, to, k])

  const lineProps = useAnimatedProps(() => ({ d: staircase(from.value, to.value, k.value, false) }))
  const areaProps = useAnimatedProps(() => ({ d: staircase(from.value, to.value, k.value, true) }))

  // Dots mounted after the first draw belong to a new drink: they rise with its step.
  const [drawn, setDrawn] = useState(false)
  useEffect(() => setDrawn(true), [])

  return (
    <>
      <Svg width={width} height={PLOT_HEIGHT} style={styles.chart}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={WATER_COLOR} stopOpacity={0.32} />
            <Stop offset="1" stopColor={WATER_COLOR} stopOpacity={0.02} />
          </LinearGradient>
        </Defs>
        <AnimatedPath fill={`url(#${gradientId})`} animatedProps={areaProps} />
        <AnimatedPath fill="none" stroke={WATER_COLOR} strokeWidth={1.75} strokeLinejoin="round" animatedProps={lineProps} />
      </Svg>
      <LayoutAnimationConfig skipEntering>
        {/* Keyed by place in the day: a drink saved by the server keeps its dot, and the dots glide with the morph. */}
        {steps.map((step, index) => (
          <Dot key={index} step={step} rise={drawn} />
        ))}
      </LayoutAnimationConfig>
    </>
  )
}

/** A drink's dot: glides wherever its step goes; a new drink's rises from the level before it. */
function Dot({ step, rise }: { step: Step; rise: boolean }) {
  const [startTop] = useState(() => (rise ? step.before : step.after))
  const left = useGlide(step.x)
  const top = useGlide(step.after, timing.settle, startTop)
  const animated = useAnimatedStyle(() => ({ left: BLEED + left.value - DOT / 2, top: BLEED + top.value - DOT / 2 }))
  return <Animated.View entering={enter.fade} exiting={exit.fade} style={[styles.dot, animated]} />
}

/** Uncovers its content from the left as the area arrives (the web's `.feed-wipe-x`). */
function WipeX({ width, children }: { width: number; children: ReactNode }) {
  const g = useGrow()
  const animated = useAnimatedStyle(() => ({ width: g.value * (width + BLEED * 2) }))
  return (
    <Animated.View style={[styles.wipe, animated]} pointerEvents="none">
      <View style={{ width: width + BLEED * 2, height: PLOT_HEIGHT + BLEED * 2 }}>{children}</View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: READOUT_ROOM },
  scrubDot: { backgroundColor: WATER_TONE.s50, borderWidth: 2, borderColor: WATER_COLOR },
  readoutRoom: { position: "absolute", left: 0, right: 0, top: -READOUT_ROOM, height: READOUT_ROOM },
  readoutText: { fontSize: px(12), color: WATER_TONE.s50 },
  wipe: { position: "absolute", left: -BLEED, top: -BLEED, height: PLOT_HEIGHT + BLEED * 2, overflow: "hidden" },
  chart: { position: "absolute", left: BLEED, top: BLEED },
  dot: {
    position: "absolute",
    width: DOT,
    height: DOT,
    borderRadius: 9999,
    backgroundColor: WATER_TONE.s50,
    boxShadow: `0 0 8px ${WATER_COLOR}`,
  },
  baseline: { position: "absolute", left: 0, right: 0, bottom: 0, height: 1, backgroundColor: white(0.1) },
  hours: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(1.5) },
  presetScroll: { marginHorizontal: -sp(1), marginTop: sp(3) },
  presets: { flexDirection: "row", gap: sp(1.5), paddingHorizontal: sp(1), paddingBottom: sp(0.5) },
  preset: {
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: alpha(WATER_TONE.s200, 0.15),
    backgroundColor: alpha(WATER_TONE.s400, 0.07),
    paddingVertical: sp(1.5),
    paddingLeft: sp(2),
    paddingRight: sp(3),
  },
  stats: { flexDirection: "row", gap: sp(2), marginTop: sp(3) },
  drinksBlock: { marginTop: sp(4) },
  drinks: { marginTop: sp(2), marginBottom: -sp(1) },
  drinkSlot: { paddingBottom: sp(1) },
  drink: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    paddingVertical: sp(1),
    paddingLeft: sp(3),
    paddingRight: sp(1),
  },
  drinkAmount: { width: sp(12), flexDirection: "row", alignItems: "baseline", gap: sp(0.5) },
  drinkTrack: { flex: 1, minWidth: 0, height: sp(1.5), borderRadius: 9999, backgroundColor: white(0.05), overflow: "hidden" },
  drinkFill: { height: "100%", borderRadius: 9999, overflow: "hidden" },
  drinkTime: { width: sp(12), textAlign: "right" },
  removeRoom: { width: sp(8), height: sp(8) },
})
