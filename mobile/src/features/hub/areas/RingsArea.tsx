/**
 * The three instrument rings. Each is a shortcut that glides to its own area
 * further down the feed. Port of the "Calories, steps and sleep" FeedSection
 * in WeeklyHero.tsx.
 */
import { Flame, Footprints, Moon } from "lucide-react-native"
import { StyleSheet, View, useWindowDimensions } from "react-native"

import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { useDashboard } from "~/features/hub/data"
import { FeedSection, useFocusSection } from "~/features/hub/feed/Feed"
import { ProgressRing } from "~/features/hub/ProgressRing"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { accents, rem, sp } from "~/theme"

export function RingsArea() {
  const { data } = useDashboard()
  const { activeDate } = useActiveDate()
  const user = useUser()
  const focus = useFocusSection()
  const { height } = useWindowDimensions()

  // The web app's --hub-ring-size: clamp(4.5rem, 11svh, 6rem).
  const size = Math.max(rem(4.5), Math.min(height * 0.11, rem(6)))
  const iconSize = sp(4)
  const vacation = isVacationBlockingCalendarDay(user.vacationResumeDate, activeDate)

  return (
    <FeedSection label="Calories, steps and sleep">
      <View style={styles.row}>
        <ProgressRing
          value={data.calories.todayValue}
          max={data.calories.goal ?? TRACKING_TARGET_DEFAULTS.calories}
          label="Calories"
          unit="cal"
          color={accents.calories}
          icon={<Flame size={iconSize} color={accents.calories} />}
          size={size}
          disabled={vacation}
          centerLabel="—"
          onPress={() => focus("Food")}
          accessibilityLabel="Go to food"
          index={0}
        />
        <ProgressRing
          value={data.steps.todayValue}
          max={data.steps.goal ?? TRACKING_TARGET_DEFAULTS.steps}
          label="Steps"
          unit="steps"
          color={accents.steps}
          icon={<Footprints size={iconSize} color={accents.steps} />}
          size={size}
          onPress={() => focus("Steps")}
          accessibilityLabel="Go to steps"
          index={1}
        />
        <ProgressRing
          value={data.sleep.todayValue}
          max={data.sleep.goal ?? TRACKING_TARGET_DEFAULTS.sleep}
          label="Sleep"
          unit="hrs"
          color={accents.sleepRing}
          icon={<Moon size={iconSize} color={accents.sleepRing} />}
          size={size}
          onPress={() => focus("Sleep")}
          accessibilityLabel="Go to sleep"
          index={2}
        />
      </View>
    </FeedSection>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-around", paddingVertical: sp(1) },
})
