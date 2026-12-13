/**
 * Weight: the day's weigh-in heads the area; the 30-day trend and the road to
 * the goal grow out below, and More holds the full trend chart, the projection
 * and the energy balance. Port of the Weight FeedSection in WeeklyHero.tsx.
 *
 * Weight privacy (WeightPrivacySettings) only changes what the crew sees of
 * this profile; the profile's own hub always shows its numbers, as on the web.
 */
import { useState } from "react"

import { WEIGHT_COLOR, useWeighIn, useWeightFeed } from "~/features/hub/areas/weight/data"
import { LogWeightSheet } from "~/features/hub/areas/weight/LogWeightSheet"
import { WeighInHeader } from "~/features/hub/areas/weight/WeighInHeader"
import { WeightDetail } from "~/features/hub/areas/weight/WeightDetail"
import { WeightExpand } from "~/features/hub/areas/weight/WeightExpand"
import { FeedMore, FeedMoreToggle, FeedSection, useFeedMore } from "~/features/hub/feed/Feed"

export function WeightArea() {
  const more = useFeedMore()
  const weight = useWeightFeed()
  const { data: weighIn } = useWeighIn()
  const [logOpen, setLogOpen] = useState(false)

  const openLog = () => setLogOpen(true)
  const dayWeight = weighIn?.dayWeight ?? null
  const prefill = dayWeight ?? weighIn?.latestWeight ?? null

  return (
    <>
      <FeedSection
        label="Weight"
        accent={WEIGHT_COLOR}
        detail={
          <>
            <WeightDetail weight={weight.data} ready={weight.ready} />
            <FeedMore open={more.open} accent={WEIGHT_COLOR}>
              <WeightExpand onLog={openLog} />
            </FeedMore>
          </>
        }
      >
        <WeighInHeader
          onEdit={openLog}
          trailing={<FeedMoreToggle {...more} color={WEIGHT_COLOR} title="Weight" shape="pill" />}
        />
      </FeedSection>

      <LogWeightSheet
        open={logOpen}
        onClose={() => setLogOpen(false)}
        initialValue={prefill != null ? String(prefill) : ""}
        initialNotes={weighIn?.dayNotes ?? ""}
        unit={weighIn?.unit ?? weight.data?.unit ?? "lbs"}
        editing={dayWeight != null}
      />
    </>
  )
}
