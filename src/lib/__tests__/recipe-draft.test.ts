import { describe, expect, it } from "vitest"

import {
  draftIngredientOfRow,
  ingredientsOfDraft,
  ingredientRequestFields,
  ingredientTotals,
  sameIngredients,
  scaleIngredient,
  withIngredientAmount,
  type DraftIngredient,
} from "@/lib/calories/recipe-draft"

const rice: DraftIngredient = {
  name: "White rice",
  calories: 205,
  protein: 4.3,
  carbs: 44.5,
  fat: 0.4,
  portionAmount: 1,
  portionUnit: "serving",
  imageUrl: null,
  fatsecret: { foodId: "1", servingId: "10", servings: 1 },
}
const chicken: DraftIngredient = {
  name: "Chicken breast",
  calories: 165,
  protein: 31,
  carbs: null,
  fat: 3.6,
  portionAmount: 100,
  portionUnit: "g",
  imageUrl: null,
}

describe("recipe drafts", () => {
  it("reads a stored row, defaulting a bad amount or unit", () => {
    const item = draftIngredientOfRow({
      name: "Oil",
      calories: 120,
      protein: null,
      carbs: null,
      fat: 14,
      portionAmount: 0,
      portionUnit: "cups",
      imageUrl: null,
      fatsecretFoodId: "5",
      fatsecretServingId: "50",
      fatsecretServings: 2,
    })
    expect(item.portionAmount).toBe(1)
    expect(item.portionUnit).toBe("serving")
    expect(item.fatsecret).toEqual({ foodId: "5", servingId: "50", servings: 2 })
  })

  it("scales every number, the amount and the FatSecret servings together", () => {
    const half = scaleIngredient(rice, 0.5)
    expect(half).toMatchObject({ calories: 103, protein: 2.2, carbs: 22.3, fat: 0.2, portionAmount: 0.5 })
    expect(half.fatsecret?.servings).toBe(0.5)
    expect(scaleIngredient(rice, 1)).toBe(rice)
  })

  it("sets an ingredient to a new amount in its own unit", () => {
    const more = withIngredientAmount(chicken, 150)
    expect(more).toMatchObject({ calories: 248, protein: 46.5, carbs: null, fat: 5.4, portionAmount: 150 })
    expect(withIngredientAmount(chicken, 0)).toBe(chicken)
  })

  it("adds up like the server: whole calories, a missing macro as none", () => {
    expect(ingredientTotals([rice, chicken])).toEqual({ calories: 370, protein: 35.3, carbs: 44.5, fat: 4 })
    expect(ingredientTotals([{ ...chicken, carbs: null }]).carbs).toBeNull()
  })

  it("sends an ingredient for a quantity of its item", () => {
    expect(ingredientRequestFields(rice, 2)).toMatchObject({
      name: "White rice",
      calories: 410,
      portionAmount: 2,
      fatsecretFoodId: "1",
      fatsecretServingId: "10",
      fatsecretServings: 2,
    })
    expect(ingredientRequestFields(chicken)).not.toHaveProperty("fatsecretFoodId")
  })

  it("turns a tray food into an ingredient, and a recipe into its own ingredients", () => {
    const base = { id: "a", mealSlot: "morning" as const, imageUrl: null }
    const [egg] = ingredientsOfDraft({
      ...base,
      description: "Egg",
      quantity: 2,
      unitCalories: 72,
      unitProtein: 6.3,
      unitCarbs: 0.4,
      unitFat: 4.8,
      portionAmount: 1,
      portionUnit: "piece",
      fatsecret: { foodId: "9", servingId: "90", servings: 1 },
    })
    expect(egg).toMatchObject({ name: "Egg", calories: 144, protein: 12.6, portionAmount: 2, portionUnit: "piece" })
    expect(egg.fatsecret?.servings).toBe(2)

    const bowl = ingredientsOfDraft({
      ...base,
      description: "Bowl",
      quantity: 0.5,
      unitCalories: 370,
      unitProtein: 35.3,
      unitCarbs: 44.5,
      unitFat: 4,
      ingredients: [rice, chicken],
    })
    expect(bowl.map((item) => item.name)).toEqual(["White rice", "Chicken breast"])
    expect(bowl[1].portionAmount).toBe(50)
    expect(bowl[0].fatsecret?.servings).toBe(0.5)
  })

  it("tells an unchanged list from an edited one", () => {
    expect(sameIngredients([rice, chicken], [{ ...rice }, { ...chicken }])).toBe(true)
    expect(sameIngredients([rice, chicken], [rice, withIngredientAmount(chicken, 120)])).toBe(false)
    expect(sameIngredients([rice], [rice, chicken])).toBe(false)
  })
})
