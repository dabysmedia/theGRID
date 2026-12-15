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
import { Compass, SlidersHorizontal } from "lucide-react-native"
import { createContext, useContext } from "react"
import { ActivityIndicator, StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import type { PlanMode } from "@/lib/week-plan"

import { CardHeading, Chip, ChoiceCard, rise, useArea } from "~/features/onboarding/parts"
import { PlannerBody, type WeekPlanner } from "~/features/plan/WeekPlanner"
import { colors, mutedFg, px, sp } from "~/theme"
import { Button } from "~/ui/Button"
import { Press } from "~/ui/Press"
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
        <View style={styles.status}>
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
          <CardHeading title="How should the hub ask?" />
          <View accessibilityRole="radiogroup" style={styles.choices}>
            <ChoiceCard
              index={5}
              icon={Compass}
              selected={pane.planMode === "guide"}
              onSelect={() => pane.setPlanMode("guide")}
              title="Guide me"
              badge={<Chip>Default</Chip>}
              description="The hub shows what's next: the week to plan, a missed day to sort out. The bell keeps count."
            />
            <ChoiceCard
              index={6}
              icon={SlidersHorizontal}
              selected={pane.planMode === "self"}
              onSelect={() => pane.setPlanMode("self")}
              title="I'll plan myself"
              description="No prompts on the hub. Anything waiting sits quietly in the bell."
            />
          </View>
        </Animated.View>
      ) : null}
      <Press onPress={pane.skip} hitSlop={10} pressedOpacity={0.7} style={styles.skip} accessibilityLabel="Skip planning for now">
        <T size={px(12)} w="semibold" c={mutedFg(0.75)}>
          Skip for now
        </T>
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { gap: sp(2), paddingBottom: sp(6) },
  status: { gap: sp(3), alignItems: "center", paddingVertical: sp(16) },
  mode: { gap: sp(2.5), marginTop: -sp(2) },
  choices: { gap: sp(2) },
  skip: { alignSelf: "center", paddingVertical: sp(2) },
})
