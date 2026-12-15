import { updateHiddenFoods } from "@/lib/calories/hidden-foods"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import {
  inferSavedFoodCategory,
  isSavedFoodCategory,
  type SavedFoodCategory,
} from "@/lib/calories/saved-food-category"
import { normalizeFoodImageUrl } from "@/lib/calories/food-image"
import { isFoodMeasurementUnit } from "@/lib/calories/measurements"
import { keepLinkOnEdit, NO_FATSECRET_LINK, resolveFatSecretLinkFromBody } from "@/lib/fatsecret/link-fields"

const ALLOWED_MEAL_TAGS = new Set(["breakfast", "lunch", "dinner", "snack"])

/** Multiple tags stored as comma-separated `mealType` (e.g. `breakfast,lunch`). */
function splitStoredMealTags(mealType: string): string[] {
  if (!mealType?.trim()) return []
  return [
    ...new Set(
      mealType
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter((t) => ALLOWED_MEAL_TAGS.has(t))
    ),
  ]
}

function normalizeMealTagsFromBody(body: Record<string, unknown>): string[] | null {
  if (Array.isArray(body.mealTags)) {
    const tags = body.mealTags
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim().toLowerCase())
      .filter((t) => ALLOWED_MEAL_TAGS.has(t))
    const unique = [...new Set(tags)]
    return unique.length > 0 ? unique : null
  }
  const single = typeof body.mealType === "string" ? body.mealType.trim().toLowerCase() : ""
  if (single && ALLOWED_MEAL_TAGS.has(single)) return [single]
  return null
}

function normalizeFoodCategory(
  body: Record<string, unknown>,
  fallback: { name: string; mealType: string; calories: number },
): SavedFoodCategory {
  if (isSavedFoodCategory(body.foodCategory)) return body.foodCategory
  return inferSavedFoodCategory(fallback)
}

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const mealType = searchParams.get("mealType")

    const meals = await prisma.savedMeal.findMany({
      where: { userId },
      orderBy: { useCount: "desc" },
    })
    const categorizedMeals = meals.map((meal) => ({
      ...meal,
      foodCategory: isSavedFoodCategory(meal.foodCategory)
        ? meal.foodCategory
        : inferSavedFoodCategory(meal),
    }))
    const uncategorized = categorizedMeals.filter(
      (meal, index) => meal.foodCategory !== meals[index].foodCategory,
    )
    if (uncategorized.length > 0) {
      await Promise.allSettled(
        uncategorized.map((meal) =>
          prisma.savedMeal.update({
            where: { id: meal.id },
            data: { foodCategory: meal.foodCategory },
          }),
        ),
      )
    }
    if (mealType) {
      const mt = mealType.trim().toLowerCase()
      if (ALLOWED_MEAL_TAGS.has(mt)) {
        return NextResponse.json(
          categorizedMeals.filter((meal) => splitStoredMealTags(meal.mealType).includes(mt)),
        )
      }
    }
    return NextResponse.json(categorizedMeals)
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to fetch" }, { status: 500 })
  }
}

function safeOptionalFloat(v: unknown): number | null {
  if (v == null || v === "") return null
  const n = parseFloat(String(v).trim())
  return Number.isFinite(n) ? n : null
}

