import { describe, expect, it } from "vitest"

import { rankAndMergeFoodSearchResults } from "@/lib/calories/food-search-ranking"
import {
  mapFatSecretFood,
  mapFatSecretFoods,
  nutritionForLink,
  parseFatSecretLink,
  pickServing,
} from "@/lib/fatsecret/map"
import { CFA_NUGGETS, CFA_SANDWICH, COLA_CAN, WHITE_BREAD } from "./fixtures"

describe("mapFatSecretFood", () => {
  it("shows a generic food at its default serving and keeps only ids for logging", () => {
    expect(mapFatSecretFood(WHITE_BREAD)).toEqual({
      food_id: "fs:3434",
      food_name: "White Bread",
      brand_name: null,
      food_type: "Generic food",
      serving_description: "1 regular slice",
      serving_size_g: 25,
      calories: 66,
      protein: 1.9,
      carbs: 12.7,
      fat: 0.8,
      image_url: null,
      source: "fatsecret",
      fatsecret_food_id: "3434",
      fatsecret_serving_id: "13525",
    })
  })

  it("keeps the brand and never points at a standardised serving (id 0)", () => {
    const item = mapFatSecretFood(CFA_SANDWICH)!
    expect(item.brand_name).toBe("Chick-fil-A")
    expect(item.fatsecret_serving_id).toBe("4720613")
    expect(item.calories).toBe(420)
    expect(pickServing(CFA_SANDWICH, "0")).toBeNull()
  })

  it("reads a lone serving object as well as an array", () => {
    expect(mapFatSecretFood(CFA_NUGGETS)?.fatsecret_serving_id).toBe("4720640")
  })

  it("does not invent a gram weight for a volume serving", () => {
    expect(mapFatSecretFood(COLA_CAN)?.serving_size_g).toBeNull()
  })

  it("drops foods without a usable serving and duplicates", () => {
    const broken = { food_id: "9", food_name: "Mystery", servings: { serving: [{ serving_id: "0", calories: "10" }] } }
    expect(mapFatSecretFoods([WHITE_BREAD, broken, WHITE_BREAD]).map((f) => f.food_id)).toEqual(["fs:3434"])
  })
})

describe("nutritionForLink", () => {
  it("scales the stored serving by the servings eaten", () => {
    expect(nutritionForLink(CFA_SANDWICH, { servingId: "4720613", servings: 1.5 })).toEqual({
      description: "Chick-fil-A Chicken Sandwich (Chick-fil-A)",
      calories: 630,
      protein: 43.5,
      carbs: 61.5,
      fat: 27,
      servingWeightG: 183,
    })
  })

  it("uses the serving the row points at, not the default", () => {
    expect(nutritionForLink(WHITE_BREAD, { servingId: "13526", servings: 0.5 })?.calories).toBe(133)
  })

  it("answers null when the serving is gone", () => {
    expect(nutritionForLink(WHITE_BREAD, { servingId: "777", servings: 1 })).toBeNull()
  })
})

describe("parseFatSecretLink", () => {
  it("reads the three link fields a client sends", () => {
    expect(
      parseFatSecretLink({ fatsecretFoodId: "3434", fatsecretServingId: "13525", fatsecretServings: 2 }),
    ).toEqual({ foodId: "3434", servingId: "13525", servings: 2 })
  })

  it("ignores missing, malformed or absurd links", () => {
    expect(parseFatSecretLink({})).toBeNull()
    expect(parseFatSecretLink({ fatsecretFoodId: "abc", fatsecretServingId: "1", fatsecretServings: 1 })).toBeNull()
    expect(parseFatSecretLink({ fatsecretFoodId: "1", fatsecretServingId: "0", fatsecretServings: 1 })).toBeNull()
    expect(parseFatSecretLink({ fatsecretFoodId: "1", fatsecretServingId: "2", fatsecretServings: 0 })).toBeNull()
    expect(parseFatSecretLink({ fatsecretFoodId: "1", fatsecretServingId: "2", fatsecretServings: 500 })).toBeNull()
  })
})

describe("FatSecret results in the shared ranking", () => {
  it("ranks Chick-fil-A items for a 'chick fil a sandwich' search and keeps their ids", () => {
    const ranked = rankAndMergeFoodSearchResults("chick fil a sandwich", [
      mapFatSecretFoods([CFA_NUGGETS, CFA_SANDWICH, WHITE_BREAD]),
    ])
    expect(ranked[0]).toMatchObject({ food_name: "Chick-fil-A Chicken Sandwich", fatsecret_food_id: "4851722" })
    expect(ranked.some((food) => food.food_name === "White Bread")).toBe(false)
  })

  it("finds white bread through the cfa-style abbreviations and typos the ranking already allows", () => {
    const ranked = rankAndMergeFoodSearchResults("white bred", [mapFatSecretFoods([WHITE_BREAD, CFA_SANDWICH])])
    expect(ranked.map((food) => food.food_name)).toEqual(["White Bread"])
  })
})
