/**
 * Training goal, frequency and split. Port of src/components/onboarding/StepsTraining.tsx.
 */
import { BicepsFlexed, Check, HeartPulse, Weight, type LucideIcon } from "lucide-react-native"
import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

import {
  TRAINING_DAYS_MAX,
  TRAINING_DAYS_MIN,
  TRAINING_GOALS,
  TRAINING_GOAL_DEFINITIONS,
  rankSplits,
  recommendSplit,
  resolveStyleForGoal,
  sampleSessions,
  sampleWeek,
  splitReason,
  trainingWeekdays,
  type TrainingGoal,
} from "@/lib/onboarding/training"
import { selectedSplit } from "@/lib/onboarding/wizard"
import { TRAINING_SPLIT_DEFINITIONS } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, type TrainingStyle } from "@/lib/workouts/training-style"

import {
  CardHeading,
  ChoiceCard,
  Chip,
  DetailBlock,
  Reading,
  SessionTiles,
  StepHeading,
  Tick,
  describeWeek,
  heroCard,
  relaxed,
  rise,
  useArea,
  useWizard,
} from "~/features/onboarding/parts"
import { colors, mutedFg, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { ease, easeOut } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/* ─── training goal ──────────────────────────────────────── */

const GOAL_ICONS: Record<TrainingGoal, LucideIcon> = {
  hypertrophy: BicepsFlexed,
  strength: Weight,
  health: HeartPulse,
}

/** What the workout coach will ask for on a style, as three readings. */
function prescriptionOf(style: TrainingStyle): { label: string; value: string }[] {
  const definition = TRAINING_STYLE_DEFINITIONS[style]
  const rules = definition.progressionOverrides
  // Science-Based has no overrides: it runs the coach's defaults and adds sets itself.
  const repMin = rules?.repMin ?? 8
  const repMax = rules?.repMax ?? 12
  return [
    { label: "Sets", value: definition.workingSetTarget != null ? String(definition.workingSetTarget) : "Auto" },
    { label: "Reps", value: repMin === repMax ? String(repMin) : `${repMin}–${repMax}` },
    { label: "RIR", value: String(rules?.targetRir ?? 2) },
  ]
}

export function TrainingGoalStep() {
  const { draft, update, prefill } = useWizard()
  return (
    <View style={styles.step}>
      <StepHeading step="training-goal" title="What are you training for?">
        This sets how the workout coach programs every set: the reps it asks for, how many sets, and how close to
        failure you go.
      </StepHeading>
      <View accessibilityRole="radiogroup" accessibilityLabel="Training goal" style={styles.list}>
        {TRAINING_GOALS.map((goal, index) => {
          const definition = TRAINING_GOAL_DEFINITIONS[goal]
          // A profile already on a style that serves this goal keeps it.
          const style = resolveStyleForGoal(goal, prefill.trainingStyle)
          const keepsStyle = style !== definition.style
          const selected = draft.trainingGoal === goal
          return (
            <ChoiceCard
              key={goal}
              index={2 + index}
              selected={selected}
              // A new goal can change the best split, so the split follows it again.
              onSelect={() => update({ trainingGoal: goal, split: null })}
              icon={GOAL_ICONS[goal]}
              title={definition.label}
              description={definition.description}
              badge={
                <Chip tone={selected ? "area" : "quiet"}>
                  {keepsStyle ? TRAINING_STYLE_DEFINITIONS[style].shortLabel : definition.prescription}
                </Chip>
              }
              detail={
                <DetailBlock>
                  <T v="hudMicro">
                    {keepsStyle
                      ? `Keeps your ${TRAINING_STYLE_DEFINITIONS[style].label} style`
                      : `Coach set to ${TRAINING_STYLE_DEFINITIONS[style].label}`}
                  </T>
                  <View style={styles.readings}>
                    {prescriptionOf(style).map((reading) => (
                      <View key={reading.label} style={styles.reading}>
                        <T v="hudMicro" numberOfLines={1}>
                          {reading.label}
                        </T>
                        <T v="base" w="bold" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.readingValue}>
                          {reading.value}
                        </T>
                      </View>
                    ))}
                  </View>
                </DetailBlock>
              }
            />
          )
        })}
      </View>
    </View>
  )
}

/* ─── frequency ──────────────────────────────────────────── */

const FREQUENCY_NOTE: Record<number, string> = {
  2: "Two solid sessions is enough to keep building. Rest days sit between them.",
  3: "The classic. Every other day, with the weekend free.",
  4: "Two on, one off, two on. Room to recover without long gaps.",
  5: "A serious week. Two rest days keep it sustainable.",
  6: "Six days a week. Sleep and food have to keep up with this.",
}

