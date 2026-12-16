import { format, parseISO } from "date-fns"
import Svg, { Circle, Line, Path } from "react-native-svg"
import { barSheen, inset } from "~/features/hub/glass"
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
  rise,
  useArea,
  useWizard,
} from "~/features/onboarding/parts"
import { colors, px, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/* ─── phase ──────────────────────────────────────────────── */

const PHASES: Record<CalorieGoalMode, { title: string; description: string; rule: string }> = {
  cut: {
    title: "Cut",
    description: "Lose fat while preserving muscle.",
    rule: "At or below your calorie target.",
  },
  maintain: {
    title: "Maintain",
    description: "Hold your weight and train well.",
    rule: "Within 5% of your calorie target.",
  },
  bulk: {
    title: "Bulk",
    description: "Gain muscle on a controlled surplus.",
    rule: "At or above your calorie target.",
  },
}

/** Read order for the cards: down, level, up. */
const PHASE_ORDER: CalorieGoalMode[] = ["cut", "maintain", "bulk"]

/** A directional cue only, never a projected weight or a simulated history. */
function PhaseMark({ mode, selected }: { mode: CalorieGoalMode; selected: boolean }) {
  const { color } = useArea()
  const stroke = selected ? color : "#adb6bf"
  const start = mode === "maintain" ? 23 : mode === "cut" ? 10 : 36
  const end = 46 - start
  return (
    <Svg width={46} height={46} viewBox="0 0 46 46">
      {[10, 23, 36].map((y) => (
        <Line key={y} x1={2} x2={44} y1={y} y2={y} stroke={white(0.18)} strokeDasharray="2 3" />
      ))}
      <Path d={`M3 ${start} C19 ${start} 22 ${end} 40 ${end}`} stroke={stroke} strokeWidth={2.4} fill="none" />
      <Circle cx={40} cy={end} r={6} fill={stroke} fillOpacity={0.18} />
      <Circle cx={40} cy={end} r={3} fill={stroke} />
    </Svg>
  )
}

export function PhaseStep() {
  const { draft, update, prefill } = useWizard()
  const { ink } = useArea()
  const current = prefill.calorieGoalMode
  return (
    <View style={styles.step}>
      <StepHeading step="phase" title="Choose your phase">
        Your phase sets your calorie target and how it counts toward your daily grade.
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
              centered
              glyph={<PhaseMark mode={mode} selected={draft.mode === mode} />}
              title={phase.title}
              description={phase.description}
              badge={current === mode ? <Chip tone="quiet">Current</Chip> : null}
              detail={
                <DetailBlock>
                  <T v="hudLabel" size={10} c="#b2bbc3">Hit your goal</T>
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
      <StepHeading step="weight" title={last ? "Confirm your weight" : "Your current weight"}>
        {last
          ? "Keep your last weigh-in or enter a new one for today."
          : "We use your weight to set calorie and protein targets. A morning weigh-in works best."}
      </StepHeading>

      <Animated.View entering={rise(2)} style={[areaCard(color, true), styles.weightCard]} accessibilityLabel="Weight">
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
                <T size={56} tabular c="#f6f8fa" style={styles.bigNumber}>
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
            <T size={19} w="semibold" c={ink} style={styles.unit}>
              {unit}
            </T>
          </View>
        </View>

        <T size={13} tabular c="#b6c2ca" style={styles.converted}>
          ≈ {(kg ? draft.weight * LB_PER_KG : draft.weight / LB_PER_KG).toFixed(1)} {kg ? "lb" : "kg"}
        </T>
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
        <T size={13} c="#a9b4bf" style={styles.hint}>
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
      <StepHeading step="body" title="Your measurements">
        Sex, age and height help estimate how much energy you burn at rest.
      </StepHeading>

      <Animated.View entering={rise(2)} style={[areaCard(color), styles.sex]}>
        <T v="hudLabel" size={11} style={styles.fieldLabel}>
          Sex
        </T>
        <AreaSegmented
          label="Sex"
          value={draft.sex}
          onChange={(sex) => patch({ sex })}
          options={SEXES.map((sex) => ({ value: sex, label: SEX_LABELS[sex] }))}
        />
        <T size={12} c="#a9b4bf" style={styles.sexNote}>
          Choose the closer match for the calorie formula.
        </T>
      </Animated.View>

      <Animated.View entering={rise(3)} style={[areaCard(color), styles.measureCard]} accessibilityLabel="Age">
        <View style={styles.measureHead}>
          <T v="hudLabel" size={11}>Age</T>
          <View style={styles.measureValue}>
            <T size={24} w="semibold" tabular style={styles.measureNumber}>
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
          <T v="hudLabel" size={11}>Height</T>
          <View style={styles.measureValue}>
            <T size={24} w="semibold" tabular style={styles.measureNumber}>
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
              barSheen,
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
      <StepHeading step="activity" title="Your typical day">
        {steps != null
          ? "We used your step average as a starting point. Include work and workouts, too."
          : "Think about a normal week, including your job, daily steps and workouts."}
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
              badge={suggested === level ? <Chip>Suggested</Chip> : null}
              centered
            />
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingTop: 16, paddingBottom: 28 },
  list: { gap: 11 },
  rule: { marginTop: 3, lineHeight: 19 },
  weightCard: { paddingTop: 20 },
  inset: { paddingHorizontal: 18 },
  weightRow: { marginTop: 30, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 7 },
  bigNumber: { fontFamily: fontFamily.semibold, fontSize: 56, lineHeight: 69, letterSpacing: -2.4, fontVariant: ["tabular-nums"] },
  bigInput: { flexShrink: 1, minWidth: 155, height: 74, padding: 0, color: colors.foreground, borderBottomWidth: 1, borderBottomColor: white(0.25) },
  unit: { letterSpacing: -0.45 },
  converted: { textAlign: "center", marginTop: 2 },
  rulerWell: { ...inset, marginTop: 26, borderTopWidth: 1, borderTopColor: white(0.08), paddingTop: 12 },
  rulerWellTight: { ...inset, marginTop: 10, borderTopWidth: 1, borderTopColor: white(0.06), paddingTop: 6 },
  hint: { marginTop: 14, textAlign: "center" },
  sex: { padding: 16 },
  fieldLabel: { marginBottom: 9 },
  sexNote: { marginTop: 8 },
  measureCard: { marginTop: 12, paddingTop: 14 },
  measureHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3), paddingHorizontal: sp(3.5) },
  measureValue: { flexDirection: "row", alignItems: "baseline" },
  measureNumber: { lineHeight: 29, letterSpacing: -0.8 },
  measureUnit: { marginLeft: sp(1) },
  measureUnitWide: { marginLeft: sp(1.5) },
  meter: { height: sp(7), flexDirection: "row", alignItems: "flex-end", gap: 3 },
  meterBar: { width: 5, borderRadius: 999 },
  stepsLine: { marginBottom: sp(2.5), paddingHorizontal: sp(0.5) },
})
