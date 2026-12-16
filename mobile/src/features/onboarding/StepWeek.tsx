/**
 * Plan setup's first week, the app's own pane once the plan is saved: the weekly planner's
 * steps (days, sessions, cardio, review) for the week now under way, with "Repeat every week"
 * on to start, and, on the first step, how the hub should ask (Guide me, the default, or I'll
 * plan myself). The wizard's big button moves through the planner's steps and saves at the end;
 * the rail's back chevron steps back within them. Skippable: the bell asks later.
 *
 * The planner itself lives in OnboardingWizard (it drives the button); this pane only draws it,
 * with the same step views as the hub's planner (features/plan/WeekPlanner).
 */
import { createContext, useContext } from "react"
import { ActivityIndicator, StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import type { PlanMode } from "@/lib/week-plan"

import { areaCard, CardHeading, AreaSegmented, rise, useArea } from "~/features/onboarding/parts"
import { PlannerBody, type WeekPlanner } from "~/features/plan/WeekPlanner"
import { colors, sp } from "~/theme"
import { Button } from "~/ui/Button"
import { T } from "~/ui/Text"

export type WeekPane = {
  planner: WeekPlanner | null
  /** Why the week couldn't load, if it couldn't. */
  error: string
  retry: () => void
  planMode: PlanMode
  setPlanMode: (mode: PlanMode) => void
  /** On to the last screen without planning (the bell asks later). */
  skip: () => void
}

export const WeekPaneContext = createContext<WeekPane | null>(null)

export function WeekStep() {
  const pane = useContext(WeekPaneContext)
  const { color } = useArea()
  if (!pane) return null
  const { planner } = pane
  return (
    <View style={styles.step}>
      {planner ? (
        <PlannerBody planner={planner} />
      ) : pane.error ? (
        <View style={[areaCard(color), styles.status]}>
          <T v="sm" c={colors.destructive} accessibilityRole="alert">
            {pane.error}
          </T>
          <Button variant="outline" onPress={pane.retry}>
            Try again
          </Button>
        </View>
      ) : (
        <View style={styles.status} accessibilityLabel="Loading your week">
          <ActivityIndicator color={color} />
        </View>
      )}
      {planner?.stepIndex === 0 ? (
        <Animated.View entering={rise(4)} style={styles.mode}>
          <CardHeading title="Hub reminders" />
          <AreaSegmented<PlanMode>
            label="Hub reminders"
            value={pane.planMode}
            onChange={pane.setPlanMode}
            options={[{ value: "guide", label: "Guide me" }, { value: "self", label: "I’ll plan myself" }]}
          />
          <T size={13} c="#aab5bf">
            {pane.planMode === "guide" ? "Show planning reminders and missed days on the Hub." : "Keep reminders in notifications only."}
          </T>
        </Animated.View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingTop: 16, gap: 12, paddingBottom: sp(6) },
  status: { gap: sp(3), alignItems: "center", paddingVertical: sp(16) },
  mode: { gap: sp(2.5), marginTop: 6 },
})
