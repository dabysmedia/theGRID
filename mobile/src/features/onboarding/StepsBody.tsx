/**
 * Phase, weight, body and activity. Port of src/components/onboarding/StepsBody.tsx.
 */
import { format, parseISO } from "date-fns"
import { Scale, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import Animated from "react-native-reanimated"

import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"
import { LB_PER_KG, WEIGH_IN_MAX_LB, WEIGH_IN_MIN_LB } from "@/lib/entry-limits"
import {
  ACTIVITY_LEVELS,
  ACTIVITY_LEVEL_DEFINITIONS,
  AGE_MAX_YEARS,
  AGE_MIN_YEARS,
  CM_PER_INCH,
  SEXES,
  formatHeight,
  suggestActivityLevel,
  type Sex,
} from "@/lib/onboarding/nutrition"

import { RulerPicker } from "~/features/onboarding/RulerPicker"
import {
  AreaSegmented,
  CardHeading,
  Chip,
  ChoiceCard,
  DetailBlock,
  Reading,
  StepHeading,
  areaCard,
  extraLight,
  rise,
  useArea,
  useWizard,
} from "~/features/onboarding/parts"
import { colors, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/* ─── phase ──────────────────────────────────────────────── */

const PHASES: Record<CalorieGoalMode, { icon: LucideIcon; title: string; description: string; rule: string }> = {
  cut: {
    icon: TrendingDown,
    title: "Cut",
    description: "Lose fat and keep the muscle you have.",
    rule: "Eating at or under your target counts as a hit.",
  },
  maintain: {
    icon: Scale,
    title: "Maintain",
    description: "Hold your weight and train well.",
    rule: "Landing within 5% of your target counts as a hit.",
  },
  bulk: {
    icon: TrendingUp,
    title: "Bulk",
    description: "Gain muscle on a controlled surplus.",
    rule: "Eating at or over your target counts as a hit.",
  },
}

/** Read order for the cards: down, level, up. */
const PHASE_ORDER: CalorieGoalMode[] = ["cut", "maintain", "bulk"]

export function PhaseStep() {
  const { draft, update, prefill } = useWizard()
  const { ink } = useArea()
  const current = prefill.calorieGoalMode
  return (
    <View style={styles.step}>
      <StepHeading step="phase" title="What phase are you in?">
        This decides which side of your calorie target counts as a good day. You can switch phases whenever your goal
        changes.
      </StepHeading>
      <View accessibilityRole="radiogroup" accessibilityLabel="Phase" style={styles.list}>
        {PHASE_ORDER.map((mode, index) => {
          const phase = PHASES[mode]
          return (
            <ChoiceCard
              key={mode}
              index={2 + index}
              selected={draft.mode === mode}
              // Changing phase changes the recommendation, so hand-edited numbers reset.
              onSelect={() => update({ mode, customTargets: null })}
              icon={phase.icon}
              title={phase.title}
              description={phase.description}
              badge={current === mode ? <Chip tone="quiet">Current</Chip> : null}
              detail={
                <DetailBlock>
                  <T v="hudMicro">How a day is scored</T>
                  <T v="xs" c={ink} style={styles.rule}>
                    {phase.rule}
                  </T>
                </DetailBlock>
              }
            />
          )
        })}
      </View>
    </View>
  )
}

/* ─── weight ─────────────────────────────────────────────── */

function formatWeighInDate(ymd: string): string {
  try {
    return format(parseISO(ymd), "MMM d")
  } catch {
    return ymd
  }
}

export function WeightStep() {
  const { draft, update, prefill } = useWizard()
  const { color, ink } = useArea()
  const [typing, setTyping] = useState<string | null>(null)
  const kg = prefill.weightUnit === "kg"
  const unit = kg ? "kg" : "lbs"
  const spoken = kg ? "kilograms" : "pounds"
  const min = kg ? Math.ceil(WEIGH_IN_MIN_LB / LB_PER_KG) : WEIGH_IN_MIN_LB
  const max = kg ? Math.floor(WEIGH_IN_MAX_LB / LB_PER_KG) : WEIGH_IN_MAX_LB
  const last = prefill.weight
  const changed = last != null && Math.abs(last.value - draft.weight) >= 0.05

  const setWeight = (weight: number) => update({ weight, customTargets: null })
  const parse = (raw: string) => {
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? Math.round(parsed * 10) / 10 : null
  }
  const commitTyped = () => {
    if (typing == null) return
    const parsed = parse(typing)
    if (parsed != null) setWeight(Math.round(Math.max(min, Math.min(max, parsed)) * 10) / 10)
    setTyping(null)
  }

  return (
    <View style={styles.step}>
      <StepHeading step="weight" title={last ? "Is this still your weight?" : "What do you weigh right now?"}>
        {last
          ? "This is your latest weigh-in. Confirm it, or slide to today's number and it will be logged."
          : "Your calorie and protein numbers start from this. A morning weight is the most reliable."}
      </StepHeading>

      <Animated.View entering={rise(2)} style={[areaCard(color), styles.weightCard]} accessibilityLabel="Weight">
        <View style={styles.inset}>
          <CardHeading
            title={last ? (changed ? "New weigh-in · today" : `Last weigh-in · ${formatWeighInDate(last.date)}`) : "First weigh-in"}
          >
            {last && changed ? (
              <Press onPress={() => setWeight(last.value)} hitSlop={10} pressedOpacity={0.6} pressedScale={1}>
                <T size={px(11)} w="semibold" c={ink}>
                  Back to {last.value.toFixed(1)}
                </T>
              </Press>
            ) : null}
          </CardHeading>

          <View style={styles.weightRow}>
            {typing == null ? (
              <Press
                onPress={() => setTyping(draft.weight.toFixed(1))}
                feedback={false}
                pressedOpacity={0.6}
                pressedScale={1}
                accessibilityLabel={`${draft.weight.toFixed(1)} ${spoken}. Tap to type a weight.`}
              >
                <T size={rem(3.25)} tabular c={"rgba(225, 229, 234, 0.9)"} style={styles.bigNumber}>
                  {draft.weight.toFixed(1)}
                </T>
              </Press>
            ) : (
              <TextInput
                autoFocus
                accessibilityLabel={`Weight in ${spoken}`}
                value={typing}
                onChangeText={(raw) => {
                  const clean = raw.replace(/[^\d.]/g, "")
                  setTyping(clean)
                  // Live, so the ruler follows and a step change with the keyboard up keeps it.
                  const parsed = parse(clean)
                  if (parsed != null && parsed >= min && parsed <= max) setWeight(parsed)
                }}
                onBlur={commitTyped}
                onSubmitEditing={commitTyped}
                selectTextOnFocus
                keyboardType="decimal-pad"
                returnKeyType="done"
                keyboardAppearance="dark"
                selectionColor={color}
                style={[styles.bigNumber, styles.bigInput]}
              />
            )}
            <T v="hudUnit" style={styles.unit}>
              {unit}
            </T>
          </View>
        </View>

        <View style={styles.rulerWell}>
          <RulerPicker
            label="Weight"
            valueText={`${draft.weight.toFixed(1)} ${spoken}`}
            value={draft.weight}
            onChange={setWeight}
            min={min}
            max={max}
            step={0.1}
            tickPx={9}
            majorEvery={10}
            midEvery={5}
          />
        </View>
      </Animated.View>

      <Animated.View entering={rise(3)}>
        <T v="hudCaption" style={styles.hint}>
          Drag the scale, or tap the number to type it.
        </T>
      </Animated.View>
    </View>
  )
}

/* ─── body ───────────────────────────────────────────────── */

const SEX_LABELS: Record<Sex, string> = { male: "Male", female: "Female" }

const feetLabel = (value: number) => `${Math.round(value / 12)}′`

export function BodyStep() {
  const { draft, update } = useWizard()
  const { color } = useArea()
  const inches = Math.round(draft.heightCm / CM_PER_INCH)
  const patch = (next: Parameters<typeof update>[0]) => update({ ...next, customTargets: null })

  return (
    <View style={styles.step}>
      <StepHeading step="body" title="A few details for the math">
        Resting metabolism depends on sex, age and height. These are only used to work out your calories.
      </StepHeading>

      <Animated.View entering={rise(2)}>
        <T v="hudMicro" style={styles.fieldLabel}>
          Sex
        </T>
        <AreaSegmented
          label="Sex"
          value={draft.sex}
          onChange={(sex) => patch({ sex })}
          options={SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }))}
        />
        <T v="hudCaption" style={styles.sexNote}>
          The equation only has two settings. Pick the one closer to your hormone profile.
        </T>
      </Animated.View>

      <Animated.View entering={rise(3)} style={[areaCard(color), styles.measureCard, styles.firstMeasure]} accessibilityLabel="Age">
        <View style={styles.measureHead}>
          <T v="hudMicro">Age</T>
          <View style={styles.measureValue}>
            <T v="lg" w="semibold" tabular style={styles.measureNumber}>
              {draft.ageYears}
            </T>
            <T v="xs" c={colors.mutedForeground} style={styles.measureUnit}>
              years
            </T>
          </View>
        </View>
        <View style={styles.rulerWellTight}>
          <RulerPicker
            label="Age"
            valueText={`${draft.ageYears} years`}
            value={draft.ageYears}
            onChange={(ageYears) => patch({ ageYears })}
            min={AGE_MIN_YEARS}
            max={AGE_MAX_YEARS}
            step={1}
            tickPx={16}
            majorEvery={5}
          />
        </View>
      </Animated.View>

      <Animated.View entering={rise(4)} style={[areaCard(color), styles.measureCard]} accessibilityLabel="Height">
        <View style={styles.measureHead}>
          <T v="hudMicro">Height</T>
          <View style={styles.measureValue}>
            <T v="lg" w="semibold" tabular style={styles.measureNumber}>
              {formatHeight(draft.heightCm)}
            </T>
            <T v="xs" c={colors.mutedForeground} style={styles.measureUnitWide}>
              {Math.round(draft.heightCm)} cm
            </T>
          </View>
        </View>
        <View style={styles.rulerWellTight}>
          <RulerPicker
            label="Height"
            valueText={formatHeight(draft.heightCm)}
            value={inches}
            onChange={(value) => patch({ heightCm: value * CM_PER_INCH })}
            min={48}
            max={90}
            step={1}
            tickPx={16}
            majorEvery={12}
            midEvery={6}
            labelEvery={12}
            formatLabel={feetLabel}
          />
        </View>
      </Animated.View>
    </View>
  )
}