const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"]

/** A number to pick, set like a day on the hub calendar: a ring marks the choice (`.ob-pick`). */
function DayPick({ option, selected, onPress }: { option: number; selected: boolean; onPress: () => void }) {
  const { color } = useArea()
  return (
    <Press
      onPress={onPress}
      feedback={false}
      pressedScale={0.92}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${option} days`}
      style={[
        styles.pick,
        selected
          ? { borderColor: color, boxShadow: `0 0 16px -3px ${wash(color, 60)}` }
          : { borderColor: "transparent" },
      ]}
    >
      <T v="base" w="semibold" tabular c={selected ? colors.foreground : colors.mutedForeground}>
        {option}
      </T>
    </Press>
  )
}

/** One slot of the week: a lit disc with a check on a training day, a dot on a rest day. */
function WeekMark({ on, label, index }: { on: boolean; label: string; index: number }) {
  const { color } = useArea()
  const lit = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    lit.value = withDelay(index * 28, withTiming(on ? 1 : 0, { duration: 320, easing: ease, reduceMotion: ReduceMotion.System }))
  }, [index, lit, on])
  const bloom = useAnimatedStyle(() => ({ opacity: lit.value, transform: [{ scale: 0.8 + lit.value * 0.24 }] }))
  return (
    <View style={styles.markSlot}>
      <View style={styles.mark}>
        <View style={[styles.markRing, { opacity: on ? 0 : 1 }]}>
          <T size={px(11)} w="bold" c={mutedFg(0.4)}>
            ·
          </T>
        </View>
        <Animated.View
          style={[
            styles.markLit,
            {
              backgroundColor: color,
              backgroundImage: `linear-gradient(160deg, ${tint(color, 62)}, ${color})`,
              boxShadow: `0 0 12px ${wash(color, 38)}`,
            },
            bloom,
          ]}
        >
          <Check size={sp(3.5)} color="#000000" strokeWidth={3} />
        </Animated.View>
      </View>
      <T size={px(10)} w={on ? "semibold" : "regular"} c={on ? colors.foreground : mutedFg(0.65)} numberOfLines={1}>
        {label}
      </T>
    </View>
  )
}

/** One of the six bars under the week: filled up to the chosen frequency. */
function DayBar({ on, index }: { on: boolean; index: number }) {
  const { color } = useArea()
  const fill = useSharedValue(on ? 1 : 0)
  useEffect(() => {
    fill.value = withDelay(index * 40, withTiming(on ? 1 : 0, { duration: 500, easing: easeOut, reduceMotion: ReduceMotion.System }))
  }, [fill, index, on])
  const grow = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }))
  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.barFill, { backgroundColor: color, transformOrigin: "left" }, grow]} />
    </View>
  )
}

export function FrequencyStep() {
  const { draft, update, prefill } = useWizard()
  const { color } = useArea()
  const days = draft.trainingDays
  const trainOn = new Set(trainingWeekdays(days))
  const options = Array.from({ length: TRAINING_DAYS_MAX - TRAINING_DAYS_MIN + 1 }, (_, index) => TRAINING_DAYS_MIN + index)
  const onRotation = prefill.workCycleEnabled
  const period = onRotation ? "rotation" : "week"
  // A rotation has no weekdays: it shows its sessions in order instead.
  const slots = onRotation
    ? Array.from({ length: TRAINING_DAYS_MAX }, (_, index) => ({ label: `S${index + 1}`, on: index < days }))
    : WEEKDAY_LETTERS.map((label, index) => ({ label, on: trainOn.has(index) }))

  return (
    <View style={styles.step}>
      <StepHeading step="frequency" title={`How many days a ${period} can you train?`}>
        Pick what you can keep up in a normal {period}, not your best one. This becomes your workout goal.
      </StepHeading>

      <Animated.View entering={rise(2)}>
        <T v="hudMicro" style={styles.fieldLabel}>
          Days a {period}
        </T>
        <View accessibilityRole="radiogroup" accessibilityLabel={`Training days per ${period}`} style={styles.picks}>
          {options.map((option) => (
            <View key={option} style={styles.pickSlot}>
              <DayPick
                option={option}
                selected={days === option}
                onPress={() => {
                  if (days !== option) haptic("select")
                  update({ trainingDays: option, split: null })
                }}
              />
            </View>
          ))}
        </View>
      </Animated.View>

      {/* The hub's training instrument, showing the week this sets. */}
      <Animated.View entering={rise(3)} style={[heroCard(color), styles.weekCard]} accessibilityLiveRegion="polite">
        <CardHeading title={onRotation ? "Each rotation" : "A normal week"}>
          <Tick value={days}>
            <T size={px(11)} w="semibold" tabular>
              {days}
            </T>
          </Tick>
          <Reading> sessions</Reading>
        </CardHeading>

        <View style={styles.marks} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {slots.map((slot, index) => (
            <WeekMark key={index} on={slot.on} label={slot.label} index={index} />
          ))}
        </View>

        <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: TRAINING_DAYS_MAX }, (_, index) => (
            <DayBar key={index} on={index < days} index={index} />
          ))}
        </View>

        <T v="xs" c={colors.mutedForeground} style={styles.note}>
          {onRotation ? "Counted across your work rotation, so shift days do not break the streak." : FREQUENCY_NOTE[days]}
        </T>
      </Animated.View>
    </View>
  )
}

/* ─── split ──────────────────────────────────────────────── */

export function SplitStep() {
  const { draft, update, prefill } = useWizard()
  const goal = draft.trainingGoal ?? "hypertrophy"
  const days = draft.trainingDays
  const recommended = recommendSplit(days, goal)
  const chosen = selectedSplit(draft)
  const period = prefill.workCycleEnabled ? "rotation" : "week"
  const options = rankSplits(days, goal, period)

  return (
    <View style={styles.step}>
      <StepHeading step="split" title={`${TRAINING_SPLIT_DEFINITIONS[recommended].label} fits ${days} days best`}>
        {splitReason(recommended, days, period)}
      </StepHeading>

      <View accessibilityRole="radiogroup" accessibilityLabel="Training split" style={styles.list}>
        {options.map((option, index) => {
          const definition = TRAINING_SPLIT_DEFINITIONS[option.split]
          // A work rotation has no fixed weekdays, so it shows its sessions in order instead.
          const onRotation = period === "rotation"
          const week = onRotation ? sampleSessions(option.split, days) : sampleWeek(option.split, days)
          const isRecommended = option.fit === "recommended"
          const spoken = onRotation
            ? `Sessions in order: ${week.map((day) => day.focus).join(", ")}`
            : `Sample week: ${describeWeek(week)}`
          return (
            <View key={option.split}>
              {index === 1 ? (
                <Animated.View entering={rise(3)}>
                  <T v="hudMicro" style={styles.orOwn}>
                    Or choose your own
                  </T>
                </Animated.View>
              ) : null}
              <ChoiceCard
                index={2 + index + (index > 0 ? 1 : 0)}
                selected={chosen === option.split}
                onSelect={() => update({ split: option.split === recommended ? null : option.split })}
                title={definition.label}
                description={option.note}
                accessibilityLabel={`${definition.label}. ${option.note}. ${spoken}.`}
                badge={
                  isRecommended ? (
                    <Chip>Recommended</Chip>
                  ) : option.fit === "stretch" ? (
                    <Chip tone="warn">Tough at {days} days</Chip>
                  ) : prefill.returning && prefill.trainingSplit === option.split ? (
                    <Chip tone="quiet">Current</Chip>
                  ) : null
                }
                footer={<SessionTiles week={week} compact={!isRecommended} />}
              />
            </View>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(6) },
  list: { gap: sp(2) },
  readings: { marginTop: sp(2), flexDirection: "row", gap: sp(1.5) },
  reading: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
  },
  readingValue: { marginTop: sp(0.5), lineHeight: rem(1) * 1.25 },
  fieldLabel: { marginBottom: sp(2), paddingHorizontal: sp(0.5) },
  picks: { flexDirection: "row", gap: sp(2) },
  pickSlot: { flex: 1, minWidth: 0, alignItems: "center" },
  pick: {
    width: "100%",
    maxWidth: sp(12),
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 2,
    backgroundColor: white(0.05),
  },
  weekCard: { marginTop: sp(4), padding: sp(3.5) },
  marks: { marginTop: sp(3), flexDirection: "row", gap: sp(1) },
  markSlot: { flex: 1, minWidth: 0, alignItems: "center", gap: sp(1) },
  mark: { width: "100%", maxWidth: sp(9), aspectRatio: 1 },
  markRing: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: white(0.1),
    alignItems: "center",
    justifyContent: "center",
  },
  markLit: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  bars: { marginTop: sp(3), flexDirection: "row", gap: sp(1) },
  bar: { flex: 1, minWidth: 0, height: sp(1.5), overflow: "hidden", borderRadius: 999, backgroundColor: white(0.08) },
  barFill: { flex: 1, borderRadius: 999 },
  note: { marginTop: sp(2.5), minHeight: sp(8), lineHeight: relaxed(rem(0.75)) },
  orOwn: { marginBottom: sp(2), marginTop: sp(4), paddingHorizontal: sp(0.5) },
})
