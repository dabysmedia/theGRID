/**
 * Cardio: the bolt and today's minutes head the area, the week and its session
 * types (LISS, tempo, HIIT, …) grow out below, and More adds heart-rate zones
 * and every session. The "+" opens the tracker sheet. Port of `CardioTracker`
 * (its hub feed placement) in CardioTracker.tsx.
 */
import { useState } from "react"

import { cardioActivityLabel } from "@/lib/cardio"
import { plannedCardioText } from "@/lib/cardio-plan"

import { CardioDetail, cardioHasMore } from "~/features/hub/areas/cardio/CardioDetail"
import { CardioSheet } from "~/features/hub/areas/cardio/CardioSheet"
import { formatMinutes, useCardio } from "~/features/hub/areas/cardio/data"
import { LightningBolt } from "~/features/hub/areas/cardio/LightningBolt"
import { CARDIO_TONE } from "~/features/hub/areas/water/palette"
import { TrackerHeader } from "~/features/hub/areas/water/TrackerHeader"
import { FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { useActiveDate } from "~/state/ActiveDate"

export function CardioArea() {
  const { activeDate, isToday } = useActiveDate()
  const more = useFeedMore()
  const cardio = useCardio()
  const [sheetOpen, setSheetOpen] = useState(false)
  const { sessions, totalMinutes, goalMinutes, planned, summary, loading, failed } = cardio

  const percent = Math.min(100, Math.round((totalMinutes / Math.max(goalMinutes, 1)) * 100))
  const remainingMinutes = Math.max(0, Math.round((goalMinutes - totalMinutes) * 10) / 10)
  // The activity most of today's minutes went to.
  const byActivity = new Map<string, number>()
  for (const session of sessions) {
    byActivity.set(session.activityType, (byActivity.get(session.activityType) ?? 0) + session.minutes)
  }
  const topActivity = sessions.length ? [...byActivity.entries()].sort((a, b) => b[1] - a[1])[0][0] : null

  // Third size, from the More toggle in the header (only when there is more).
  const detailDate = summary?.week.days.at(-1)?.date ?? activeDate
  const hasMore = cardioHasMore(sessions, summary, detailDate)

  return (
    <FeedSection
      label="Cardio"
      accent={CARDIO_TONE.color}
      detail={
        <CardioDetail
          sessions={sessions}
          totalMinutes={totalMinutes}
          goalMinutes={goalMinutes}
          plannedText={planned ? plannedCardioText(planned.minutes) : null}
          summary={summary}
          date={detailDate}
          isToday={isToday}
          more={more}
        />
      }
    >
      <TrackerHeader
        title="Cardio"
        tone={CARDIO_TONE}
        glyph={<LightningBolt minutes={totalMinutes} goal={goalMinutes} scale={0.52} />}
        more={hasMore ? more : null}
        onLog={() => setSheetOpen(true)}
        logLabel="Log cardio"
        value={loading || failed ? "—" : formatMinutes(totalMinutes)}
        unit={`/ ${formatMinutes(goalMinutes)} min`}
        caption={
          failed
            ? "Could not load cardio"
            : loading
              ? "Syncing"
              : totalMinutes >= goalMinutes
                ? "Charged"
                : totalMinutes > 0 && topActivity
                  ? `${cardioActivityLabel(topActivity)} · ${formatMinutes(remainingMinutes)}m left`
                  : `${formatMinutes(remainingMinutes)}m left`
        }
        percent={percent}
      />
      <CardioSheet open={sheetOpen} onClose={() => setSheetOpen(false)} cardio={cardio} />
    </FeedSection>
  )
}
