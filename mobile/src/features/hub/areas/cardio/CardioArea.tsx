/**
 * Cardio: the bolt, which charges as the minutes come in, and today's minutes
 * beside the area's name head the area; the week and its session
 * types (LISS, tempo, HIIT, …) grow out below, and More adds heart-rate zones
 * and every session. The "+" opens the tracker sheet. Port of `CardioTracker`
 * (its hub feed placement) in CardioTracker.tsx.
 */
import { useCallback, useState } from "react"

import { plannedCardioText } from "@/lib/cardio-plan"

import { CardioDetail, cardioHasMore } from "~/features/hub/areas/cardio/CardioDetail"
import { CardioSheet } from "~/features/hub/areas/cardio/CardioSheet"
import { formatMinutes, useCardio } from "~/features/hub/areas/cardio/data"
import { LightningBolt } from "~/features/hub/areas/cardio/LightningBolt"
import { CARDIO_TONE } from "~/features/hub/areas/water/palette"
import { TrackerHeader } from "~/features/hub/areas/water/TrackerHeader"
import { FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { REMOVE_SETTLE_MS } from "~/features/hub/RemoveEntryButton"
import { useActiveDate } from "~/state/ActiveDate"

export function CardioArea() {
  const { activeDate, today, isToday } = useActiveDate()
  const more = useFeedMore()
  const cardio = useCardio()
  const [sheetOpen, setSheetOpen] = useState(false)
  const { sessions, totalMinutes, goalMinutes, planned, summary, loading, failed, removeSession } = cardio

  // Third size, from the More toggle in the header (only when there is more).
  const detailDate = summary?.week.days.at(-1)?.date ?? activeDate
  const hasMore = cardioHasMore(sessions, summary, detailDate)
  // A removed session's row folds away before the area reloads without it.
  const removeFromFeed = useCallback((id: string) => removeSession(id, REMOVE_SETTLE_MS), [removeSession])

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
          // Viewing today, the week the summary ends on is today; a past day is named against the real today.
          today={isToday ? detailDate : today}
          isToday={isToday}
          more={more}
          onRemoveSession={removeFromFeed}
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
        note={failed ? "Could not load cardio" : null}
      />
      <CardioSheet open={sheetOpen} onClose={() => setSheetOpen(false)} cardio={cardio} />
    </FeedSection>
  )
}
