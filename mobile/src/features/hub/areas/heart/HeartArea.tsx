/**
 * Heart and readiness: the score dial and band head the area; the day's heart
 * rate and the nightly vitals grow out below, and tapping resting heart rate
 * or HRV grows its full chart in place. Port of the "Heart and readiness"
 * FeedSection in WeeklyHero.tsx.
 *
 * Phone-only: the web's More view (VitalsExpand: HRV trend, the day's heart
 * rate, training load on the body, zones) is not mounted here, since the two
 * vital tiles already open their charts. VitalsExpand and the body map
 * (MuscleLoadMap) are kept for use elsewhere.
 */
import { READINESS_BAND_ACCENT, readinessBand } from "@/lib/readiness-score"

import { useDashboard } from "~/features/hub/data"
import { FeedSection } from "~/features/hub/feed/Feed"
import { useActiveDate } from "~/state/ActiveDate"

import { useVitalsDay } from "./data"
import { HeartDetail } from "./HeartDetail"
import { READINESS_NEUTRAL, ReadinessHeader } from "./ReadinessHeader"

const AREA = "Heart and readiness"

export function HeartArea() {
  const { data } = useDashboard()
  const { activeDate, isToday } = useActiveDate()
  const vitals = useVitalsDay()

  const readiness = data.readiness?.todayValue ?? null
  const band = readinessBand(readiness != null ? Math.round(readiness) : null)
  const accent = band ? READINESS_BAND_ACCENT[band] : READINESS_NEUTRAL
  const hrvMs = data.readiness?.hrvMs ?? null
  const restingHeartRate = data.readiness?.restingHeartRate ?? null

  return (
    <FeedSection
      label={AREA}
      accent={accent}
      detail={
        <HeartDetail
          vitals={vitals.data}
          ready={vitals.ready}
          hrvMs={hrvMs}
          restingHeartRate={restingHeartRate}
          date={activeDate}
          startHour={data.steps.trackingStartHour ?? 5}
          isToday={isToday}
        />
      }
    >
      <ReadinessHeader readiness={readiness} hrvMs={hrvMs} restingHeartRate={restingHeartRate} />
    </FeedSection>
  )
}
