/**
 * A food's portion: which food was opened, how much of it, and what that
 * comes to. The log-food screen owns it, so the portion view can slide in over
 * the whole screen from Search or a restaurant's menu and be swiped away back
 * to the list it came from. The view itself is PortionView; this is the state
 * behind it (moved here from FoodBrowser, as the web's UnifiedFoodSearch keeps it).
 */
import { BookmarkCheck, BookmarkPlus, Check, EyeOff, PencilLine, Trash2, type LucideIcon } from "lucide-react-native"
import { useState } from "react"
import { ActivityIndicator, Keyboard, StyleSheet } from "react-native"

import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import type { DraftMealItem, SavedMeal } from "@/lib/calories/log-food"
import {
  availableFoodUnits,
  convertFoodAmount,
  foodPortionMultiplier,
  isFoodMeasurementUnit,
  type FoodMeasurementUnit,
} from "@/lib/calories/measurements"

import { Tx } from "~/features/hub/areas/food/parts"
import { FoodArtwork } from "~/features/foodlog/parts"
import { showsFatSecret } from "~/features/foodlog/FatSecretAttribution"
import { PortionView, type PortionBasis } from "~/features/foodlog/PortionView"
import type { CatalogFoodResult, PortionSelection } from "~/features/foodlog/types"
import type { FoodActions } from "~/features/foodlog/useFoodActions"
import { colors, fg, mutedFg, px, radius, sp, white } from "~/theme"
import { Press } from "~/ui/Press"

export type SelectedFood =
  | { kind: "catalog"; food: CatalogFoodResult }
  | { kind: "saved"; food: SavedMeal }
  | { kind: "frequent"; food: FrequentFoodSuggestion }
  /** A food already in the meal (one being built, or a logged block being edited). */
  | { kind: "draft"; food: DraftMealItem }

/** A food from the lists (everything but one already in the meal). */
export type ListedFood = Exclude<SelectedFood, { kind: "draft" }>

export const nameOf = (selected: SelectedFood) =>
  selected.kind === "catalog"
    ? selected.food.food_name
    : selected.kind === "draft"
      ? selected.food.description || "Food"
      : selected.food.name

/** A meal food's amount as it was added: its portion, which its quantity multiplies. */
function draftBasis(item: DraftMealItem): { amount: number; unit: FoodMeasurementUnit } {
  return {
    amount: item.portionAmount && item.portionAmount > 0 ? item.portionAmount : 1,
    unit: isFoodMeasurementUnit(item.portionUnit) ? item.portionUnit : "serving",
  }
}

export function frequentUnit(food: FrequentFoodSuggestion): FoodMeasurementUnit {
  return isFoodMeasurementUnit(food.portionUnit) ? food.portionUnit : "serving"
}

export type PortionState = ReturnType<typeof usePortion>

/** Where a confirmed portion goes: the same handlers the browser's + button uses. */
type PortionTargets = {
  onAddCatalog: (food: CatalogFoodResult, portion: PortionSelection) => void
  onAddSaved: (food: SavedMeal, portion: PortionSelection) => void
  onAddFrequent: (food: FrequentFoodSuggestion, portion: PortionSelection) => void
  /** After a food is added from its portion view (the browser shows "… added to meal"). */
  onAdded: (name: string) => void
  /** A food already in the meal, changed in its details view. */
  onUpdateDraft: (id: string, patch: Pick<DraftMealItem, "quantity" | "portionAmount" | "portionUnit">) => void
}

