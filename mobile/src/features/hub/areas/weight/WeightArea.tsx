/**
 * Weight: the day's weigh-in heads the area; the 30-day trend and the road to
 * the goal (with the day the trend gets there) grow out below, and More grows
 * the same card with the week by week and the weigh-ins. Port of the Weight
 * FeedSection in WeeklyHero.tsx. Phone-only: the web's More opens a second
 * panel (chart ranges, readouts, trajectory, energy balance); on a phone that
 * was more reading than the area needs, so it is gone and More grows the card.
 *
 * A weigh-in logged by accident is removed from the card's foot, beside "Edit
 * this weigh-in" (the web reveals the same control with Edit weight).
 *
 * Weight privacy (WeightPrivacySettings) only changes what the crew sees of
 * this profile; the profile's own hub always shows its numbers, as on the web.
 */
import { useState } from "react"

import { WEIGHT_COLOR, useWeighIn, useWeightFeed } from "~/features/hub/areas/weight/data"
import { LogWeightSheet } from "~/features/hub/areas/weight/LogWeightSheet"
import { WeighInHeader } from "~/features/hub/areas/weight/WeighInHeader"
import { WeightDetail } from "~/features/hub/areas/weight/WeightDetail"
import { FeedMoreToggle, FeedSection, useFeedMore } from "~/features/hub/feed/Feed"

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
          <WeightDetail
            weight={weight.data}
            ready={weight.ready}
            expanded={more.open}
            loggedToday={dayWeight != null}
            dayWeighIn={
              dayWeight != null && weighIn?.dayEntryId
                ? { id: weighIn.dayEntryId, value: dayWeight, unit: weighIn.unit }
                : null
            }
            onLog={openLog}
          />
        }
      >
        <WeighInHeader trailing={<FeedMoreToggle {...more} color={WEIGHT_COLOR} title="Weight" shape="pill" />} />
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
