/**
 * The meal as it is being built, pinned under the results: a one-line summary
 * that opens to every food (amount steppers, remove), and the button that
 * logs it. Port of `DialogFooter` / `MealTray` in LogFoodDialog.tsx.
 */
import { ChevronDown, Minus, Plus, X } from "lucide-react-native"
import { useState } from "react"
import { Keyboard, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated"

import { draftMealItemTotals, type DraftMealItem } from "@/lib/calories/log-food"
import { formatFoodPortion, isFoodMeasurementUnit, portionStep } from "@/lib/calories/measurements"

import { FoodThumb, MACRO_COLOR, MacroPill, RED, ROUND, RoundIconButton, Tx } from "~/features/hub/areas/food/parts"
import { FOOD_PRIMARY, SurfaceCard } from "~/features/foodlog/parts"
import type { LogFoodState } from "~/features/foodlog/useLogFood"
import { Grow, Reveal, Settle, TW_EASE, useHeld, useTween } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { easeOut, enter, exit, layout } from "~/ui/motion"

/** The footer's own `gap`, folded into the error line's reveal so a shut one takes no room. */
const FOOTER_GAP = sp(2)

export function MealTray({
  state,
  slotLabel,
  keyboardOpen,
  buildingRecipe,
  onBackToRecipe,
}: {
  state: LogFoodState
  slotLabel: string
  /** Typing always leaves the results room: the list stays shut while the keyboard is up. */
  keyboardOpen: boolean
  /** Items being gathered belong to a recipe, not to today's log. */
  buildingRecipe: boolean
  onBackToRecipe: () => void
}) {
  const { height } = useWindowDimensions()
  const [expanded, setExpanded] = useState(false)
  const editingMeal = state.editingMeal != null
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
        <SurfaceCard style={styles.tray}>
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
              <View style={styles.title}>
                <Tx size={ui(13)} w="semibold" numberOfLines={1} style={styles.shrink}>
                  {buildingRecipe ? "Recipe" : slotLabel}
                </Tx>
                <Tx size={px(11)} w="medium" c={colors.mutedForeground} accessibilityLiveRegion="polite">
                  {items.length} {noun}
                  {items.length === 1 ? "" : "s"}
                </Tx>
              </View>
              {/* Glides aside as Clear comes in beside it. */}
              <Animated.View layout={layout.smooth}>
                <Tx size={ui(13)} w="bold" c={alpha(RED[200], 0.85)} tabular>
                  {shownTotal}
                  <Tx size={px(10)} w="medium" c={mutedFg(0.7)}>
                    {" "}
                    cal
                  </Tx>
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
                color={FOOD_PRIMARY}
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
        </SurfaceCard>
      </Settle>
    </>
  )
}

/** The tray's chevron turns over as it opens (`transition-transform`). */
function Chevron({ open }: { open: boolean }) {
  const turn = useDerivedValue(
    () => withTiming(open ? 1 : 0, { duration: 150, easing: TW_EASE, reduceMotion: ReduceMotion.System }),
    [open],
  )
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return (
    <Animated.View style={animated}>
      <ChevronDown size={sp(4)} color={colors.foreground} strokeWidth={2} />
    </Animated.View>
  )
}

function TrayItem({
  item,
  onQuantity,
  onRemove,
}: {
  item: DraftMealItem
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
      <View style={styles.itemMain}>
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
      </View>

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
  tray: { overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: sp(2), paddingHorizontal: sp(3.5) },
  summary: { flex: 1, minWidth: 0, minHeight: sp(11), flexDirection: "row", alignItems: "center", gap: sp(2) },
  title: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(1.5) },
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

  action: { padding: sp(2), borderTopWidth: 1, borderTopColor: white(0.1) },
})
