/**
 * Water: the bottle and today's ounces head the area, the day's intake grows
 * out below with one-tap drinks, and More adds the week. The "+" opens the
 * tracker sheet. Port of `WaterTracker` (its hub feed placement) in
 * WaterTracker.tsx.
 */
import { useState } from "react"
import { View } from "react-native"

import { formatOunces, useWater } from "~/features/hub/areas/water/data"
import { LiquidBottle } from "~/features/hub/areas/water/LiquidBottle"
import { WATER_TONE } from "~/features/hub/areas/water/palette"
import { TrackerHeader } from "~/features/hub/areas/water/TrackerHeader"
import { WaterDetail } from "~/features/hub/areas/water/WaterDetail"
import { WaterSheet } from "~/features/hub/areas/water/WaterSheet"
import { FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { useActiveDate } from "~/state/ActiveDate"
import { sp } from "~/theme"

export function WaterArea() {
  const { activeDate, isToday } = useActiveDate()
  const more = useFeedMore()
  const water = useWater()
  const [sheetOpen, setSheetOpen] = useState(false)
  const { totalOz, goalOz, loading, failed } = water

  const percent = Math.min(100, Math.round((totalOz / goalOz) * 100))
  const remainingOz = Math.max(0, goalOz - totalOz)

  return (
      <FeedSection
        label="Water"
        accent={WATER_TONE.color}
        detail={
          <WaterDetail
            entries={water.entries}
            totalOz={totalOz}
            goalOz={goalOz}
            history={water.history}
            date={activeDate}
            isToday={isToday}
            onAdd={(amountOz) => void water.add(amountOz)}
            more={more}
          />
        }
      >
        <TrackerHeader
          title="Water"
          tone={WATER_TONE}
          glyph={
            // The web seats the bottle a touch low in its box (translate-y-1).
            <View style={{ transform: [{ translateY: sp(1) }] }}>
              <LiquidBottle ounces={totalOz} capacity={goalOz} scale={0.56} />
            </View>
          }
          more={more}
          onLog={() => setSheetOpen(true)}
          logLabel="Log water"
          value={loading || failed ? "—" : formatOunces(totalOz)}
          unit={`/ ${formatOunces(goalOz)} oz`}
          caption={
            water.error
              ? water.error
              : failed
                ? "Could not load water"
                : loading
                  ? "Syncing"
                  : totalOz >= goalOz
                    ? "Goal met"
                    : `${percent}% · ${formatOunces(remainingOz)} oz left`
          }
          percent={percent}
        />
        <WaterSheet open={sheetOpen} onClose={() => setSheetOpen(false)} water={water} />
      </FeedSection>
  )
}