export function usePortion({ onAddCatalog, onAddSaved, onAddFrequent, onAdded, onUpdateDraft }: PortionTargets) {
  const [selected, setSelected] = useState<SelectedFood | null>(null)
  const [customWeight, setCustomWeight] = useState("")
  const [amount, setAmount] = useState("1")
  const [unit, setUnit] = useState<FoodMeasurementUnit>("serving")

  const typedWeight = Number(customWeight) > 0 ? Number(customWeight) : null
  const basis: PortionBasis | null = !selected
    ? null
    : selected.kind === "catalog"
      ? {
          amount: 1,
          unit: "serving",
          weightG: selected.food.serving_size_g || typedWeight,
          calories: selected.food.calories,
          protein: selected.food.protein,
          carbs: selected.food.carbs,
          fat: selected.food.fat,
        }
      : selected.kind === "draft"
        ? {
            ...draftBasis(selected.food),
            weightG: typedWeight,
            calories: selected.food.unitCalories,
            protein: selected.food.unitProtein,
            carbs: selected.food.unitCarbs,
            fat: selected.food.unitFat,
          }
      : {
          amount: selected.kind === "frequent" ? selected.food.portionAmount || 1 : selected.food.servingAmount || 1,
          unit: selected.kind === "frequent" ? frequentUnit(selected.food) : selected.food.servingUnit || "serving",
          weightG: (selected.kind === "frequent" ? null : selected.food.servingWeightG) || typedWeight,
          calories: selected.food.calories,
          protein: selected.food.protein,
          carbs: selected.food.carbs,
          fat: selected.food.fat,
        }

  const numericAmount = Number(amount)
  const multiplier =
    basis == null
      ? null
      : foodPortionMultiplier({
          amount: numericAmount,
          unit,
          basisAmount: basis.amount,
          basisUnit: basis.unit,
          servingWeightG: basis.weightG,
        })

  function open(next: SelectedFood) {
    setCustomWeight("")
    if (next.kind === "draft") {
      // Opens on the amount in the meal, in the unit it was logged in.
      const { amount: basisAmount, unit: basisUnit } = draftBasis(next.food)
      Keyboard.dismiss()
      setSelected(next)
      setUnit(basisUnit)
      setAmount(String(Math.round(basisAmount * next.food.quantity * 100) / 100))
      return
    }
    const basisUnit =
      next.kind === "catalog" ? "serving" : next.kind === "frequent" ? frequentUnit(next.food) : next.food.servingUnit || "serving"
    const basisAmount =
      next.kind === "catalog" ? 1 : next.kind === "frequent" ? next.food.portionAmount || 1 : next.food.servingAmount || 1
    Keyboard.dismiss()
    setSelected(next)
    const weight =
      next.kind === "catalog" ? next.food.serving_size_g : next.kind === "saved" ? next.food.servingWeightG : null
    const grams = convertFoodAmount(basisAmount, basisUnit, "g", weight)
    setUnit(grams != null ? "g" : basisUnit)
    setAmount(String(grams ?? basisAmount))
  }

  function close() {
    Keyboard.dismiss()
    setSelected(null)
  }

  function confirm() {
    if (!selected || multiplier == null || multiplier <= 0) return
    Keyboard.dismiss()
    if (selected.kind === "draft") {
      // The quantity stays a multiple of the portion it was added at (its numbers and any
      // FatSecret servings scale by it); the portion is restated in the unit now chosen.
      onUpdateDraft(selected.food.id, {
        quantity: multiplier,
        portionAmount: Math.round((numericAmount / multiplier) * 10000) / 10000,
        portionUnit: unit,
      })
      setSelected(null)
      return
    }
    onAdded(nameOf(selected))
    const portion = { amount: numericAmount, unit, multiplier }
    if (selected.kind === "catalog") onAddCatalog(selected.food, portion)
    else if (selected.kind === "saved") onAddSaved(selected.food, portion)
    else onAddFrequent(selected.food, portion)
    setSelected(null)
  }

  return {
    selected,
    basis,
    amount,
    setAmount,
    unit,
    setUnit,
    customWeight,
    setCustomWeight,
    multiplier,
    open,
    close,
    confirm,
  }
}

/**
 * The portion view for whatever food is open; nothing while none is. Under
 * the food's name, what else can be done with it: any food kept with the saved
 * foods or taken off them (Save food ↔ Saved), a saved food edited, a
 * suggestion hidden from picks.
 */
