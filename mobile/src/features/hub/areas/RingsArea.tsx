/**
 * The three instrument rings. Each is a shortcut that glides to its own area
 * further down the feed. Port of the "Calories, steps and sleep" FeedSection
 * in WeeklyHero.tsx. A ring whose area the reader has switched off is left out
 * (it would have nowhere to go); with all three off the row goes too.
 */
import { Flame, Footprints, Moon } from "lucide-react-native"
import { useEffect, type ReactNode } from "react"
import { StyleSheet, View, useWindowDimensions } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated"

import { TRACKING_TARGET_DEFAULTS } from "@/lib/tracking-targets"
import { isVacationBlockingCalendarDay } from "@/lib/vacation-mode"

import { useDashboard } from "~/features/hub/data"
import { FeedSection, useFocusSection } from "~/features/hub/feed/Feed"
import { useHubLayout } from "~/features/hub/layout/hubLayout"
import { ProgressRing } from "~/features/hub/ProgressRing"
import { useUser } from "~/session/SessionContext"
import { useActiveDate } from "~/state/ActiveDate"
import { accents, rem, sp } from "~/theme"
import { easeOut, useMotionReduced } from "~/ui/motion"

export function RingsArea() {
  const { data } = useDashboard()
  const { activeDate } = useActiveDate()
  const user = useUser()
  const focus = useFocusSection()
  const { height } = useWindowDimensions()
  const { shows, ready } = useHubLayout()
  const calories = shows("food")
  const steps = shows("steps")
  const sleep = shows("sleep")

  // The web app's --hub-ring-size: clamp(4.5rem, 11svh, 6rem).
  const size = Math.max(rem(4.5), Math.min(height * 0.11, rem(6)))
  const iconSize = sp(4)
  const vacation = isVacationBlockingCalendarDay(user.vacationResumeDate, activeDate)

  return (
    <FeedSection label="Calories, steps and sleep" show={ready && (calories || steps || sleep)}>
      <View style={styles.row}>
        {calories && (
          <RingPop index={0}>
            <ProgressRing
              value={data.calories.todayValue}
              max={data.calories.goal ?? TRACKING_TARGET_DEFAULTS.calories}
              label="Calories"
              unit="cal"
              color={accents.calories}
              icon={<Flame size={iconSize} color={accents.calories} />}
              size={size}
              disabled={vacation}
              centerLabel="—"
              onPress={() => focus("Food")}
              accessibilityLabel="Go to food"
              index={0}
            />
          </RingPop>
        )}
        {steps && (
          <RingPop index={1}>
            <ProgressRing
              value={data.steps.todayValue}
              max={data.steps.goal ?? TRACKING_TARGET_DEFAULTS.steps}
              label="Steps"
              unit="steps"
              color={accents.steps}
              icon={<Footprints size={iconSize} color={accents.steps} />}
              size={size}
              onPress={() => focus("Steps")}
              accessibilityLabel="Go to steps"
              index={1}
            />
          </RingPop>
        )}
        {sleep && (
          <RingPop index={2}>
            <ProgressRing
              value={data.sleep.todayValue}
              max={data.sleep.goal ?? TRACKING_TARGET_DEFAULTS.sleep}
              label="Sleep"
              unit="hrs"
              color={accents.sleepRing}
              icon={<Moon size={iconSize} color={accents.sleepRing} />}
              size={size}
              onPress={() => focus("Sleep", { open: true })}
              accessibilityLabel="Go to sleep"
              index={2}
            />
          </RingPop>
        )}
      </View>
    </FeedSection>
  )
}

/**
 * The web's `animate-ring-pop` with `stagger-1/2/3`: each ring swells from
 * 82% to 106% and settles at full size, 550ms on its ease-out, 45ms apart.
 */
function RingPop({ index, children }: { index: number; children: ReactNode }) {
  const reduced = useMotionReduced()
  const scale = useSharedValue(reduced ? 1 : 0.82)
  useEffect(() => {
    scale.value = reduced
      ? 1
      : withDelay(
          45 * (index + 1),
          withSequence(
            // The keyframe's 65% stop at 1.06, each leg on the same curve.
            withTiming(1.06, { duration: 358, easing: easeOut }),
            withTiming(1, { duration: 192, easing: easeOut }),
          ),
        )
  }, [index, reduced, scale])
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return <Animated.View style={animated}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-around", paddingVertical: sp(1) },
})
