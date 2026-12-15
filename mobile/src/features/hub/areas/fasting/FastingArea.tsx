/**
 * Fasting (asked 2026-12-15): a ratio plan (16:8 and the like, or any split)
 * that counts down for you. The small dial and where the day stands head the
 * area; the big dial with the countdown grows out below, with the action that
 * fits; More adds the ratio, the week and the recent fasts. The schedule runs
 * by itself (src/lib/fasting-cycle.ts): a fast closes at its goal and the
 * eating window opens, and as the window closes the next fast begins.
 *
 * Live, not by the picked day: a fast runs across midnight, so the area always
 * shows where things stand now, and the week in More shows the days before.
 * The web's older fasting timer (/fasting) is separate and unchanged.
 */
import { useState } from "react"

import { useFasting } from "~/features/hub/areas/fasting/data"
import { FastingDetail, type FastTimeRequest } from "~/features/hub/areas/fasting/FastingDetail"
import { FastingHeader } from "~/features/hub/areas/fasting/FastingHeader"
import { FastTimeSheet } from "~/features/hub/areas/fasting/FastTimeSheet"
import { FASTING_COLOR } from "~/features/hub/areas/fasting/palette"
import { FeedSection, useFeedMore } from "~/features/hub/feed/Feed"

export function FastingArea() {
  const more = useFeedMore()
  const fasting = useFasting()
  const [request, setRequest] = useState<(FastTimeRequest & { key: number }) | null>(null)
  const openTime = (next: FastTimeRequest) => {
    fasting.clearError()
    setRequest({ ...next, key: Date.now() })
  }

  return (
    <FeedSection label="Fasting" accent={FASTING_COLOR} detail={<FastingDetail fasting={fasting} more={more} onTime={openTime} />}>
      <FastingHeader fasting={fasting} more={more} />
      <FastTimeSheet request={request} onClose={() => setRequest(null)} fasting={fasting} />
    </FeedSection>
  )
}
