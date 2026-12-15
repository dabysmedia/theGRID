/**
 * Editing a whole time block: every food in it is a line whose amount can be
 * changed or that can be removed, saved in one go. Port of the web composer's
 * "edit meal" state (the MealTray in LogFoodDialog.tsx and
 * `handlePostMealToDay` in useLogFoodDialog.ts). Searching for more food is
 * the log-food sheet's job, so "Add food" hands over to it.
 *
 * Motion (phone-only; the web tray swaps in place): a removed food fades out
 * while the foods under it and the tray close up, the total settles in when
 * an amount changes, and Clear and a save error fade in and out.
 */
import { format } from "date-fns"
import { Minus, Plus, Utensils, X } from "lucide-react-native"
import { useMemo, useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import {
  draftMealItemTotals,
  fatsecretRefOfRow,
  fatsecretRequestFields,
  type CalorieEntry,
  type DraftMealItem,
} from "@/lib/calories/log-food"
import { formatFoodPortion, isFoodMeasurementUnit, portionStep } from "@/lib/calories/measurements"
import { MEAL_SLOT_ACCENT, MEAL_SLOT_LABEL, MEAL_SLOT_RANGE_LABEL, type MealSlot } from "@/lib/calories/meal-slots"

import { ApiError } from "~/api/client"
import { apiSend } from "~/data/query"
import {
  FOOD_COLOR,
  FoodThumb,
  MACRO_COLOR,
  MacroPill,
  RED,
  ROUND,
  RoundIconButton,
  Tx,
} from "~/features/hub/areas/food/parts"
import { rowIn, Settle } from "~/features/hub/areas/water/motion"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, rem, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { enter, exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"

export type EditingMeal = { mealSlot: MealSlot; entries: CalorieEntry[] }

function draftFromMeal(meal: EditingMeal): DraftMealItem[] {
  return meal.entries.map((entry) => ({
    id: `entry-${entry.id}`,
    entryId: entry.id,
    mealSlot: meal.mealSlot,
    description: entry.description,
    quantity: 1,
    unitCalories: entry.calories,
    unitProtein: entry.protein,
    unitCarbs: entry.carbs,
    unitFat: entry.fat,
    imageUrl: entry.imageUrl,
    portionAmount: entry.portionAmount ?? 1,
    portionUnit: isFoodMeasurementUnit(entry.portionUnit) ? entry.portionUnit : "serving",
    oneOff: entry.oneOff === true,
    fatsecret: fatsecretRefOfRow(entry),
  }))
}

/**
 * Mount with a fresh `key` each time a block is opened, so the draft starts
 * from that block's foods.
 */
export function EditMealSheet({
  open,
  meal,
  onClose,
  onSaved,
  onAddFood,
}: {
  open: boolean
  meal: EditingMeal
  onClose: () => void
  /** The block was saved: close and refresh. */
  onSaved: () => void
  /** Hand over to the log-food sheet (any changes made here are saved first). */
  onAddFood: () => void
}) {
  const [items, setItems] = useState<DraftMealItem[]>(() => draftFromMeal(meal))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const slot = meal.mealSlot
  const slotLabel = MEAL_SLOT_LABEL[slot]
  const accent = MEAL_SLOT_ACCENT[slot]
  const day = meal.entries[0]?.date.split("T")[0]
  const totalCalories = useMemo(
    () => items.reduce((sum, item) => sum + draftMealItemTotals(item).calories, 0),
    [items],
  )
  const dirty = items.length !== meal.entries.length || items.some((item) => item.quantity !== 1)

  async function save(): Promise<boolean> {
    if (saving || !day) return false
    setSaving(true)
    setError(null)
    try {
      const entries = items.map((item) => {
        const totals = draftMealItemTotals(item)
        return {
          ...(item.entryId ? { id: item.entryId } : {}),
          date: day,
          mealSlot: slot,
          description: item.description,
          calories: totals.calories,
          protein: totals.protein,
          carbs: totals.carbs,
          fat: totals.fat,
          imageUrl: item.imageUrl ?? null,
          portionAmount:
            item.portionAmount != null ? Math.round(item.portionAmount * item.quantity * 100) / 100 : item.quantity,
          portionUnit: item.portionUnit ?? "serving",
          oneOff: item.oneOff === true,
          ...fatsecretRequestFields(item.fatsecret, item.quantity),
        }
      })
      const deleteIds = meal.entries
        .map((entry) => entry.id)
        .filter((id) => !items.some((item) => item.entryId === id))
      await apiSend("PUT", "/api/calories", { entries, deleteIds })
      return true
    } catch (cause) {
      haptic("error")
      setError(
        cause instanceof ApiError && cause.status > 0
          ? cause.message.startsWith("Request failed")
            ? "Your meal could not be updated. Nothing was changed."
            : cause.message
          : "Your meal could not be posted. Check your connection and try again.",
      )
      return false
    } finally {
      setSaving(false)
    }
  }

  async function saveAndClose() {
    if (await save()) onSaved()
  }

  async function addFood() {
    if (dirty && !(await save())) return
    onAddFood()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Edit ${slotLabel.toLowerCase()}`}
      subtitle={day ? `${format(parseDayKey(day), "EEEE, MMMM d")} · ${slotLabel}` : slotLabel}
      accent={FOOD_COLOR}
      footer={
        <>
          {error ? (
            <Animated.View entering={enter.fade} exiting={exit.fade}>
              <Tx size={px(11)} c={colors.destructive} accessibilityRole="alert" style={styles.error}>
                {error}
              </Tx>
            </Animated.View>
          ) : null}
          <Button color={FOOD_COLOR} size="lg" loading={saving} onPress={() => void saveAndClose()}>
            {saving ? "Saving…" : `Save ${slotLabel.toLowerCase()} · ${totalCalories.toLocaleString()} cal`}
          </Button>
        </>
      }
    >
      <View
        style={styles.slotChip}
        accessible
        accessibilityLabel={`Editing the ${slotLabel.toLowerCase()} block`}
      >
        <View style={[styles.slotDot, { backgroundColor: accent }]} />
        <Tx size={px(10)} w="semibold" c={fg(0.75)} style={styles.slotChipText}>
          {slotLabel}
        </Tx>
        <Tx size={px(10)} c={mutedFg(0.5)} style={styles.slotChipText}>
          {MEAL_SLOT_RANGE_LABEL[slot]}
        </Tx>
      </View>

      <Animated.View layout={layout.smooth} style={styles.tray}>
        <LayoutAnimationConfig skipEntering>
          <View style={styles.trayHead}>
            <View style={styles.trayTitle}>
              <Tx size={ui(13)} w="semibold" numberOfLines={1} style={styles.shrink}>
                {slotLabel}
              </Tx>
              <Tx size={px(11)} w="medium" c={colors.mutedForeground} accessibilityLiveRegion="polite">
                {items.length} item{items.length === 1 ? "" : "s"}
              </Tx>
            </View>
            <Settle value={totalCalories} rise={3}>
              <Tx size={ui(13)} w="bold" c={alpha(RED[200], 0.85)} tabular>
                {totalCalories.toLocaleString()}
                <Tx size={px(10)} w="medium" c={mutedFg(0.7)}>
                  {" "}
                  cal
                </Tx>
              </Tx>
            </Settle>
            {items.length > 0 ? (
              <Animated.View entering={enter.fade} exiting={exit.fade}>
                <Press onPress={() => setItems([])} hitSlop={8} style={styles.clear}>
                  <T v="xs" c={colors.mutedForeground}>
                    Clear
                  </T>
                </Press>
              </Animated.View>
            ) : null}
          </View>

          {items.map((item) => (
            <Animated.View key={item.id} entering={rowIn} exiting={exit.row} layout={layout.smooth}>
              <MealItemRow
                item={item}
                onAmount={(quantity) =>
                  setItems((current) =>
                    current.map((candidate) => (candidate.id === item.id ? { ...candidate, quantity } : candidate)),
                  )
                }
                onRemove={() => setItems((current) => current.filter((candidate) => candidate.id !== item.id))}
              />
            </Animated.View>
          ))}
        </LayoutAnimationConfig>
      </Animated.View>

      <Animated.View layout={layout.smooth}>
        <Press onPress={() => void addFood()} disabled={saving} feedback="light" style={styles.addRow}>
          <Utensils size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
          <Tx size={px(11)} c={mutedFg(0.6)}>
            Add {slotLabel.toLowerCase()} food
          </Tx>
        </Press>
      </Animated.View>
    </Sheet>
  )
}

/* ── One food in the block ──────────────────────────────────────────────── */

function MealItemRow({
  item,
  onAmount,
  onRemove,
}: {
  item: DraftMealItem
  /** Sets the multiplier of the food as it was logged. */
  onAmount: (quantity: number) => void
  onRemove: () => void
}) {
  const totals = draftMealItemTotals(item)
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
    onAmount(amount / basisAmount)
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
            {totals.calories.toLocaleString()}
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
function AmountInput({
  amount,
  label,
  onCommit,
}: {
  amount: number
  label: string
  onCommit: (amount: number) => void
}) {
  const [text, setText] = useState(String(amount))
  const commit = () => {
    const value = Number(text.replace(",", "."))
    if (Number.isFinite(value) && value > 0) {
      if (value !== amount) onCommit(value)
      else setText(String(amount))
    } else {
      setText(String(amount))
    }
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
      selectionColor={colors.primary}
      accessibilityLabel={label}
      style={styles.amount}
    />
  )
}

const styles = StyleSheet.create({
  error: { textAlign: "center" },
  shrink: { flexShrink: 1 },

  slotChip: {
    alignSelf: "flex-start",
    height: sp(6),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.025),
    paddingHorizontal: sp(2),
  },
  slotDot: { width: sp(1.5), height: sp(1.5), borderRadius: 9999 },
  slotChipText: { letterSpacing: px(10) * 0.025 },

  tray: {
    overflow: "hidden",
    borderRadius: ROUND.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  trayHead: {
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3.5),
  },
  trayTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(1.5) },
  clear: { height: sp(9), justifyContent: "center", paddingHorizontal: sp(2.5), marginRight: -sp(2.5) },

  item: {
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
    borderTopWidth: 1,
    borderTopColor: white(0.05),
  },
  itemMain: { flexDirection: "row", alignItems: "center", gap: sp(2.5) },
  itemText: { flex: 1, minWidth: 0 },
  itemName: { lineHeight: ui(13) * 1.375 },
  itemMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: sp(2),
    marginTop: sp(0.5),
  },
  itemCalories: { alignItems: "flex-end" },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    marginTop: sp(1.5),
    paddingLeft: rem(3.125),
  },
  amount: {
    width: sp(20),
    height: sp(11),
    borderRadius: ROUND.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
    paddingVertical: 0,
    paddingHorizontal: sp(2),
    textAlign: "center",
    color: colors.foreground,
    fontFamily: fontFamily.medium,
    fontSize: rem(0.875),
    fontVariant: ["tabular-nums"],
  },
  remove: { marginLeft: "auto", width: sp(9), height: sp(9), alignItems: "center", justifyContent: "center" },

  addRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderRadius: ROUND.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingVertical: sp(3),
  },
})
