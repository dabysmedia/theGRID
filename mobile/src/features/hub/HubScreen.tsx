/**
 * The hub: one scrolling feed of areas under a floating header. Port of the web
 * app's HubDashboard + WeeklyHero. Each area is its own component that reads
 * the shared dashboard data, so the order here is the whole composition.
 */
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { RefreshControl, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { CardioArea } from "~/features/hub/areas/cardio/CardioArea"
import { FoodArea } from "~/features/hub/areas/food/FoodArea"
import { CrewArea } from "~/features/hub/areas/grade/CrewArea"
import { GradeArea } from "~/features/hub/areas/grade/GradeArea"
import { HeartArea } from "~/features/hub/areas/heart/HeartArea"
import { RingsArea } from "~/features/hub/areas/RingsArea"
import { SleepArea } from "~/features/hub/areas/SleepArea"
import { StepsArea } from "~/features/hub/areas/steps/StepsArea"
import { TrainingArea } from "~/features/hub/areas/training/TrainingArea"
import { WaterArea } from "~/features/hub/areas/water/WaterArea"
import { WeightArea } from "~/features/hub/areas/weight/WeightArea"
import { FeedScroll, useFeedScroll } from "~/features/hub/feed/Feed"
import { HUB_BAR, HubHeader } from "~/features/hub/HubHeader"
import { HubLayoutFooter } from "~/features/hub/layout/HubLayoutFooter"
import { useHubLayout, type HubArea } from "~/features/hub/layout/hubLayout"
import { syncWearablesNow } from "~/features/hub/wearableSync"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { colors, sp } from "~/theme"
import { AppBackground, TopGrid } from "~/ui/AppBackground"
import { haptic } from "~/ui/haptics"

/** Each movable area's component. */
const AREAS: Record<HubArea, () => React.ReactNode> = {
  food: FoodArea,
  training: TrainingArea,
  steps: StepsArea,
  sleep: SleepArea,
  weight: WeightArea,
  readiness: HeartArea,
  cardio: CardioArea,
  water: WaterArea,
}

/** Side gutter: the web hub card's inset plus its own padding on a phone. */
export const HUB_GUTTER = sp(5.5)

/** The full-width grid over the top of the page, gone as the feed scrolls. */
function HubTopGrid() {
  const { scrolled } = useFeedScroll()
  return <TopGrid scrolled={scrolled} />
}

export function HubScreen() {
  const client = useQueryClient()
  const { prefs } = useAppPreferences()
  // The reader's areas wait the instant the stored layout takes to load, so a
  // hidden area never mounts and a moved one never jumps.
  const { visible, ready: layoutReady } = useHubLayout()
  const insets = useSafeAreaInsets()
  const chrome = insets.top + HUB_BAR
  const [refreshing, setRefreshing] = useState(false)
  const refresh = useCallback(async () => {
    setRefreshing(true)
    haptic("light")
    try {
      // Pulls the latest from the reader's wearables first, then reloads every view.
      await syncWearablesNow(client)
    } finally {
      setRefreshing(false)
    }
  }, [client])

  return (
    <View style={styles.screen}>
      <AppBackground />
      <View style={[styles.fill, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        {/* The header floats over the feed, which scrolls up under it. */}
        <FeedScroll
          topInset={chrome}
          chrome={<HubHeader height={chrome} />}
          backdrop={<HubTopGrid />}
          contentStyle={styles.content}
          refreshControl={
            prefs.pullToRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
            ) : undefined
          }
        >
          {/* The day as a grade and the crew come first, then the rings. Below
              them the areas the reader has kept, in their order (by default
              from most used to least: food, training, steps, sleep, weight,
              readiness, cardio, water). */}
          <GradeArea />
          <CrewArea />
          <RingsArea />
          {layoutReady &&
            visible.map((area) => {
              const Area = AREAS[area]
              return <Area key={area} />
            })}
          {layoutReady && <HubLayoutFooter />}
        </FeedScroll>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { paddingHorizontal: HUB_GUTTER, paddingTop: sp(2), paddingBottom: sp(16) },
})
