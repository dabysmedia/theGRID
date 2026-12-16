/** The daily target, its inputs and the macro editor. */
import { barSheen, glassControl } from "~/features/hub/glass"
import { Flame, Minus, Plus, RotateCcw } from "lucide-react-native"
import { useEffect, useId, useState } from "react"
import { StyleSheet, TextInput, View, useWindowDimensions } from "react-native"
import Animated, {
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, Stop } from "react-native-svg"

import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"
import { LB_PER_KG } from "@/lib/entry-limits"
import {
  KCAL_PER_G,
  PACES,
  PACE_LABELS,
  PACE_PERCENT_PER_WEEK,
  TARGET_LIMITS,
  applyMacroEdit,
  macroCalorieShares,
  validateMacroTargets,
  type MacroKey,
} from "@/lib/onboarding/nutrition"
import type { DerivedPlan } from "@/lib/onboarding/wizard"

import { DIAL_TICK, GOAL_LINE, MACRO_COLOR, MACRO_LABEL, MACRO_LETTER, MACRO_ORDER } from "~/features/onboarding/areas"
import {
  AreaSegmented,
  CardHeading,
  Chip,
  NumberStepper,
  Reading,
  RoundButton,
  StepHeading,
  Tick,
  areaCard,
  relaxed,
  rise,
  stepOnGrid,
  useArea,
  useWizard,
} from "~/features/onboarding/parts"
import { colors, px, radius, rem, sp, wash, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { ease } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

function signed(value: number, digits = 0): string {
  const abs = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return value < 0 ? `−${abs}` : value > 0 ? `+${abs}` : abs
}

/* ─── dial ───────────────────────────────────────────────── */

const DIAL_RADIUS = 50
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS

/** The tick marks round a dial, as on the grade emblem. */
function DialTicks() {
  return (
    <>
      {Array.from({ length: 40 }, (_, index) => (
        <Line
          key={index}
          x1={60}
          y1={2}
          x2={60}
          y2={index % 5 === 0 ? 6.5 : 4.5}
          stroke={DIAL_TICK}
          strokeWidth={index % 5 === 0 ? 1 : 0.6}
          opacity={index % 5 === 0 ? 0.5 : 0.25}
          transform={`rotate(${index * 9} 60 60)`}
        />
      ))}
    </>
  )
}

/* ─── calorie dial ───────────────────────────────────────── */

/**
 * The daily target as a dial: the arc is what you eat, the amber notch is what
 * you burn. On a cut the arc stops short of the notch; on a bulk it runs past.
 */
function CalorieDial({ calories, maintenance, onChange }: { calories: number; maintenance: number; onChange: (value: number) => void }) {
  const { color } = useArea()
  const gradientId = "obDial" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [text, setText] = useState<string | null>(null)
  const { min, max } = TARGET_LIMITS.calories
  const { width } = useWindowDimensions()
  const size = Math.max(124, Math.min(width - 202, 190))
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  const parse = (raw: string) => {
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? Math.round(parsed) : null
  }
  const commit = () => {
    if (text == null) return
    const parsed = parse(text)
    if (parsed != null) onChange(clamp(parsed))
    setText(null)
  }
  const bump = (direction: 1 | -1) => {
    haptic("select")
    onChange(clamp(stepOnGrid(calories, 25, direction)))
  }

  const scale = Math.max(calories, maintenance, 1)
  const lit = Math.min(1, calories / scale)
  // Angle of the maintenance notch, measured the way the arc is drawn (the dial is turned a quarter back).
  const notch = (Math.min(1, maintenance / scale) * 360 * Math.PI) / 180
  const notchPoint = (r: number) => ({ x: 60 + r * Math.cos(notch), y: 60 + r * Math.sin(notch) })
  const inner = notchPoint(DIAL_RADIUS - 6.5)
  const outer = notchPoint(DIAL_RADIUS + 6.5)

  const fill = useSharedValue(0)
  useEffect(() => {
    fill.value = withDelay(160, withTiming(lit, { duration: 900, easing: ease, reduceMotion: ReduceMotion.System }))
  }, [fill, lit])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: DIAL_CIRCUMFERENCE * (1 - fill.value) }))
  const shown = calories.toLocaleString("en-US")

  return (
    <View style={styles.dialRow}>
      <RoundButton icon={Minus} size={sp(11)} disabled={calories <= min} onPress={() => bump(-1)} accessibilityLabel="Decrease Daily calories" />

      <View style={{ width: size, height: size }}>
        <View style={[styles.dialGlow, { backgroundImage: `radial-gradient(circle, ${wash(color, 24)} 0%, ${wash(color, 0)} 70%)` }]} />
        <Svg width={size} height={size} viewBox="0 0 120 120" style={styles.rotated}>
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={1} />
              <Stop offset="1" stopColor={color} stopOpacity={0.55} />
            </LinearGradient>
          </Defs>
          <DialTicks />
          <Circle cx={60} cy={60} r={DIAL_RADIUS} fill="none" stroke={white(0.07)} strokeWidth={7} />
          <AnimatedCircle
            cx={60}
            cy={60}
            r={DIAL_RADIUS}
            fill="none"
            stroke={color}
            strokeOpacity={0.16}
            strokeWidth={12}
            strokeLinecap="round"
            strokeDasharray={DIAL_CIRCUMFERENCE}
            animatedProps={arc}
          />
          <AnimatedCircle
            cx={60}
            cy={60}
            r={DIAL_RADIUS}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={DIAL_CIRCUMFERENCE}
            animatedProps={arc}
          />
          <Line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke={GOAL_LINE} strokeOpacity={0.35} strokeWidth={5} strokeLinecap="round" />
          <Line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke={GOAL_LINE} strokeWidth={2} strokeLinecap="round" />
        </Svg>
        <View style={styles.dialCenter}>
          <Flame size={sp(4)} color={color} strokeWidth={2} />
          {text == null ? (
            <Press
              onPress={() => setText(String(calories))}
              feedback={false}
              pressedOpacity={0.6}
              pressedScale={1}
              accessibilityLabel={`Daily calories: ${shown} cal. Tap to type a value.`}
              style={styles.dialValue}
            >
              <Tick value={calories}>
                <T size={size * 0.19} w="bold" tabular style={styles.dialNumber} maxFontSizeMultiplier={1.1}>
                  {shown}
                </T>
              </Tick>
            </Press>
          ) : (
            <TextInput
              autoFocus
              accessibilityLabel="Daily calories"
              value={text}
              onChangeText={(raw) => {
                const clean = raw.replace(/[^\d.]/g, "")
                setText(clean)
                const parsed = parse(clean)
                if (parsed != null && parsed >= min && parsed <= max) onChange(parsed)
              }}
              onBlur={commit}
              onSubmitEditing={commit}
              selectTextOnFocus
              keyboardType="number-pad"
              returnKeyType="done"
              keyboardAppearance="dark"
              selectionColor={color}
              style={styles.dialInput}
            />
          )}
          <T v="hudUnit" style={styles.dialUnit}>
            cal a day
          </T>
        </View>
      </View>

      <RoundButton icon={Plus} size={sp(11)} disabled={calories >= max} onPress={() => bump(1)} accessibilityLabel="Increase Daily calories" />
    </View>
  )
}

