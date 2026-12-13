/**
 * Steps: the week's bars head the area; the viewed day, hour by hour, grows
 * out below with the way into the steps log. Port of the Steps FeedSection in
 * src/components/WeeklyHero.tsx (`StepsActivityBars` + `StepsDetail`).
 */
import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"

import { EMPTY_DASHBOARD, lastNWeekdayLabels, useDashboard } from "~/features/hub/data"
import { FeedSection } from "~/features/hub/feed/Feed"
import { useQuickLog } from "~/features/quicklog/QuickLog"
import { parseDayKey, useActiveDate } from "~/state/ActiveDate"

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

  return (
    <FeedSection
      label="Steps"
      accent={STEPS_COLOR}
      detail={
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
      }
    >
      <StepsWeekBars
        values={last7}
        labels={labels}
        goal={goal}
        state={ready ? "ready" : loading ? "loading" : "failed"}
      />
    </FeedSection>
  )
}
