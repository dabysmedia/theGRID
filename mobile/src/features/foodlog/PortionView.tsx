/**
 * "Food details": the food in a card of the block it goes into, with what
 * else can be done with it (edit a saved food, hide a suggestion, keep a
 * database food), the amount in servings, grams, ounces or pieces (or a tap
 * on half, one, one and a half or two of its usual portion), its nutrition
 * redrawn for that amount, and the button that adds it to the meal with what
 * it comes to. Port of the portion detail in UnifiedFoodSearch.tsx and of
 * PortionMacros.tsx.
 */
import { ChevronDown, Minus, Plus, type LucideIcon } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { ScrollView, StyleSheet, TextInput, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle } from "react-native-reanimated"
import Svg, { Circle } from "react-native-svg"

import {
  convertFoodAmount,
  measurementUnitLabel,
  portionStep,
  type FoodMeasurementUnit,
} from "@/lib/calories/measurements"

import { MACRO_COLOR, ROUND, Tx, blockCardStyle } from "~/features/hub/areas/food/parts"
import { FOOD_PRIMARY, FoodInput, GUTTER, RAISED, SurfaceCard, cleanDecimal, controlStyle } from "~/features/foodlog/parts"
import { FatSecretAttribution } from "~/features/foodlog/FatSecretAttribution"
import { TW_EASE, TintSwap, useTween } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Collapse } from "~/ui/Collapse"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { ease, useTimedValue } from "~/ui/motion"

const UNIT_TAB: Record<FoodMeasurementUnit, string> = { g: "Grams", oz: "Ounces", piece: "Pieces", serving: "Servings" }
/** Parts of the food's usual portion offered as one tap. */
const MULTIPLES = [
  { value: 0.5, label: "½" },
  { value: 1, label: "1" },
  { value: 1.5, label: "1½" },
  { value: 2, label: "2" },
] as const
const RING = sp(28)
const RING_HOLE = 100
const RING_STROKE = (RING - RING_HOLE) / 2

export type PortionBasis = {
  amount: number
  unit: FoodMeasurementUnit
  weightG: number | null
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
}