/* ─── plan ───────────────────────────────────────────────── */

export function PlanStep() {
  const { draft, update, plan } = useWizard()

  useEffect(() => {
    if (!draft.planRevealed) update({ planRevealed: true })
  }, [draft.planRevealed, update])

  if (!plan || !draft.mode) {
    return (
      <View style={styles.step}>
        <StepHeading step="plan" title="A few answers are missing">
          Go back and finish the earlier steps, then your plan will be worked out here.
        </StepHeading>
      </View>
    )
  }

  return <PlanReveal plan={plan} mode={draft.mode} />
}

/** The macro split bar: each share grows in, then glides when the numbers change. */
function MacroBar({ shares }: { shares: Record<MacroKey, number> }) {
  return (
    <View style={styles.macroBar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {MACRO_ORDER.map((macro, index) => (
        <MacroShare key={macro} share={Math.max(shares[macro], 0.02)} color={MACRO_COLOR[macro]} index={index} />
      ))}
    </View>
  )
}

function MacroShare({ share, color, index }: { share: number; color: string; index: number }) {
  const grow = useSharedValue(0)
  const flex = useSharedValue(share)
  useEffect(() => {
    grow.value = withDelay(240 + index * 90, withTiming(1, { duration: 720, easing: ease, reduceMotion: ReduceMotion.System }))
  }, [grow, index])
  useEffect(() => {
    flex.value = withTiming(share, { duration: 520, easing: ease, reduceMotion: ReduceMotion.System })
  }, [flex, share])
  const style = useAnimatedStyle(() => ({ flexGrow: flex.value, transform: [{ scaleX: grow.value }] }))
  return <Animated.View style={[styles.macroShare, barSheen, { backgroundColor: color, transformOrigin: "left" }, style]} />
}

function PlanReveal({ plan, mode }: { plan: DerivedPlan; mode: CalorieGoalMode }) {
  const { draft, update, prefill } = useWizard()
  const { color } = useArea()
  const { width } = useWindowDimensions()
  const { targets } = plan
  const shares = macroCalorieShares(targets)
  const targetError = validateMacroTargets(targets)
  const unitLabel = prefill.weightUnit === "kg" ? "kg" : "lb"
  const perWeek = prefill.weightUnit === "kg" ? plan.target.lbPerWeek / LB_PER_KG : plan.target.lbPerWeek
  const gap = targets.calories - plan.maintenanceKcal

  const edit = (field: "calories" | MacroKey, value: number) => update({ customTargets: applyMacroEdit(targets, { field, value }) })

  const savedCalories = prefill.targets.calories
  const offerSaved = savedCalories != null && !plan.edited && Math.abs(savedCalories - plan.recommended.calories) >= 25

  return (
    <View style={styles.step}>
      <StepHeading step="plan" title="Your daily targets" />
      <Animated.View entering={rise(1)} style={areaCard(color, true)}>
        {/* What you eat */}
        <View style={styles.section} accessibilityLabel="Daily target">
          <View style={styles.sectionHead}>
            <T v="hudTitle" c="#ffad89" style={styles.phase}>{mode} · {width < 380 ? "Target" : "Daily calories"}</T>
            {plan.edited ? <Chip tone="quiet">Edited</Chip> : <Chip>Recommended</Chip>}
          </View>
          <View style={styles.dialWrap}>
            <CalorieDial calories={targets.calories} maintenance={plan.maintenanceKcal} onChange={(value) => edit("calories", value)} />
          </View>
          <View style={styles.gapLine}>
            <Tick value={targets.calories}>
              <T v="xs" w="medium" style={styles.center}>
                {gap === 0 ? "At maintenance" : `${Math.abs(gap).toLocaleString("en-US")} cal ${gap < 0 ? "under" : "over"} maintenance`}
              </T>
            </Tick>
            {mode !== "maintain" && !plan.edited ? (
              <T v="xs" c="#b8bec6">
                {"  "}
                {signed(perWeek, 1)} {unitLabel} a week
              </T>
            ) : null}
          </View>
          <View style={styles.notchKey}>
            <View style={[styles.notchSwatch, { backgroundColor: GOAL_LINE }]} />
            <T size={12} c="#b7c2ce">Maintenance · {plan.maintenanceKcal.toLocaleString("en-US")} cal</T>
          </View>
          {plan.target.limited && !plan.edited ? (
            <T size={px(11)} c={colors.mutedForeground} style={[styles.center, styles.limited]}>
              Your recommended deficit is capped at 25% of maintenance.
            </T>
          ) : null}
        </View>

        <View style={[styles.section, styles.divided]}>
          <CardHeading title="Macros">
            <Reading>
              {MACRO_ORDER.map((macro, index) => (
                <T key={macro} size={px(11)} c={colors.mutedForeground}>
                  {index > 0 ? " · " : null}
                  <T size={px(11)} w="semibold" tabular>
                    {targets[macro]}
                  </T>{" "}
                  <T size={px(11)} w="bold" c={MACRO_COLOR[macro]}>
                    {MACRO_LETTER[macro]}
                  </T>
                </T>
              ))}
            </Reading>
          </CardHeading>

          <MacroBar shares={shares} />
        </View>
        {/* How fast */}
        {mode !== "maintain" ? (
          <View style={[styles.section, styles.divided]}>
            <T v="hudLabel" size={11} style={styles.paceLabel}>
              {mode === "cut" ? "How fast to lose" : "How fast to gain"}
            </T>
            <AreaSegmented
              label="Pace"
              value={draft.pace}
              onChange={(pace) => update({ pace, customTargets: null })}
              options={PACES.map((pace) => ({
                value: pace,
                label: PACE_LABELS[pace],
                sub: `${PACE_PERCENT_PER_WEEK[mode][pace]}% a week`,
              }))}
            />
          </View>
        ) : null}

      </Animated.View>

      <Animated.View entering={rise(2)} style={[areaCard(color), styles.macros]} accessibilityLabel="Daily targets">
        <CardHeading title="Adjust macros"><Reading>Grams per day</Reading></CardHeading>
        <View style={styles.macroList}>
          {MACRO_ORDER.map((macro, index) => (
            <View key={macro} style={[styles.macroRow, index > 0 && styles.macroDivider]}>
              {width >= 370 && <View style={[styles.letter, { borderColor: `${MACRO_COLOR[macro]}40`, backgroundColor: `${MACRO_COLOR[macro]}14` }]}>
                <T v="xs" w="bold" c={MACRO_COLOR[macro]}>
                  {MACRO_LETTER[macro]}
                </T>
              </View>}
              <View style={styles.macroText}>
                <T size={15} w="semibold" c={width < 370 ? MACRO_COLOR[macro] : colors.foreground} style={styles.macroName}>
                  {MACRO_LABEL[macro]}
                </T>
                <T size={px(11)} tabular c="#9faab5" style={styles.macroSub}>
                  {Math.round(shares[macro] * 100)}% ·{" "}
                  {macro === "protein" && plan.weightLb > 0
                    ? `${(targets[macro] * (prefill.weightUnit === "kg" ? LB_PER_KG : 1) / plan.weightLb).toFixed(2)} g/${unitLabel}`
                    : `${(targets[macro] * KCAL_PER_G[macro]).toLocaleString("en-US")} cal`}
                </T>
              </View>
              <NumberStepper
                style={styles.stepper}
                label={MACRO_LABEL[macro]}
                unit="g"
                value={targets[macro]}
                onChange={(value) => edit(macro, value)}
                step={5}
                min={TARGET_LIMITS[macro].min}
                max={TARGET_LIMITS[macro].max}
              />
            </View>
          ))}
        </View>

        {targetError ? (
          <T v="xs" c={colors.destructive} accessibilityRole="alert" style={styles.error}>
            {targetError}
          </T>
        ) : null}

        <View style={styles.macroFoot}>
          {plan.edited ? (
            <Press onPress={() => update({ customTargets: null })} style={styles.pillLink} pressedScale={0.96}>
              <RotateCcw size={sp(3)} color={colors.mutedForeground} strokeWidth={2} />
              <T size={12} w="medium" c="#cbd4dc">
                Back to recommended
              </T>
            </Press>
          ) : (
            <T size={12} c="#abb5bf">Tap a number to type a value.</T>
          )}
          {offerSaved && savedCalories != null ? (
            <Press onPress={() => edit("calories", savedCalories)} style={styles.pillLink} pressedScale={0.96}>
              <T size={12} w="medium" c="#cbd4dc">
                Keep my current {savedCalories.toLocaleString("en-US")} cal
              </T>
            </Press>
          ) : null}
        </View>
      </Animated.View>
      <Animated.View entering={rise(3)} style={[areaCard(GOAL_LINE), styles.maintenanceCard]}>
        {/* What you burn */}
        <View style={styles.section} accessibilityLabel="Maintenance calories">
          <View style={styles.sectionHead}>
            <T v="hudLabel" size={11}>Maintenance</T>
            <Chip tone={plan.source === "measured" ? "area" : "quiet"}>{plan.source === "measured" ? "Measured" : "Estimated"}</Chip>
          </View>
          <View style={styles.maintenanceRow}>
            <T size={rem(1.75)} w="semibold" tabular style={styles.maintenance}>
              {plan.maintenanceKcal.toLocaleString("en-US")}
            </T>
            <T v="xs" c={colors.mutedForeground}>
              cal a day
            </T>
          </View>
          <T v="xs" c={colors.mutedForeground} style={styles.explain}>
            {plan.source === "measured" && plan.measured
              ? `Based on ${plan.measured.completeDays} days of food logs and your weight trend.`
              : "Estimated from your resting metabolism and activity using the Mifflin-St Jeor equation."}
          </T>
          {plan.measured ? (
            <AreaSegmented
              style={styles.sourcePick}
              label="Maintenance source"
              value={plan.source}
              onChange={(source) => update({ maintenanceSource: source, customTargets: null })}
              options={[
                {
                  value: "measured" as const,
                  label: "Your data",
                  sub: `${(Math.round(plan.measured.kcal / 10) * 10).toLocaleString("en-US")} cal`,
                },
                { value: "formula" as const, label: "Formula", sub: `${plan.formulaKcal.toLocaleString("en-US")} cal` },
              ]}
            />
          ) : null}
        </View>

      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingTop: 16, paddingBottom: 28 },
  maintenanceCard: { marginTop: 12 },
  rotated: { transform: [{ rotate: "-90deg" }] },
  dialGlow: { position: "absolute", top: "14%", left: "14%", right: "14%", bottom: "14%", borderRadius: 999 },
  dialCenter: { ...absoluteFill, alignItems: "center", justifyContent: "center" },
  dialRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", gap: 4 },
  dialValue: { marginTop: sp(1), paddingHorizontal: sp(1), borderRadius: radius.lg },
  dialNumber: { lineHeight: 38, letterSpacing: -1 },
  dialInput: {
    marginTop: sp(1),
    width: 90,
    height: sp(9),
    padding: 0,
    borderBottomWidth: 1,
    borderBottomColor: white(0.25),
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: rem(1.75),
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  dialUnit: { marginTop: 2 },
  section: { padding: sp(3.5) },
  divided: { borderTopWidth: 1, borderTopColor: white(0.07) },
  phase: { flexShrink: 1 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  maintenanceRow: { marginTop: sp(1.5), flexDirection: "row", alignItems: "baseline", gap: sp(1.5) },
  maintenance: { lineHeight: rem(1.75), letterSpacing: rem(1.75) * -0.025 },
  explain: { marginTop: sp(2), lineHeight: relaxed(rem(0.75)) },
  sourcePick: { marginTop: sp(3) },
  paceLabel: { marginBottom: sp(2) },
  dialWrap: { marginTop: sp(3) },
  gapLine: { marginTop: sp(3), flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "baseline" },
  center: { textAlign: "center" },
  notchKey: { marginTop: sp(1), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(1.5) },
  notchSwatch: { width: sp(2.5), height: 2, borderRadius: 999 },
  limited: { marginTop: sp(2), lineHeight: relaxed(px(11)) },
  macros: { marginTop: sp(2.5), padding: sp(3.5) },
  macroBar: { marginTop: sp(3), height: 9, flexDirection: "row", gap: 3 },
  macroShare: { flexBasis: 0, minWidth: 0, borderRadius: 999 },
  macroList: { marginTop: sp(3) },
  macroRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: sp(2.5) },
  macroDivider: { borderTopWidth: 1, borderTopColor: white(0.06) },
  letter: { width: sp(8), height: sp(8), borderRadius: radius.lg, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  macroText: { flex: 1, minWidth: 0 },
  macroName: { lineHeight: rem(0.875) * 1.25 },
  macroSub: { marginTop: sp(0.5) },
  stepper: { width: "53%", minWidth: 135, maxWidth: 180 },
  error: { marginTop: sp(1) },
  macroFoot: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: sp(2),
    rowGap: sp(1),
    borderTopWidth: 1,
    borderTopColor: white(0.06),
    paddingTop: sp(2.5),
  },
  pillLink: { ...glassControl("#8b99a6"), minHeight: 44, flexDirection: "row", alignItems: "center", gap: sp(1), paddingHorizontal: sp(1.5), borderRadius: radius.lg },
})
