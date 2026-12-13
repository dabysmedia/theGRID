/**
 * Sleep: last night's hours head the area; the last seven nights grow out
 * below, and More grows the full view (areas/sleep/SleepFocus.tsx) in place.
 * Port of the Sleep FeedSection in WeeklyHero.tsx and `SleepDetail` in
 * HubFeedDetails.tsx.
 */
import { LinearGradient } from "expo-linear-gradient"
import { Moon } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"

import { lastNWeekdayLabels, useDashboard } from "~/features/hub/data"
import { SleepFocus } from "~/features/hub/areas/sleep/SleepFocus"
import {
  FeedDetailCard,
  FeedMore,
  FeedMoreToggle,
  FeedSection,
  FeedSectionHeader,
  useFeedMore,
} from "~/features/hub/feed/Feed"
import { DetailHeading, Fade, GoalLine, GrowY, Strong } from "~/features/hub/feed/marks"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { accents, alpha, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

const SLEEP_COLOR = accents.sleep
const STAGGER = { step: 0.07, span: 0.42 }
const PLOT_HEIGHT = sp(24)

export function SleepArea() {
  const { data } = useDashboard()
  const { activeDate, isToday } = useActiveDate()
  const more = useFeedMore()

  const goal = data.sleep.goal ?? TRACKING_TARGET_DEFAULTS.sleep
  const last7 = data.sleep.last7
  const value = data.sleep.todayValue
  const logged = last7.filter((hours) => hours > 0)
  const weekAvg = logged.length ? logged.reduce((sum, hours) => sum + hours, 0) / logged.length : 0
  const goalDays = last7.filter((hours) => hours >= goal).length
  const labels = lastNWeekdayLabels(parseDayKey(activeDate), last7.length)

  return (
    <FeedSection
      label="Sleep"
      accent={SLEEP_COLOR}
      detail={
        <>
          <SleepDetail last7={last7} labels={labels} goal={goal} />
          <FeedMore open={more.open} accent={SLEEP_COLOR}>
            <SleepFocus hours={value} goal={goal} last7={last7} dayLabels={labels} />
          </FeedMore>
        </>
      }
    >
      <FeedSectionHeader
        icon={Moon}
        title="Sleep"
        value={value > 0 ? value.toFixed(1) : "—"}
        unit={isToday ? "hrs last night" : "hrs that night"}
        caption={
          logged.length
            ? `7-day avg ${weekAvg.toFixed(1)}h · ${goalDays}/${last7.length} at goal`
            : "No sleep logged this week"
        }
        color={SLEEP_COLOR}
        trailing={<FeedMoreToggle {...more} color={SLEEP_COLOR} title="Sleep" />}
      />
    </FeedSection>
  )
}

function SleepDetail({ last7, labels, goal }: { last7: number[]; labels: string[]; goal: number }) {
  const ceiling = Math.max(goal * 1.18, ...last7, 1)
  const lastIndex = last7.length - 1
  const logged = last7.filter((hours) => hours > 0)

  return (
    <FeedDetailCard accent={SLEEP_COLOR}>
      <DetailHeading title="Last 7 nights">
        {logged.length ? (
          <>
            <Strong>{last7.filter((hours) => hours >= goal).length}</Strong> of {last7.length} at goal
          </>
        ) : (
          "Nothing logged"
        )}
      </DetailHeading>

      <View
        style={styles.plot}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Hours slept on each of the last ${last7.length} nights against a ${goal} hour goal: ${last7
          .map((hours) => (hours > 0 ? hours.toFixed(1) : "none"))
          .join(", ")}`}
      >
        <GoalLine bottom={`${(goal / ceiling) * 100}%`} label={`${goal}h goal`} />
        <View style={styles.columns}>
          {last7.map((hours, index) => {
            const height = (hours / ceiling) * PLOT_HEIGHT
            const met = hours >= goal
            return (
              <View key={index} style={styles.column}>
                {hours > 0 ? (
                  <>
                    <Fade index={index} {...STAGGER} style={[styles.valueLabel, { bottom: height + 3 }]}>
                      <T size={px(10)} w="medium" c={fg(0.85)} tabular style={styles.valueText}>
                        {hours.toFixed(1)}
                      </T>
                    </Fade>
                    <GrowY
                      index={index}
                      {...STAGGER}
                      style={[
                        styles.bar,
                        { height },
                        index === lastIndex && styles.barToday,
                        met && styles.barMet,
                      ]}
                    >
                      <LinearGradient
                        colors={
                          met
                            ? ["#c7d2fe", SLEEP_COLOR, "#4f46e5"]
                            : [alpha(SLEEP_COLOR, 0.6), alpha("#4f46e5", 0.38)]
                        }
                        locations={met ? [0, 0.55, 1] : [0, 1]}
                        style={StyleSheet.absoluteFill}
                      />
                    </GrowY>
                  </>
                ) : (
                  <View style={styles.emptyBar} />
                )}
              </View>
            )
          })}
        </View>
      </View>

      <View style={styles.labels} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {last7.map((_, index) => (
          <T
            key={index}
            size={px(10)}
            w={index === lastIndex ? "semibold" : "regular"}
            c={index === lastIndex ? colors.foreground : mutedFg(0.7)}
            style={styles.label}
          >
            {labels[index] ?? ""}
          </T>
        ))}
      </View>
    </FeedDetailCard>
  )
}

const styles = StyleSheet.create({
  plot: { height: PLOT_HEIGHT, marginTop: sp(6) },
  columns: { ...absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: sp(1.5) },
  column: { flex: 1, height: "100%", alignItems: "center", justifyContent: "flex-end" },
  bar: { width: "100%", maxWidth: sp(10), borderRadius: rem(0.5), overflow: "hidden" },
  barToday: { borderWidth: 1, borderColor: white(0.45) },
  barMet: { boxShadow: "0 0 14px rgba(129, 140, 248, 0.35)" },
  valueLabel: { position: "absolute", left: 0, right: 0, zIndex: 20, alignItems: "center" },
  valueText: { textShadowColor: colors.background, textShadowRadius: 5 },
  emptyBar: { width: "100%", maxWidth: sp(10), height: sp(1), borderRadius: 9999, backgroundColor: white(0.1) },
  labels: { flexDirection: "row", gap: sp(1.5), marginTop: sp(1.5) },
  label: { flex: 1, textAlign: "center" },
})