export function PortionPanel({
  portion,
  slotLabel,
  accent,
  actions,
  onEditSaved,
  onRemoveDraft,
  addLabel,
}: {
  portion: PortionState
  slotLabel: string
  accent: string
  actions: FoodActions
  onEditSaved: (food: SavedMeal) => void
  /** Takes a food out of the meal (from its details view). */
  onRemoveDraft: (id: string) => void
  /** The add button's words when the food goes somewhere other than the block (a recipe being changed). */
  addLabel?: string
}) {
  const { selected, basis } = portion
  if (!selected || !basis) return null
  if (selected.kind === "draft") {
    const item = selected.food
    return (
      <PortionView
        name={nameOf(selected)}
        subtitle={`In ${slotLabel.toLowerCase()}`}
        artwork={<FoodArtwork src={item.imageUrl ?? null} label={nameOf(selected)} />}
        basis={basis}
        amount={portion.amount}
        onAmount={portion.setAmount}
        unit={portion.unit}
        onUnit={portion.setUnit}
        unitOptions={availableFoodUnits(basis.unit, basis.weightG)}
        customWeight={portion.customWeight}
        onCustomWeight={portion.setCustomWeight}
        multiplier={portion.multiplier}
        slotLabel={slotLabel}
        accent={accent}
        actions={
          <FoodAction
            icon={Trash2}
            label="Remove from meal"
            onPress={() => {
              onRemoveDraft(item.id)
              portion.close()
            }}
          />
        }
        attribution={Boolean(item.fatsecret)}
        confirmLabel="Update"
        confirmIcon={Check}
        onConfirm={portion.confirm}
      />
    )
  }
  const saved = actions.isSaved(selected)
  const saveToggle = (
    <FoodAction
      key="save"
      icon={saved ? BookmarkCheck : BookmarkPlus}
      label={saved ? "Saved" : "Save food"}
      a11yLabel={saved ? "Remove from saved foods" : "Save food"}
      on={saved}
      busy={actions.saveBusy}
      onPress={() => void actions.toggleSaved(selected)}
    />
  )
  const action = (
    <>
      {saveToggle}
      {selected.kind === "saved" ? (
        <FoodAction icon={PencilLine} label="Edit" onPress={() => onEditSaved(selected.food)} />
      ) : selected.kind === "frequent" ? (
        <FoodAction
          icon={EyeOff}
          label="Hide from picks"
          disabled={actions.suggestionBusy}
          onPress={() => {
            void actions.changeSuggestion(selected.food.name, true)
            portion.close()
          }}
        />
      ) : null}
      {actions.saveError?.food === selected.food ? (
        <Tx size={px(11)} c={colors.destructive} style={styles.actionError}>
          {actions.saveError.message}
        </Tx>
      ) : null}
    </>
  )
  const image = selected.kind === "catalog" ? selected.food.image_url : selected.food.imageUrl
  return (
    <PortionView
      name={nameOf(selected)}
      subtitle={
        selected.kind === "catalog"
          ? selected.food.brand_name || selected.food.serving_description
          : selected.kind === "frequent"
            ? `${selected.food.logCount} ${slotLabel.toLowerCase()} logs`
            : "Saved food"
      }
      artwork={<FoodArtwork src={image} label={nameOf(selected)} />}
      basis={basis}
      amount={portion.amount}
      onAmount={portion.setAmount}
      unit={portion.unit}
      onUnit={portion.setUnit}
      unitOptions={availableFoodUnits(basis.unit, basis.weightG)}
      customWeight={portion.customWeight}
      onCustomWeight={portion.setCustomWeight}
      multiplier={portion.multiplier}
      slotLabel={slotLabel}
      accent={accent}
      actions={action}
      attribution={showsFatSecret([selected.food])}
      confirmLabel={addLabel}
      onConfirm={portion.confirm}
    />
  )
}

/** A quiet pill under the food's name. */
function FoodAction({
  icon: Icon,
  label,
  a11yLabel,
  onPress,
  disabled,
  busy,
  on,
}: {
  icon: LucideIcon
  label: string
  a11yLabel?: string
  onPress: () => void
  disabled?: boolean
  busy?: boolean
  /** Lit: the food is in that state (Saved). */
  on?: boolean
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled || busy}
      pressedOpacity={0.6}
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy, selected: on }}
      style={[styles.action, on && styles.actionOn]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={mutedFg(0.6)} style={styles.spinner} />
      ) : (
        <Icon size={sp(3.5)} color={on ? fg(0.92) : mutedFg(0.75)} strokeWidth={2} />
      )}
      <Tx size={px(11)} w="medium" c={on ? fg(0.92) : fg(0.78)}>
        {label}
      </Tx>
    </Press>
  )
}

const styles = StyleSheet.create({
  action: {
    height: sp(8),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
    paddingHorizontal: sp(3),
  },
  actionOn: { borderColor: white(0.22), backgroundColor: white(0.1) },
  actionError: { width: "100%" },
  spinner: { width: sp(3.5), height: sp(3.5), transform: [{ scale: 0.6 }] },
})
