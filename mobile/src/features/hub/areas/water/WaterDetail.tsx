/**
 * Water, grown out of its feed section: the day's intake as a staircase with
 * one-tap drinks under it, then (More) the week against the goal and the
 * numbers behind it. Port of `WaterDetail` in HubWaterCardioDetails.tsx.
 */
import { format } from "date-fns"
import { Plus } from "lucide-react-native"
import { useEffect, useId, useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg"

import { parseLocalDate } from "@/lib/utils"
import { WATER_LOG_PRESETS } from "@/lib/water"

import { formatOunces, type WaterEntry, type WaterHistoryDay } from "~/features/hub/areas/water/data"
import { WATER_TONE } from "~/features/hub/areas/water/palette"
import { WeekBars } from "~/features/hub/areas/water/WeekBars"
import { FeedDetailCard, FeedMore, type FeedMoreState } from "~/features/hub/feed/Feed"
import { DetailHeading, GoalLine, MiniStat, Strong, hourLabel, useGrow } from "~/features/hub/feed/marks"
import { alpha, mutedFg, px, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

const WATER_COLOR = WATER_TONE.color
const DAY_MS = 24 * 60 * 60 * 1000
const PLOT_HEIGHT = sp(20)
/** Room around the plot so a dot on its edge is not cut by the wipe. */
const BLEED = 12
const DOT = sp(1.5)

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
}) {
  const gradientId = "waterArea" + useId().replace(/[^a-zA-Z0-9]/g, "")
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
  const points: Array<{ id: string; x: number; y: number }> = []
  const steps = [`M0,${PLOT_HEIGHT}`]
  let running = 0
  for (const drink of drinks) {
    steps.push(`L${x(drink.at).toFixed(2)},${y(running).toFixed(2)}`)
    running += drink.amountOz
    steps.push(`L${x(drink.at).toFixed(2)},${y(running).toFixed(2)}`)
    points.push({ id: drink.id, x: x(drink.at), y: y(running) })
  }
  steps.push(`L${x(end).toFixed(2)},${y(running).toFixed(2)}`)
  const line = steps.join(" ")
  const area = `${line} L${x(end).toFixed(2)},${PLOT_HEIGHT} Z`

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

        <View
          style={styles.plot}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Water through the day: ${formatOunces(totalOz)} of ${formatOunces(goalOz)} ounces across ${drinks.length} ${drinks.length === 1 ? "drink" : "drinks"}.`}
        >
          <GoalLine bottom={`${(goalOz / ceiling) * 100}%`} label="Goal" />
          {width > 0 && (
            <WipeX width={width}>
              <Svg width={width} height={PLOT_HEIGHT} style={styles.chart}>
                <Defs>
                  <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={WATER_COLOR} stopOpacity={0.32} />
                    <Stop offset="1" stopColor={WATER_COLOR} stopOpacity={0.02} />
                  </LinearGradient>
                </Defs>
                <Path d={area} fill={`url(#${gradientId})`} />
                <Path d={line} fill="none" stroke={WATER_COLOR} strokeWidth={1.75} strokeLinejoin="round" />
              </Svg>
              {points.map((point) => (
                <View
                  key={point.id}
                  style={[styles.dot, { left: BLEED + point.x - DOT / 2, top: BLEED + point.y - DOT / 2 }]}
                />
              ))}
            </WipeX>
          )}
          <View style={styles.baseline} />
        </View>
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
        </FeedDetailCard>
      </FeedMore>
    </>
  )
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
  plot: { height: PLOT_HEIGHT, marginTop: sp(5) },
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
})
