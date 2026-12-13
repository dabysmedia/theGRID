/**
 * Steps: the day's count beside the area's name heads the area; the week's
 * bars and then the viewed day, hour by hour, grow out below with the way into
 * the steps log. Port of the Steps FeedSection in src/components/WeeklyHero.tsx
 * (`StepsActivityBars` + `StepsDetail`). Phone-only: the web heads the area
 * with the week's bars; here they are part of the detail, so they grow in and
 * fold away with it like every other chart.
 */
import { Footprints } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"

import { EMPTY_DASHBOARD, lastNWeekdayLabels, useDashboard } from "~/features/hub/data"
import { FeedSection, FeedSectionHeader } from "~/features/hub/feed/Feed"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"
import { sp } from "~/theme"

import { count } from "./format"
import { STEPS_COLOR } from "./palette"
import { StepsDetail } from "./StepsDetail"
import { StepsWeekBars } from "./StepsWeekBars"

export function StepsArea() {
  const { data, ready, loading } = useDashboard()
  const { activeDate, isToday } = useActiveDate()
  const { openQuickLog } = useQuickLog()

  const steps = data.steps ?? EMPTY_DASHBOARD.steps
  const last7 = steps.last7 ?? []
  const goal = steps.goal ?? TRACKING_TARGET_DEFAULTS.steps
  // The bars are tracking days (5am to 5am), so their letters follow the day the window ends on.
  const labels = lastNWeekdayLabels(parseDayKey(steps.refDay ?? activeDate), last7.length)
  const state = ready ? "ready" : loading ? "loading" : "failed"
  const todaySteps = steps.todayValue ?? last7.at(-1) ?? 0

  return (
    <FeedSection
      label="Steps"
      accent={STEPS_COLOR}
      detail={
        <View style={styles.detail}>
          <StepsWeekBars values={last7} labels={labels} goal={goal} state={state} />
          <StepsDetail
          hourly={steps.hourly}
          startHour={steps.trackingStartHour ?? 5}
          today={steps.todayValue ?? 0}
          goal={goal}
          last7={last7}
          isToday={isToday}
          ready={ready}
          onLog={() => openQuickLog("steps")}
          />
        </View>
      }
    >
      <FeedSectionHeader
        icon={Footprints}
        title="Steps"
        color={STEPS_COLOR}
        value={state === "ready" ? count(todaySteps) : "—"}
        unit={state === "failed" ? "couldn’t load" : `/ ${count(goal)}`}
      />
    </FeedSection>
  )
}

const styles = StyleSheet.create({
  detail: { gap: sp(4) },
})
