import type { FoodMeasurementUnit } from "@/lib/calories/measurements"

export interface CatalogFoodResult {
  food_id: string
  food_name: string
  brand_name: string | null
  food_type: string
  serving_description: string | null
  serving_size_g: number | null
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  image_url: string | null
  source?: "catalog" | "openfoodfacts" | "fatsecret" | "usda" | "restaurant"
  /** FatSecret results only: the ids the logged row keeps (their terms allow nothing else). */
  fatsecret_food_id?: string
  fatsecret_serving_id?: string
}

export interface PortionSelection {
  amount: number
  unit: FoodMeasurementUnit
  multiplier: number
}