export function PortionView({
  name,
  subtitle,
  artwork,
  basis,
  amount,
  onAmount,
  unit,
  onUnit,
  unitOptions,
  customWeight,
  onCustomWeight,
  multiplier,
  slotLabel,
  accent,
  actions,
  onConfirm,
  confirmLabel,
  confirmIcon = Plus,
  attribution = false,
}: {
  name: string
  subtitle: string | null
  artwork: ReactNode
  basis: PortionBasis
  amount: string
  onAmount: (value: string) => void
  unit: FoodMeasurementUnit
  onUnit: (unit: FoodMeasurementUnit) => void
  unitOptions: FoodMeasurementUnit[]
  /** Grams in one serving or piece, typed by the user when the food does not say. */
  customWeight: string
  onCustomWeight: (value: string) => void
  /** How many times the food's own nutrition the chosen amount is; null when it cannot be worked out. */
  multiplier: number | null
  slotLabel: string
  /** The colour of the block the food goes into. */
  accent: string
  /** What else can be done with this food, under its name. */
  actions?: ReactNode
  onConfirm: () => void
  /** The button's words when it does not add (a food already in the meal is updated); the calories follow. */
  confirmLabel?: string
  confirmIcon?: LucideIcon
  /** The food's data comes from FatSecret: show their attribution under the numbers. */
  attribution?: boolean
}) {
  const [weightOpen, setWeightOpen] = useState(false)
  const numericAmount = Number(amount)
  const step = portionStep(unit)
  const basisUnitLabel = measurementUnitLabel(basis.unit, 1)
  const scaled = (value: number | null) =>
    value == null || multiplier == null ? null : Math.round(value * multiplier * 10) / 10
  const offersWeight = basis.unit !== "g" && basis.unit !== "oz" && (customWeight !== "" || !basis.weightG)
  const addCalories = scaled(basis.calories)
  const usual = `${Math.round(basis.amount * 100) / 100} ${measurementUnitLabel(basis.unit, basis.amount)}`

  /** Sets the amount to a part of the usual portion, in the unit being used when it converts. */
  function pickMultiple(part: number) {
    const target = basis.amount * part
    const converted = convertFoodAmount(target, basis.unit, unit, basis.weightG)
    if (converted != null) {
      onAmount(String(Math.round(converted * 100) / 100))
    } else {
      onUnit(basis.unit)
      onAmount(String(Math.round(target * 10000) / 10000))
    }
  }

  return (
    <View style={styles.fill}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[blockCardStyle(accent, true), styles.hero]}>
          <View style={styles.head}>
            {artwork}
            <View style={styles.headText}>
              <T v="base" w="semibold" accessibilityRole="header" style={styles.name}>
                {name}
              </T>
              {subtitle ? (
                <Tx size={px(11)} c={mutedFg(0.65)} style={styles.subtitle}>
                  {subtitle}
                </Tx>
              ) : null}
            </View>
          </View>
          {actions ? <View style={styles.actions}>{actions}</View> : null}
        </View>

        {offersWeight ? (
          <View style={styles.weight}>
            <Press
              onPress={() => setWeightOpen((open) => !open)}
              pressedOpacity={0.6}
              accessibilityState={{ expanded: weightOpen }}
              style={styles.weightSummary}
            >
              <Chevron open={weightOpen} />
              <T v="xs" c={colors.mutedForeground}>
                Set grams per {basisUnitLabel}
              </T>
            </Press>
            <Collapse open={weightOpen} lazy duration={240}>
              <View style={styles.weightBody}>
                <View style={styles.weightRow}>
                  <T v="xs" c={colors.mutedForeground} style={styles.fill}>
                    Weight of one {basisUnitLabel} (g)
                  </T>
                  <FoodInput
                    value={customWeight}
                    onChangeText={(text) => onCustomWeight(cleanDecimal(text))}
                    keyboardType="decimal-pad"
                    accessibilityLabel="Grams per serving or piece"
                    accent={accent}
                    style={styles.weightInput}
                  />
                </View>
                <T v="xs" c={colors.mutedForeground}>
                  Use the package label or your food scale.
                </T>
              </View>
            </Collapse>
          </View>
        ) : null}

        <SurfaceCard style={styles.amountCard}>
        {unitOptions.length > 1 ? (
          <View style={[styles.units, controlStyle()]} accessibilityRole="tablist">
            {unitOptions.map((option) => (
              <UnitTab
                key={option}
                label={UNIT_TAB[option]}
                selected={unit === option}
                onPress={() => {
                  const converted = convertFoodAmount(numericAmount, unit, option, basis.weightG)
                  onUnit(option)
                  onAmount(converted == null ? "" : String(Math.round(converted * 10000) / 10000))
                }}
              />
            ))}
          </View>
        ) : null}

        <View style={styles.stepper}>
          <Press
            onPress={() => onAmount(String(Math.max(step, Math.round((numericAmount - step) * 10000) / 10000)))}
            disabled={!Number.isFinite(numericAmount) || numericAmount <= step}
            accessibilityLabel="Decrease portion"
            pressedScale={0.92}
            style={[styles.step, controlStyle()]}
          >
            <Minus size={sp(5)} color={colors.foreground} strokeWidth={2} />
          </Press>
          <View style={styles.amountBox}>
            <TextInput
              value={amount}
              onChangeText={(text) => onAmount(cleanDecimal(text))}
              keyboardType="decimal-pad"
              returnKeyType="done"
              selectTextOnFocus
              keyboardAppearance="dark"
              selectionColor={FOOD_PRIMARY}
              maxFontSizeMultiplier={1.25}
              accessibilityLabel="Portion amount"
              style={styles.amount}
            />
            <T v="hudUnit" style={styles.amountUnit}>
              {measurementUnitLabel(unit, numericAmount)}
            </T>
          </View>
          <Press
            onPress={() =>
              onAmount(String(Math.round(((Number.isFinite(numericAmount) ? numericAmount : 0) + step) * 10000) / 10000))
            }
            accessibilityLabel="Increase portion"
            pressedScale={0.92}
            style={[styles.step, controlStyle()]}
          >
            <Plus size={sp(5)} color={colors.foreground} strokeWidth={2} />
          </Press>
        </View>

        <View style={styles.multiples} accessibilityLabel={`Parts of the usual portion, ${usual}`}>
          <Tx size={px(10)} c={mutedFg(0.55)} numberOfLines={1} style={styles.multiplesLabel}>
            × {usual}
          </Tx>
          {MULTIPLES.map((part) => {
            const selected = multiplier != null && Math.abs(multiplier - part.value) < 0.01
            return (
              <Press
                key={part.value}
                onPress={() => pickMultiple(part.value)}
                feedback="light"
                pressedScale={0.94}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${part.value} times ${usual}`}
                style={[
                  styles.multiple,
                  selected && { borderColor: alpha(accent, 0.45), backgroundColor: alpha(accent, 0.14) },
                ]}
              >
                <Tx size={ui(13)} w="semibold" c={selected ? accent : fg(0.8)} tabular>
                  {part.label}×
                </Tx>
              </Press>
            )
          })}
        </View>
        </SurfaceCard>

        <T v="xs" c={colors.mutedForeground} style={styles.note}>
          Nutrition updates for the amount above.
          {basis.weightG
            ? ` 1 ${measurementUnitLabel(basis.unit === "piece" ? "piece" : "serving", 1)} = ${basis.weightG} g.`
            : ""}
        </T>

        <PortionMacros
          calories={scaled(basis.calories)}
          protein={scaled(basis.protein)}
          carbs={scaled(basis.carbs)}
          fat={scaled(basis.fat)}
        />
        {attribution ? <FatSecretAttribution /> : null}
      </ScrollView>

      <View style={styles.action}>
        <Button color={accent} size="lg" icon={confirmIcon} disabled={multiplier == null || multiplier <= 0} onPress={onConfirm}>
          {`${confirmLabel ?? `Add to ${slotLabel.toLowerCase()}`}${addCalories != null ? ` · ${Math.round(addCalories).toLocaleString()} cal` : ""}`}
        </Button>
      </View>
    </View>
  )
}

/** The weight disclosure's chevron turns as it opens. */
function Chevron({ open }: { open: boolean }) {
  const turn = useTimedValue(open ? 1 : 0, { duration: 240, easing: ease, reduceMotion: ReduceMotion.System })
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${(turn.value - 1) * 90}deg` }] }))
  return (
    <Animated.View style={animated}>
      <ChevronDown size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
    </Animated.View>
  )
}

