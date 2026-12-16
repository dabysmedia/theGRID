/**
 * The meal as it is being built, pinned under the results in the card of the
 * block it goes into (the food timeline's block, lit in its colour): a
 * summary line that opens to every food (amount steppers, remove), the meal's
 * macros, what the day comes to once it is logged, and the button that logs
 * it. Port of `DialogFooter` / `MealTray` in LogFoodDialog.tsx.
 */
import { ChevronDown, Minus, Plus, X } from "lucide-react-native"
import { useState } from "react"
import { Keyboard, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
} from "react-native-reanimated"

import { draftMealItemTotals, type DraftMealItem } from "@/lib/calories/log-food"
import { MEAL_SLOT_ACCENT, type MealSlot } from "@/lib/calories/meal-slots"
import { formatFoodPortion, isFoodMeasurementUnit, portionStep } from "@/lib/calories/measurements"

import {
  CalorieStatusMark,
  FoodThumb,
  MACRO_COLOR,
  MacroPill,
  MacroRow,
  RED,
  ROUND,
  RoundIconButton,
  Tx,
  blockCardStyle,
  type CalorieStatus,
} from "~/features/hub/areas/food/parts"
import { barGlideShort, GlideWidth } from "~/features/hub/areas/water/motion"
import { FOOD_PRIMARY } from "~/features/foodlog/parts"
import type { LogFoodState } from "~/features/foodlog/useLogFood"
import { Grow, Reveal, Settle, TW_EASE, useHeld, useTween } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { easeOut, enter, exit, layout, useTimedValue } from "~/ui/motion"

/** The footer's own `gap`, folded into the error line's reveal so a shut one takes no room. */
const FOOTER_GAP = sp(2)

/** The day before and after this meal, against its goal. */
export type DayProjection = { before: number; after: number; target: number; status: CalorieStatus }

