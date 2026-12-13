/**
 * The hub: one scrolling feed of areas under a pinned header. Port of the web
 * app's HubDashboard + WeeklyHero. Each area is its own component that reads
 * the shared dashboard data, so the order here is the whole composition.
 */
import { useQueryClient } from "@tanstack/react-query"
import { LinearGradient } from "expo-linear-gradient"
import { useCallback, useState } from "react"
import { RefreshControl, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { CardioArea } from "~/features/hub/areas/cardio/CardioArea"
import { FoodArea } from "~/features/hub/areas/food/FoodArea"
import { CrewArea } from "~/features/hub/areas/grade/CrewArea"
import { GradeArea } from "~/features/hub/areas/grade/GradeArea"
import { HeartArea } from "~/features/hub/areas/heart/HeartArea"
import { ProtocolArea } from "~/features/hub/areas/protocol/ProtocolArea"
import { RingsArea } from "~/features/hub/areas/RingsArea"
import { SleepArea } from "~/features/hub/areas/SleepArea"
import { StepsArea } from "~/features/hub/areas/steps/StepsArea"
import { TrainingArea } from "~/features/hub/areas/training/TrainingArea"
import { WaterArea } from "~/features/hub/areas/water/WaterArea"
import { WeightArea } from "~/features/hub/areas/weight/WeightArea"
import { FeedScroll } from "~/features/hub/feed/Feed"
import { HubHeader } from "~/features/hub/HubHeader"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { alpha, colors, sp } from "~/theme"
import { AppBackground } from "~/ui/AppBackground"
import { haptic } from "~/ui/haptics"

/** Side gutter: the web hub card's inset plus its own padding on a phone. */
export const HUB_GUTTER = sp(5.5)

export function HubScreen() {
  const client = useQueryClient()
  const { prefs } = useAppPreferences()
  const [refreshing, setRefreshing] = useState(false)
  const refresh = useCallback(async () => {
    setRefreshing(true)
    haptic("light")
    try {
      await client.invalidateQueries({ queryKey: ["api"] })
    } finally {
      setRefreshing(false)
    }
  }, [client])

  return (
    <View style={styles.screen}>
      <AppBackground />
      <SafeAreaView style={styles.fill} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <HubHeader />
        </View>
        <View style={styles.fill}>
          <FeedScroll
            contentStyle={styles.content}
            refreshControl={
              prefs.pullToRefresh ? (
                <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
              ) : undefined
            }
          >
            {/* The day as a grade and the crew come first. Below the rings the
                areas run from most used to least: food, training, steps, sleep,
                weight, readiness, cardio, water, protocol. */}
            <GradeArea />
            <CrewArea />
            <RingsArea />
            <FoodArea />
            <TrainingArea />
            <StepsArea />
            <SleepArea />
            <WeightArea />
            <HeartArea />
            <CardioArea />
            <WaterArea />
            <ProtocolArea />
          </FeedScroll>
          {/* The feed slips under the header through a short fade. */}
          <LinearGradient
            colors={[colors.background, alpha(colors.background, 0)]}
            style={styles.fade}
            pointerEvents="none"
          />
        </View>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  header: { paddingHorizontal: HUB_GUTTER },
  content: { paddingHorizontal: HUB_GUTTER, paddingTop: sp(3), paddingBottom: sp(16) },
  fade: { position: "absolute", top: 0, left: 0, right: 0, height: sp(4) },
})