/* ─── activity ───────────────────────────────────────────── */

/** Activity drawn as a level meter in the shape of the hub's step bars: one more bar lit per level. */
function LevelMeter({ level, total, selected }: { level: number; total: number; selected: boolean }) {
  const { color } = useArea()
  return (
    <View style={styles.meter}>
      {Array.from({ length: total }, (_, index) => {
        const lit = index < level
        return (
          <View
            key={index}
            style={[
              styles.meterBar,
              {
                height: `${38 + (index / Math.max(total - 1, 1)) * 62}%`,
                backgroundColor: lit ? (selected ? color : `${color}73`) : white(0.09),
                boxShadow: lit && selected ? `0 0 8px ${color}8c` : undefined,
              },
            ]}
          />
        )
      })}
    </View>
  )
}

export function ActivityStep() {
  const { draft, update, prefill } = useWizard()
  const steps = prefill.avgDailySteps
  const suggested = suggestActivityLevel(steps)

  return (
    <View style={styles.step}>
      <StepHeading step="activity" title="How active is a normal day?">
        {steps != null
          ? "Your synced steps picked a starting point. Count your job and your training too, then adjust if it is off."
          : "Count your job, your steps and your training together. Pick the closest fit, not your best week."}
      </StepHeading>

      {steps != null ? (
        <Animated.View entering={rise(2)} style={styles.stepsLine}>
          <CardHeading title="Last 14 days">
            <Reading>
              <T size={px(11)} w="semibold" tabular>
                {steps.toLocaleString("en-US")}
              </T>{" "}
              steps a day
            </Reading>
          </CardHeading>
        </Animated.View>
      ) : null}

      <View accessibilityRole="radiogroup" accessibilityLabel="Activity level" style={styles.list}>
        {ACTIVITY_LEVELS.map((level, index) => {
          const definition = ACTIVITY_LEVEL_DEFINITIONS[level]
          const selected = draft.activity === level
          return (
            <ChoiceCard
              key={level}
              index={3 + index}
              selected={selected}
              onSelect={() => update({ activity: level, customTargets: null })}
              glyph={<LevelMeter level={index + 1} total={ACTIVITY_LEVELS.length} selected={selected} />}
              title={definition.label}
              description={definition.description}
              badge={suggested === level ? <Chip>Matches your steps</Chip> : null}
              centered
            />
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(6) },
  list: { gap: sp(2) },
  rule: { marginTop: sp(1), lineHeight: rem(0.75) * 1.375 },
  weightCard: { paddingTop: sp(3.5) },
  inset: { paddingHorizontal: sp(3.5) },
  weightRow: { marginTop: sp(3), flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: sp(3) },
  bigNumber: {
    fontFamily: extraLight,
    fontSize: rem(3.25),
    lineHeight: rem(3.25),
    letterSpacing: rem(3.25) * -0.025,
    fontVariant: ["tabular-nums"],
  },
  bigInput: {
    minWidth: rem(11),
    height: rem(3.25),
    padding: 0,
    color: colors.foreground,
    borderBottomWidth: 1,
    borderBottomColor: white(0.25),
  },
  unit: { paddingBottom: sp(1.5) },
  rulerWell: { marginTop: sp(4), borderTopWidth: 1, borderTopColor: white(0.06), paddingTop: sp(1) },
  rulerWellTight: { marginTop: sp(2), borderTopWidth: 1, borderTopColor: white(0.06), paddingTop: sp(1) },
  hint: { marginTop: sp(3), paddingHorizontal: sp(0.5) },
  fieldLabel: { marginBottom: sp(2), paddingHorizontal: sp(0.5) },
  sexNote: { marginTop: sp(2), paddingHorizontal: sp(0.5) },
  measureCard: { marginTop: sp(2.5), paddingTop: sp(3.5) },
  firstMeasure: { marginTop: sp(4) },
  measureHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3), paddingHorizontal: sp(3.5) },
  measureValue: { flexDirection: "row", alignItems: "baseline" },
  measureNumber: { lineHeight: rem(1.125), letterSpacing: rem(1.125) * -0.025 },
  measureUnit: { marginLeft: sp(1) },
  measureUnitWide: { marginLeft: sp(1.5) },
  meter: { height: sp(7), flexDirection: "row", alignItems: "flex-end", gap: 3 },
  meterBar: { width: 5, borderRadius: 999 },
  stepsLine: { marginBottom: sp(2.5), paddingHorizontal: sp(0.5) },
})
