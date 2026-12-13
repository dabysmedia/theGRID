/**
 * Seven bars against a goal line: the week chart Water and Cardio share.
 * Port of `WeekBars` in HubWaterCardioDetails.tsx.
 *
 * The bars grow and their labels fade in with the area (`.feed-grow-y`,
 * `.feed-fade`). On the phone a log no longer jumps today's bar: it and its
 * label glide to the new total, and a first log grows it out of the empty stub.
 */
import { useEffect, useState } from "react"
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"

import { parseLocalDate } from "@/lib/utils"

import { Fade, GoalLine, GrowY } from "~/features/hub/feed/marks"
import { Settle, useGlide } from "~/features/hub/areas/water/motion"
import { colors, fg, mutedFg, px, rem, sp, tint, wash, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { enter, exit } from "~/ui/motion"
import { T } from "~/ui/Text"

const STAGGER = { step: 0.07, span: 0.42 }
const PLOT_HEIGHT = sp(20)

export function WeekBars({
  days,
  goal,
  goalLabel,
  color,
  deep,
  formatValue,
  describe,
}: {
  /** Oldest first; the last one is the viewed day. */
  days: Array<{ date: string; value: number }>
  goal: number
  goalLabel: string
  color: string
  /** Darker stop for the bar gradient. */
  deep: string
  formatValue: (value: number) => string
  /** What the chart shows, for screen readers; the values are appended. */
  describe: string
}) {
  const ceiling = Math.max(goal * 1.18, ...days.map((day) => day.value), 1)
  const last = days.length - 1
  // Bars that appear after the first draw (a day's first log) grow in from the stub.
  const [drawn, setDrawn] = useState(false)
  useEffect(() => setDrawn(true), [])

  return (
    <>
      <View
        style={styles.plot}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${describe}: ${days.map((day) => (day.value > 0 ? formatValue(day.value) : "none")).join(", ")}`}
      >
        <GoalLine bottom={`${(goal / ceiling) * 100}%`} label={goalLabel} />
        <View style={styles.columns}>
          {days.map((day, index) => {
            const share = day.value / ceiling
            const met = day.value >= goal
            return (
              <View key={day.date} style={styles.column}>
                {day.value > 0 ? (
                  <Bar
                    index={index}
                    share={share}
                    met={met}
                    today={index === last}
                    grow={drawn}
                    label={formatValue(day.value)}
                    color={color}
                    deep={deep}
                  />
                ) : (
                  <Animated.View entering={drawn ? enter.fade : undefined} exiting={exit.fade} style={styles.emptyBar} />
                )}
              </View>
            )
          })}
        </View>
      </View>
      <View style={styles.labels} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {days.map((day, index) => (
          <T
            key={day.date}
            size={px(10)}
            w={index === last ? "semibold" : "regular"}
            c={index === last ? colors.foreground : mutedFg(0.7)}
            style={styles.label}
          >
            {format(parseLocalDate(day.date), "EEEEE")}
          </T>
        ))}
      </View>
    </>
  )
}

/** One day's bar and the value over it. Both glide when the value changes. */
function Bar({
  index,
  share,
  met,
  today,
  grow,
  label,
  color,
  deep,
}: {
  index: number
  /** Value against the chart's ceiling. */
  share: number
  met: boolean
  today: boolean
  /** Grow in from the stub rather than appearing at full height. */
  grow: boolean
  label: string
  color: string
  deep: string
}) {
  const [start] = useState(() => (grow ? 0.04 : Math.max(share, 0.04)))
  const height = useGlide(Math.max(share, 0.04), undefined, start)
  const lift = useGlide(share, undefined, grow ? 0 : share)
  const barStyle = useAnimatedStyle(() => ({ height: height.value * PLOT_HEIGHT }))
  const labelStyle = useAnimatedStyle(() => ({ bottom: lift.value * PLOT_HEIGHT + 3 }))
  return (
    <>
      <Animated.View style={[styles.valueSlot, labelStyle]}>
        <Fade index={index} {...STAGGER} style={styles.valueLabel}>
          <Settle value={label} rise={3}>
            <T size={px(10)} w="medium" c={fg(0.85)} tabular numberOfLines={1} style={styles.valueText}>
              {label}
            </T>
          </Settle>
        </Fade>
      </Animated.View>
      <Animated.View style={[styles.barSlot, barStyle]}>
        <GrowY
          index={index}
          {...STAGGER}
          style={[styles.bar, today && styles.barToday, met && { boxShadow: `0 0 14px ${wash(color, 35)}` }]}
        >
          <LinearGradient
            colors={met ? [tint(color, 55), color, deep] : [wash(color, 55), wash(deep, 40)]}
            locations={met ? [0, 0.55, 1] : [0, 1]}
            style={StyleSheet.absoluteFill}
          />
        </GrowY>
      </Animated.View>
    </>
  )
}

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: sp(6) },
  columns: { ...absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: sp(1.5) },
  column: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end" },
  barSlot: { width: "100%", maxWidth: sp(10) },
  bar: { width: "100%", height: "100%", borderRadius: rem(0.5), overflow: "hidden" },
  barToday: { borderWidth: 1, borderColor: white(0.45) },
  valueSlot: { position: "absolute", left: -sp(1), right: -sp(1), zIndex: 20 },
  valueLabel: { alignItems: "center" },
  valueText: { textShadowColor: colors.background, textShadowRadius: 5 },
  emptyBar: { width: "100%", maxWidth: sp(10), height: sp(1), borderRadius: 9999, backgroundColor: white(0.1) },
  labels: { flexDirection: "row", gap: sp(1.5), marginTop: sp(1.5) },
  label: { flex: 1, textAlign: "center" },
})
