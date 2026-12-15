/**
 * FatSecret payloads in the documented JSON shape (numbers as strings,
 * `servings.serving` as an array or a lone object). Ids and values are made
 * up for tests; they are not FatSecret's real records.
 */
import type { FatSecretFood } from "@/lib/fatsecret/map"

export const WHITE_BREAD: FatSecretFood = {
  food_id: "3434",
  food_name: "White Bread",
  food_type: "Generic",
  servings: {
    serving: [
      {
        serving_id: "13525",
        serving_description: "1 regular slice",
        metric_serving_amount: "25.000",
        metric_serving_unit: "g",
        number_of_units: "1.000",
        measurement_description: "regular slice",
        is_default: "1",
        calories: "66",
        carbohydrate: "12.65",
        protein: "1.91",
        fat: "0.82",
      },
      {
        serving_id: "13526",
        serving_description: "100 g",
        metric_serving_amount: "100.000",
        metric_serving_unit: "g",
        number_of_units: "100.000",
        measurement_description: "g",
        calories: "266",
        carbohydrate: "50.61",
        protein: "7.64",
        fat: "3.29",
      },
    ],
  },
}

export const CFA_SANDWICH: FatSecretFood = {
  food_id: "4851722",
  food_name: "Chick-fil-A Chicken Sandwich",
  food_type: "Brand",
  brand_name: "Chick-fil-A",
  servings: {
    // A brand food with one real serving and a standardised 100 g (id 0).
    serving: [
      {
        serving_id: "4720613",
        serving_description: "1 sandwich",
        metric_serving_amount: "183.000",
        metric_serving_unit: "g",
        number_of_units: "1.000",
        measurement_description: "sandwich",
        is_default: "1",
        calories: "420",
        carbohydrate: "41.00",
        protein: "29.00",
        fat: "18.00",
      },
      {
        serving_id: "0",
        serving_description: "100 g",
        metric_serving_amount: "100.000",
        metric_serving_unit: "g",
        calories: "230",
        carbohydrate: "22.40",
        protein: "15.85",
        fat: "9.84",
      },
    ],
  },
}

export const CFA_NUGGETS: FatSecretFood = {
  food_id: "4851730",
  food_name: "Chick-fil-A Nuggets (8 Count)",
  food_type: "Brand",
  brand_name: "Chick-fil-A",
  // A lone serving arrives as an object, not an array.
  servings: {
    serving: {
      serving_id: "4720640",
      serving_description: "1 serving",
      metric_serving_amount: "113.000",
      metric_serving_unit: "g",
      is_default: "1",
      calories: "250",
      carbohydrate: "11.00",
      protein: "27.00",
      fat: "11.00",
    },
  },
}

export const COLA_CAN: FatSecretFood = {
  food_id: "61234",
  food_name: "Coca-Cola Classic",
  food_type: "Brand",
  brand_name: "Coca-Cola",
  servings: {
    serving: [
      {
        serving_id: "99001",
        serving_description: "1 can (12 fl oz)",
        metric_serving_amount: "355.000",
        metric_serving_unit: "ml",
        is_default: "1",
        calories: "140",
        carbohydrate: "39.00",
        protein: "0",
        fat: "0",
      },
    ],
  },
}

export function searchBody(foods: FatSecretFood[]) {
  return {
    foods_search: {
      max_results: "20",
      total_results: String(foods.length),
      page_number: "0",
      results: { food: foods },
    },
  }
}