/** A unit tab; its raised fill and label colour fade over (`transition-colors`, 150ms). */
function UnitTab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const fill = useTimedValue(selected ? 1 : 0, { duration: 150, easing: TW_EASE, reduceMotion: ReduceMotion.System })
  const raised = useAnimatedStyle(() => ({ opacity: fill.value }))
  return (
    <Press onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected }} style={styles.unit}>
      <Animated.View pointerEvents="none" style={[styles.unitSelected, RAISED, raised]} />
      <TintSwap
        on={selected}
        duration={150}
        style={styles.unitLabel}
        render={(active) => (
          <Tx size={px(11)} w="semibold" c={active ? colors.foreground : mutedFg(0.7)} style={styles.unitText}>
            {label}
          </Tx>
        )}
      />
    </Press>
  )
}

/** Colour matches the hub: protein blue, carbs green, fat gold. */
export function PortionMacros({
  calories,
  protein,
  carbs,
  fat,
}: {
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
}) {
  const macros = [
    { name: "Protein", value: protein, energy: (protein ?? 0) * 4, color: MACRO_COLOR.protein },
    { name: "Carbs", value: carbs, energy: (carbs ?? 0) * 4, color: MACRO_COLOR.carbs },
    { name: "Fat", value: fat, energy: (fat ?? 0) * 9, color: MACRO_COLOR.fat },
  ]
  const total = macros.reduce((sum, macro) => sum + macro.energy, 0)
  const complete = macros.every((macro) => macro.value != null && macro.value >= 0)
  const balanced = complete && total > 0
  // A new amount runs the numbers to their new values, and the balance (the
  // bars, `transition-[width] duration-300` on the web, and the ring with them)
  // glides rather than jumps.
  const shownCalories = useTween(calories ?? 0, 300)
  const shownProtein = useTween(protein ?? 0, 300)
  const shownCarbs = useTween(carbs ?? 0, 300)
  const shownFat = useTween(fat ?? 0, 300)
  const proteinShare = useTween(balanced ? macros[0].energy / total : 0, 300)
  const carbsShare = useTween(balanced ? macros[1].energy / total : 0, 300)
  const fatShare = useTween(balanced ? macros[2].energy / total : 0, 300)
  const shown = [
    { value: shownProtein, share: proteinShare },
    { value: shownCarbs, share: carbsShare },
    { value: shownFat, share: fatShare },
  ]
  const r = (RING - RING_STROKE) / 2
  const circumference = 2 * Math.PI * r
  // Each macro's arc starts where the previous one ended, clockwise from the top.
  const arcs = macros.map((macro, index) => ({
    color: macro.color,
    share: shown[index].share,
    start: shown.slice(0, index).reduce((sum, before) => sum + before.share, 0),
  }))
  const summary = `${calories == null ? "No" : Math.round(calories)} calories. ${macros
    .map((macro) => `${macro.name} ${macro.value == null ? "not available" : `${Math.round(macro.value * 10) / 10} grams`}`)
    .join(", ")}.`

  return (
    <View style={styles.macros} accessible accessibilityLabel={`Nutrition for selected portion. ${summary}`}>
      <View style={styles.macrosRow}>
        <View style={styles.ring}>
          <Svg width={RING} height={RING} style={styles.ringSvg}>
            <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={white(0.08)} strokeWidth={RING_STROKE} fill="none" />
            {arcs.map((arc) =>
              arc.share > 0 ? (
                <Circle
                  key={arc.color}
                  cx={RING / 2}
                  cy={RING / 2}
                  r={r}
                  stroke={arc.color}
                  strokeWidth={RING_STROKE}
                  fill="none"
                  strokeDasharray={`${arc.share * circumference} ${circumference}`}
                  strokeDashoffset={-arc.start * circumference}
                  transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
                />
              ) : null,
            )}
          </Svg>
          <T v="3xl" w="semibold" tabular>
            {calories == null ? "—" : Math.round(shownCalories)}
          </T>
          <Tx size={px(10)} c={colors.mutedForeground} style={styles.ringLabel}>
            CALORIES
          </Tx>
        </View>
        <View style={styles.macroList}>
          {macros.map((macro, index) => (
            <View key={macro.name}>
              <View style={styles.macroLine}>
                <T v="xs" c={macro.color}>
                  {macro.name}
                </T>
                <T v="xs" w="semibold" tabular>
                  {macro.value == null ? "—" : `${Math.round(shown[index].value * 10) / 10} g`}
                </T>
              </View>
              <View style={styles.macroTrack}>
                <View
                  style={[
                    styles.macroFill,
                    { backgroundColor: macro.color, width: `${shown[index].share * 100}%` },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      </View>
      <Tx size={px(10)} c={mutedFg(0.65)} style={styles.macrosCaption}>
        {complete ? "Color balance shows energy from protein, carbs and fat." : "Some macros aren’t available for this food."}
      </Tx>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: GUTTER, paddingTop: sp(3), paddingBottom: sp(4) },
  hero: { padding: sp(3.5) },
  head: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  headText: { flex: 1, minWidth: 0 },
  name: { lineHeight: rem(1) * 1.375, letterSpacing: rem(1) * -0.025 },
  subtitle: { marginTop: sp(0.5) },

  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2), marginTop: sp(3) },
  amountCard: { marginTop: sp(3), padding: sp(3) },
  multiples: { flexDirection: "row", alignItems: "center", gap: sp(1.5), marginTop: sp(3) },
  multiplesLabel: { flex: 1, minWidth: 0 },
  multiple: {
    minWidth: sp(12),
    height: sp(9),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: ROUND.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingHorizontal: sp(2),
  },
  weight: { marginTop: sp(3) },
  weightSummary: { flexDirection: "row", alignItems: "center", gap: sp(1.5), paddingVertical: sp(2) },
  weightBody: { gap: sp(2), paddingTop: sp(2) },
  weightRow: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  weightInput: { width: sp(24), height: sp(11) },

  units: {
    flexDirection: "row",
    marginBottom: sp(3),
    padding: sp(1),
    borderRadius: radius.xl,
  },
  unit: { flex: 1, alignItems: "center", borderRadius: radius.lg, paddingVertical: sp(2) },
  unitSelected: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.lg,
  },
  unitLabel: { alignItems: "center" },
  unitText: { letterSpacing: px(11) * 0.025 },

  stepper: { flexDirection: "row", alignItems: "center", gap: sp(3) },
  step: {
    width: sp(11),
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
  },
  amountBox: { flex: 1, minWidth: 0, alignItems: "center" },
  amount: {
    alignSelf: "stretch",
    height: sp(12),
    padding: 0,
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.semibold,
    fontSize: ui(28),
    fontVariant: ["tabular-nums"],
    outlineWidth: 0,
  },
  amountUnit: { marginTop: sp(0.5) },
  note: { marginTop: sp(2), textAlign: "center" },

  macros: {
    marginTop: sp(3),
    padding: sp(4),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.025),
  },
  macrosRow: { flexDirection: "row", alignItems: "center", gap: sp(5) },
  ring: { width: RING, height: RING, alignItems: "center", justifyContent: "center" },
  ringSvg: { position: "absolute", left: 0, top: 0 },
  ringLabel: { letterSpacing: px(10) * 0.16 },
  macroList: { flex: 1, minWidth: 0, gap: sp(3) },
  macroLine: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  macroTrack: {
    marginTop: sp(1.5),
    height: sp(1),
    borderRadius: radius.full,
    overflow: "hidden",
    backgroundColor: white(0.05),
  },
  macroFill: { height: "100%", borderRadius: radius.full },
  macrosCaption: { marginTop: sp(3), textAlign: "center" },

  action: { paddingHorizontal: GUTTER, paddingTop: sp(2), paddingBottom: sp(4) },
})