function safePositiveFloat(v: unknown, fallback: number): number {
  const n = parseFloat(String(v ?? "").trim())
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json()) as Record<string, unknown>
    const name = typeof body.name === "string" ? body.name.trim() : ""
    const tags = normalizeMealTagsFromBody(body)
    if (!name || !tags) {
      return NextResponse.json(
        { error: "Name and at least one meal tag (breakfast, lunch, dinner, snack) are required." },
        { status: 400 }
      )
    }
    const calories = Math.round(parseFloat(String(body.calories ?? "").trim()))
    if (!Number.isFinite(calories) || calories < 0) {
      return NextResponse.json({ error: "Valid calories are required." }, { status: 400 })
    }
    const mealType = tags.join(",")
    // A FatSecret food keeps only its ids; name and numbers come from FatSecret
    // and are re-requested by the refresh (src/lib/fatsecret/refresh.ts).
    const link = await resolveFatSecretLinkFromBody(body)
    const n = link?.nutrition
    const meal = await prisma.savedMeal.create({
      data: {
        name: n?.description ?? name,
        mealType,
        foodCategory: normalizeFoodCategory(body, { name, mealType, calories }),
        calories: n?.calories ?? calories,
        protein: n ? n.protein : safeOptionalFloat(body.protein),
        carbs: n ? n.carbs : safeOptionalFloat(body.carbs),
        fat: n ? n.fat : safeOptionalFloat(body.fat),
        imageUrl: normalizeFoodImageUrl(body.imageUrl),
        servingAmount: safePositiveFloat(body.servingAmount, 1),
        servingUnit: isFoodMeasurementUnit(body.servingUnit)
          ? body.servingUnit
          : "serving",
        servingWeightG: n ? n.servingWeightG : safeOptionalFloat(body.servingWeightG),
        ...(link?.columns ?? {}),
        userId,
      },
    })
    return NextResponse.json(meal, { status: 201 })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[saved-meals POST]", e)
    const dev = process.env.NODE_ENV === "development"
    return NextResponse.json(
      {
        error:
          dev && e instanceof Error
            ? e.message
            : "Could not save meal. Check your connection and try again.",
      },
      { status: 500 }
    )
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 })

    const existing = await prisma.savedMeal.findFirst({ where: { id, userId } })
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const body = (await req.json()) as Record<string, unknown>
    const name = typeof body.name === "string" ? body.name.trim() : ""
    const tags = normalizeMealTagsFromBody(body)
    if (!name || !tags) {
      return NextResponse.json(
        { error: "Name and at least one meal tag (breakfast, lunch, dinner, snack) are required." },
        { status: 400 }
      )
    }
    const calories = Math.round(parseFloat(String(body.calories ?? "").trim()))
    if (!Number.isFinite(calories) || calories < 0) {
      return NextResponse.json({ error: "Valid calories are required." }, { status: 400 })
    }

    const mealType = tags.join(",")
    const values = {
      name,
      calories,
      protein: safeOptionalFloat(body.protein),
      carbs: safeOptionalFloat(body.carbs),
      fat: safeOptionalFloat(body.fat),
    }
    // Editing a FatSecret food without changing it (tags, photo, portion) keeps
    // the link; changing its name or numbers makes it the user's own food.
    const unlink = existing.fatsecretFoodId != null && !keepLinkOnEdit(existing, values)
    const meal = await prisma.savedMeal.update({
      where: { id },
      data: {
        ...values,
        mealType,
        foodCategory: normalizeFoodCategory(body, { name, mealType, calories }),
        ...(unlink ? NO_FATSECRET_LINK : {}),
        ...("imageUrl" in body
          ? { imageUrl: normalizeFoodImageUrl(body.imageUrl) }
          : {}),
        servingAmount: safePositiveFloat(body.servingAmount, existing.servingAmount),
        servingUnit: isFoodMeasurementUnit(body.servingUnit)
          ? body.servingUnit
          : existing.servingUnit,
        servingWeightG:
          "servingWeightG" in body
            ? safeOptionalFloat(body.servingWeightG)
            : existing.servingWeightG,
      },
    })
    return NextResponse.json(meal)
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[saved-meals PUT]", e)
    return NextResponse.json({ error: "Failed to update" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 })

    const existing = await prisma.savedMeal.findFirst({ where: { id, userId } })
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const meal = await prisma.savedMeal.update({
      where: { id },
      data: { useCount: { increment: 1 } },
    })
    return NextResponse.json(meal)
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to update" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 })

    const deleted = await prisma.$transaction(async (tx) => {
      const meal = await tx.savedMeal.findFirst({ where: { id, userId } })
      if (!meal) return false
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { hiddenFoodNamesJson: true } })
      await tx.user.update({ where: { id: userId }, data: { hiddenFoodNamesJson: updateHiddenFoods(user.hiddenFoodNamesJson, meal.name, true) } })
      await tx.savedMeal.delete({ where: { id: meal.id } })
      return true
    })
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 })
  }
}
