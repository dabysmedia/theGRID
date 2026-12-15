/**
 * A food's portion: which food was opened, how much of it, and what that
 * comes to. The log-food screen owns it, so the portion view can slide in over
 * the whole screen from either Search or the Library and be swiped away back
 * to the list it came from. The view itself is PortionView; this is the state
 * behind it (moved here from FoodBrowser, as the web's UnifiedFoodSearch keeps it).
 */
import { Keyboard } from "react-native"
import { useState } from "react"

import type { FrequentFoodSuggestion } from "@/lib/calories/frequent-foods"
import type { SavedMeal } from "@/lib/calories/log-food"
import {
  availableFoodUnits,
  convertFoodAmount,
  foodPortionMultiplier,
  isFoodMeasurementUnit,
  type FoodMeasurementUnit,
} from "@/lib/calories/measurements"

import { FoodArtwork } from "~/features/foodlog/parts"
import { showsFatSecret } from "~/features/foodlog/FatSecretAttribution"
import { PortionView, type PortionBasis } from "~/features/foodlog/PortionView"
import type { CatalogFoodResult, PortionSelection } from "~/features/foodlog/types"

export type SelectedFood =
  | { kind: "catalog"; food: CatalogFoodResult }
  | { kind: "saved"; food: SavedMeal }
  | { kind: "frequent"; food: FrequentFoodSuggestion }

export const nameOf = (selected: SelectedFood) => (selected.kind === "catalog" ? selected.food.food_name : selected.food.name)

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
}

export function usePortion({ onAddCatalog, onAddSaved, onAddFrequent, onAdded }: PortionTargets) {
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

/** The portion view for whatever food is open; nothing while none is. */
export function PortionPanel({ portion, slotLabel }: { portion: PortionState; slotLabel: string }) {
  const { selected, basis } = portion
  if (!selected || !basis) return null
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
      attribution={showsFatSecret([selected.food])}
      onBack={portion.close}
      onConfirm={portion.confirm}
    />
  )
}
