/**
 * Heart and readiness: the score dial and band head the area; the day's heart
 * rate and the nightly vitals grow out below, and More holds the full vitals
 * (HRV trend, the day's heart rate, training load, zones). Port of the "Heart
 * and readiness" FeedSection in WeeklyHero.tsx.
 */
import { READINESS_BAND_ACCENT, readinessBand } from "@/lib/readiness-score"

import { useDashboard } from "~/features/hub/data"
import { FeedMore, FeedMoreToggle, FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { useActiveDate } from "~/state/ActiveDate"

import { useVitalsDay } from "./data"
import { HeartDetail } from "./HeartDetail"
import { READINESS_NEUTRAL, ReadinessHeader } from "./ReadinessHeader"
import { VitalsExpand } from "./VitalsExpand"

const AREA = "Heart and readiness"

export function HeartArea() {
  const { data } = useDashboard()
  const { activeDate, isToday } = useActiveDate()
  const vitals = useVitalsDay()
  const more = useFeedMore()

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
        <>
          <HeartDetail
            vitals={vitals.data}
            ready={vitals.ready}
            hrvMs={hrvMs}
            restingHeartRate={restingHeartRate}
            date={activeDate}
            startHour={data.steps.trackingStartHour ?? 5}
            isToday={isToday}
          />
          <FeedMore open={more.open} accent={accent}>
            <VitalsExpand readiness={readiness} fallbackHrvMs={hrvMs} fallbackRhr={restingHeartRate} />
          </FeedMore>
        </>
      }
    >
      <ReadinessHeader
        readiness={readiness}
        hrvMs={hrvMs}
        restingHeartRate={restingHeartRate}
        trailing={<FeedMoreToggle {...more} color={accent} title={AREA} shape="pill" />}
      />
    </FeedSection>
  )
}