export function MealTray({
  state,
  slotLabel,
  slot,
  projection,
  keyboardOpen,
  buildingRecipe,
  onBackToRecipe,
  onOpenItem,
}: {
  state: LogFoodState
  slotLabel: string
  /** The block the meal goes into: the card takes its colour. */
  slot: MealSlot
  /** What the day comes to once the meal is logged; none while the day is unknown. */
  projection: DayProjection | null
  /** Typing always leaves the results room: the list stays shut while the keyboard is up. */
  keyboardOpen: boolean
  /** Items being gathered belong to a recipe, not to today's log. */
  buildingRecipe: boolean
  onBackToRecipe: () => void
  /** A food tapped in the list: its details view, to change its amount or take it out. */
  onOpenItem: (item: DraftMealItem) => void
}) {
  const { height } = useWindowDimensions()
  const editingMeal = state.editingMeal != null
  // A logged block opened to edit shows its foods from the start.
  const [expanded, setExpanded] = useState(editingMeal)
  const showItems = expanded && !keyboardOpen
  const items = state.draftMealItems
  const blocked = editingMeal ? state.vacationBlocksEditingEntry : state.vacationBlocksLog
  const total = state.draftTotals.calories.toLocaleString()
  // The meal's total runs to its new value as foods and amounts change.
  const shownTotal = Math.round(useTween(state.draftTotals.calories, 300)).toLocaleString()
  const noun = buildingRecipe ? "ingredient" : "item"
  const error = useHeld(state.postMealError)
  // Foods already in the meal when the tray appears are simply there; any added after rise in.
  const [firstIds] = useState(() => new Set(items.map((item) => item.id)))
  const accent = buildingRecipe ? FOOD_PRIMARY : MEAL_SLOT_ACCENT[slot]
  const totals = state.draftTotals
  const hasMacros = items.some((item) => item.unitProtein != null || item.unitCarbs != null || item.unitFat != null)

  return (
    <>
      {/* First in the footer: the slot eats the gap below it, and the line brings its own. */}
      <View style={styles.errorSlot}>
        <Reveal open={!!state.postMealError}>
          <Tx size={px(11)} c={colors.destructive} accessibilityRole="alert" style={styles.error}>
            {error}
          </Tx>
        </Reveal>
      </View>
      {/* The web's `fade-up` (10pt, 380ms) as the first food lands in the meal. */}
      <Settle y={10} duration={380} easing={easeOut}>
        <View style={blockCardStyle(accent, true)}>
          <View style={styles.head}>
            <Press
              onPress={() => {
                if (keyboardOpen) Keyboard.dismiss()
                setExpanded(!showItems)
              }}
              pressedOpacity={0.7}
              pressedScale={1}
              accessibilityLabel={`${showItems ? "Collapse meal" : "Review meal"}: ${items.length} ${noun}${items.length === 1 ? "" : "s"}, ${total} calories`}
              accessibilityState={{ expanded: showItems }}
              style={styles.summary}
            >
              <Chevron open={showItems} />
              <View style={styles.headText}>
                <View style={styles.title}>
                  <Tx size={px(10)} w="semibold" c={accent} numberOfLines={1} style={styles.slotTitle}>
                    {(buildingRecipe ? "Recipe" : slotLabel).toUpperCase()}
                  </Tx>
                  <Tx size={px(10)} w="medium" c={mutedFg(0.6)} accessibilityLiveRegion="polite">
                    {items.length} {noun}
                    {items.length === 1 ? "" : "s"}
                  </Tx>
                </View>
                {hasMacros ? (
                  <MacroRow
                    totals={{ calories: totals.calories, protein: totals.protein, fat: totals.fat, carbs: totals.carbs, hasMacros }}
                    calories={false}
                    style={styles.macros}
                  />
                ) : null}
              </View>
              {/* Glides aside as Clear comes in beside it. */}
              <Animated.View layout={layout.smooth} style={styles.total}>
                <Tx size={rem(1.0625)} w="bold" c={alpha(RED[100], 0.92)} tabular>
                  {shownTotal}
                </Tx>
                <Tx size={px(8)} w="semibold" c={mutedFg(0.5)} style={styles.calUnit}>
                  CAL
                </Tx>
              </Animated.View>
            </Press>
            <LayoutAnimationConfig skipEntering>
              {showItems ? (
                <Animated.View entering={enter.fade} exiting={exit.fade}>
                  <Press onPress={() => state.setDraftMealItems([])} hitSlop={6} pressedOpacity={0.6} style={styles.clear}>
                    <T v="xs" c={colors.mutedForeground}>
                      Clear
                    </T>
                  </Press>
                </Animated.View>
              ) : null}
            </LayoutAnimationConfig>
          </View>

          {/* What the day comes to, right under the meal's total. */}
          {projection && !buildingRecipe ? <DayLine projection={projection} accent={accent} /> : null}

          {/* Capped so a long meal never swallows the results above it. */}
          {/* `food-tray-reveal`; a food added or removed while it is open grows or folds it too. */}
          <Grow open={showItems} duration={280}>
            <ScrollView
              style={{ maxHeight: Math.min(height * 0.25, rem(13.5)) }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {items.map((item) => (
                // `enter.row` as a Settle: a 6pt rise while the rows around it make room.
                <Animated.View key={item.id} exiting={exit.row} layout={layout.smooth}>
                  <Settle animate={!firstIds.has(item.id)} y={6} duration={300} easing={easeOut}>
                    <TrayItem
                      item={item}
                      onOpen={() => onOpenItem(item)}
                      onQuantity={(quantity) =>
                        state.setDraftMealItems((current) =>
                          current.map((candidate) => (candidate.id === item.id ? { ...candidate, quantity } : candidate)),
                        )
                      }
                      onRemove={() =>
                        state.setDraftMealItems((current) => current.filter((candidate) => candidate.id !== item.id))
                      }
                    />
                  </Settle>
                </Animated.View>
              ))}
            </ScrollView>
          </Grow>

          <View style={styles.action}>
            {buildingRecipe ? (
              <Button color={FOOD_PRIMARY} size="lg" onPress={onBackToRecipe}>
                Back to recipe
              </Button>
            ) : (
              <Button
                color={accent}
                size="lg"
                loading={state.postingMeal}
                disabled={blocked}
                onPress={() => void state.handlePostMealToDay()}
              >
                {state.postingMeal
                  ? editingMeal
                    ? "Saving…"
                    : "Logging…"
                  : editingMeal
                    ? `Save ${slotLabel.toLowerCase()} · ${shownTotal} cal`
                    : `Log ${items.length} item${items.length === 1 ? "" : "s"} · ${shownTotal} cal`}
              </Button>
            )}
          </View>
        </View>
      </Settle>
    </>
  )
}

/**
 * What the day comes to once the meal is logged: the timeline's bar with the
 * day so far in grey and this meal in the block's colour, against the goal,
 * and the hub's status for the day after it ("150 left", "90 over").
 */
function DayLine({ projection, accent }: { projection: DayProjection; accent: string }) {
  const { before, after, target, status } = projection
  const scale = Math.max(target, after, 1)
  const shownAfter = Math.round(useTween(after, 300))
  return (
    <View
      style={styles.day}
      accessible
      accessibilityLabel={`After this meal the day is at ${Math.round(after).toLocaleString()} of ${target.toLocaleString()} calories`}
    >
      <View style={styles.dayText}>
        <Tx size={px(10)} c={mutedFg(0.6)} tabular>
          Day after{" "}
          <Tx size={px(10)} w="semibold" c={fg(0.85)} tabular>
            {shownAfter.toLocaleString()}
          </Tx>
          {" / "}
          {target.toLocaleString()}
        </Tx>
        <CalorieStatusMark status={status} />
      </View>
      <View style={styles.track}>
        <GlideWidth percent={Math.min(100, (after / scale) * 100)} config={barGlideShort} style={styles.layer}>
          <View style={[styles.fill, { backgroundColor: accent }]} />
        </GlideWidth>
        <GlideWidth percent={Math.min(100, (Math.max(0, before) / scale) * 100)} config={barGlideShort} style={styles.layer}>
          <View style={[styles.fill, styles.dayFill]} />
        </GlideWidth>
        {/* The goal, when the day runs past it. */}
        {after > target ? <View style={[styles.goal, { left: `${(target / scale) * 100}%` }]} /> : null}
      </View>
    </View>
  )
}

/** The tray's chevron turns over as it opens (`transition-transform`). */
function Chevron({ open }: { open: boolean }) {
  const turn = useTimedValue(open ? 1 : 0, { duration: 150, easing: TW_EASE, reduceMotion: ReduceMotion.System })
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return (
    <Animated.View style={animated}>
      <ChevronDown size={sp(4)} color={colors.foreground} strokeWidth={2} />
    </Animated.View>
  )
}

function TrayItem({
  item,
  onOpen,
  onQuantity,
  onRemove,
}: {
  item: DraftMealItem
  onOpen: () => void
  /** Sets the multiplier of the food as it was added. */
  onQuantity: (quantity: number) => void
  onRemove: () => void
}) {
  const totals = draftMealItemTotals(item)
  const calories = Math.round(useTween(totals.calories, 300))
  const label = item.description || "Food"
  const portion = formatFoodPortion(
    item.portionAmount != null ? Math.round(item.portionAmount * item.quantity * 100) / 100 : item.quantity,
    item.portionUnit ?? "serving",
  )
  const basisAmount = item.portionAmount && item.portionAmount > 0 ? item.portionAmount : 1
  const actualAmount = Math.round(basisAmount * item.quantity * 10000) / 10000
  const actualUnit = isFoodMeasurementUnit(item.portionUnit) ? item.portionUnit : "serving"
  const step = portionStep(actualUnit)
  const updateAmount = (amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return
    onQuantity(amount / basisAmount)
  }

  return (
    <View style={styles.item}>
      <Press
        onPress={onOpen}
        pressedOpacity={0.7}
        pressedScale={1}
        accessibilityLabel={`${label}: change amount`}
        style={styles.itemMain}
      >
        <FoodThumb imageUrl={item.imageUrl} label={label} size={sp(10)} radius={ROUND.lg} emojiSize={rem(1.125)} />
        <View style={styles.itemText}>
          <Tx size={ui(13)} w="medium" c={fg(0.9)} numberOfLines={1} style={styles.itemName}>
            {label}
          </Tx>
          <View style={styles.itemMeta}>
            {totals.protein != null ? <MacroPill value={totals.protein} letter="P" color={MACRO_COLOR.protein} /> : null}
            {totals.fat != null ? <MacroPill value={totals.fat} letter="F" color={MACRO_COLOR.fat} /> : null}
            {totals.carbs != null ? <MacroPill value={totals.carbs} letter="C" color={MACRO_COLOR.carbs} /> : null}
            {portion ? (
              <Tx size={px(11)} c={mutedFg(0.7)} tabular numberOfLines={1} style={styles.shrink}>
                · {portion}
              </Tx>
            ) : null}
          </View>
        </View>
        <View style={styles.itemCalories}>
          <Tx size={ui(13)} w="semibold" c={alpha(RED[100], 0.9)} tabular>
            {calories.toLocaleString()}
          </Tx>
          <Tx size={px(10)} w="medium" c={mutedFg(0.7)}>
            cal
          </Tx>
        </View>
      </Press>

      <View style={styles.controls}>
        <RoundIconButton
          icon={Minus}
          shape="square"
          size={sp(9)}
          iconSize={sp(3.5)}
          disabled={actualAmount <= step}
          onPress={() => updateAmount(Math.max(step, actualAmount - step))}
          label={`Decrease ${label} quantity`}
        />
        <AmountInput
          // Remount when the amount changes elsewhere (the steppers), as the web input does.
          key={actualAmount}
          amount={actualAmount}
          label={`${label} amount in ${actualUnit}`}
          onCommit={updateAmount}
        />
        <T v="xs" c={colors.mutedForeground}>
          {actualUnit}
        </T>
        <RoundIconButton
          icon={Plus}
          shape="square"
          size={sp(9)}
          iconSize={sp(3.5)}
          onPress={() => updateAmount(actualAmount + step)}
          label={`Increase ${label} quantity`}
        />
        <Press onPress={onRemove} accessibilityLabel={`Remove ${label}`} hitSlop={6} style={styles.remove}>
          <X size={sp(4)} color={mutedFg(0.6)} strokeWidth={2} />
        </Press>
      </View>
    </View>
  )
}

/** The typed amount: committed when the field is left, restored if it is not a positive number. */
function AmountInput({ amount, label, onCommit }: { amount: number; label: string; onCommit: (amount: number) => void }) {
  const [text, setText] = useState(String(amount))
  const commit = () => {
    const value = Number(text.replace(",", "."))
    if (Number.isFinite(value) && value > 0 && value !== amount) onCommit(value)
    else setText(String(amount))
  }
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onBlur={commit}
      onSubmitEditing={commit}
      keyboardType="decimal-pad"
      returnKeyType="done"
      selectTextOnFocus
      keyboardAppearance="dark"
      selectionColor={FOOD_PRIMARY}
      accessibilityLabel={label}
      style={styles.amount}
    />
  )
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  errorSlot: { marginBottom: -FOOTER_GAP },
  error: { textAlign: "center", marginBottom: FOOTER_GAP },
  head: { flexDirection: "row", alignItems: "center", gap: sp(2), paddingHorizontal: sp(3) },
  summary: {
    flex: 1,
    minWidth: 0,
    minHeight: sp(12),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    paddingVertical: sp(2),
  },
  headText: { flex: 1, minWidth: 0 },
  title: { flexDirection: "row", alignItems: "baseline", gap: sp(2) },
  slotTitle: { flexShrink: 1, letterSpacing: px(10) * 0.14 },
  macros: { marginTop: sp(0.5) },
  total: { alignItems: "flex-end" },
  calUnit: { letterSpacing: px(8) * 0.12 },

  day: { paddingHorizontal: sp(3), paddingBottom: sp(2.5), gap: sp(1.5) },
  dayText: { flexDirection: "row", alignItems: "baseline", gap: sp(2) },
  track: { height: sp(1), borderRadius: 9999, overflow: "hidden", backgroundColor: white(0.06) },
  layer: { position: "absolute", left: 0, top: 0, bottom: 0 },
  fill: { width: "100%", height: "100%", borderRadius: 9999 },
  dayFill: { backgroundColor: fg(0.32) },
  goal: { position: "absolute", top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: colors.background },
  clear: { height: sp(9), justifyContent: "center", paddingHorizontal: sp(2.5), marginRight: -sp(2) },

  item: { paddingHorizontal: sp(3), paddingVertical: sp(2.5), borderTopWidth: 1, borderTopColor: white(0.05) },
  itemMain: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  itemText: { flex: 1, minWidth: 0 },
  itemName: { lineHeight: ui(13) * 1.375 },
  itemMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(2), marginTop: sp(0.5) },
  itemCalories: { alignItems: "flex-end" },
  controls: { flexDirection: "row", alignItems: "center", gap: sp(1), marginTop: sp(1.5), paddingLeft: rem(3.125) },
  amount: {
    width: sp(20),
    height: sp(11),
    borderRadius: ROUND.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    paddingVertical: 0,
    paddingHorizontal: sp(2),
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(16),
    fontVariant: ["tabular-nums"],
    outlineWidth: 0,
  },
  remove: { marginLeft: "auto", width: sp(9), height: sp(9), alignItems: "center", justifyContent: "center" },

  action: { padding: sp(2), borderTopWidth: 1, borderTopColor: white(0.07) },
})
