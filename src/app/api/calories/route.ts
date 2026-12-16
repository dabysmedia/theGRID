import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { parseYyyyMmDdToStoredDate, utcRangeWhereForCalendarDay } from "@/lib/dateStorage"
import { resolveUserId, UserError } from "@/lib/current-user"
import { assertNotVacationBlocked } from "@/lib/vacation-block-server"
import { normalizeFoodImageUrl } from "@/lib/calories/food-image"
import { isFoodMeasurementUnit } from "@/lib/calories/measurements"
import {
  LEGACY_MEAL_TYPE_FOR_SLOT,
  asMealSlot,
  resolveMealSlot,
  type MealSlot,
} from "@/lib/calories/meal-slots"
import { validateCalorieEntry } from "@/lib/entry-limits"
import {
  keepLinkOnEdit,
  NO_FATSECRET_LINK,
  resolveFatSecretLinkFromBody,
  type FatSecretLinkColumns,
} from "@/lib/fatsecret/link-fields"
import {
  ingredientCreateData,
  parseIngredientList,
  type IngredientData,
} from "@/lib/calories/recipe-ingredients-server"

/** Every read of a row hands back the recipe's ingredients with it (none on an ordinary food). */
const withIngredients = { ingredients: { orderBy: { sortOrder: "asc" as const } } }

type Nutrition = { description: string | null; calories: number; protein: number | null; carbs: number | null; fat: number | null }

function sameNutrition(a: Nutrition, b: Nutrition): boolean {
  const same = (x: number | null, y: number | null) =>
    (x == null && y == null) || (x != null && y != null && Math.abs(x - y) < 0.05)
  return (
    (a.description ?? "").trim() === (b.description ?? "").trim() &&
    same(a.calories, b.calories) &&
    same(a.protein, b.protein) &&
    same(a.carbs, b.carbs) &&
    same(a.fat, b.fat)
  )
}

/**
 * A recipe logged as one food keeps its ingredients. An update that sends a
 * list replaces them; one that sends none (an older client, a move to another
 * block) keeps them while the row's name and numbers are unchanged, and
 * otherwise lets them go, so the row becomes the user's own numbers (as a
 * FatSecret link is dropped in the same case).
 */
function ingredientsOnUpdate(
  existing: Nutrition & { recipeId: string | null; _count: { ingredients: number } },
  next: Nutrition,
  list: IngredientData[] | undefined,
) {
  if (list) return { ingredients: { deleteMany: {}, create: ingredientCreateData(list) } }
  if (existing._count.ingredients === 0 || sameNutrition(existing, next)) return {}
  return { recipeId: null, ingredients: { deleteMany: {} } }
}

/**
 * A FatSecret food (the body carries `fatsecretFoodId` / `fatsecretServingId`
 * / `fatsecretServings`): name and nutrition come from FatSecret itself and the
 * row keeps the ids, so the refresh can re-request them (src/lib/fatsecret).
 */
async function withFatSecretValues<
  T extends { description: string | null; calories: number; protein: number | null; carbs: number | null; fat: number | null },
>(body: Record<string, unknown>, data: T): Promise<T & Partial<FatSecretLinkColumns>> {
  const link = await resolveFatSecretLinkFromBody(body)
  if (!link) return data
  const n = link.nutrition
  return {
    ...data,
    ...(n ? { description: n.description, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat } : {}),
    ...link.columns,
  }
}

/** An update that carries no link keeps the row's link only when its name and numbers did not change. */
function linkOnUpdate(
  existing: Partial<FatSecretLinkColumns> & { description: string | null; calories: number; protein: number | null; carbs: number | null; fat: number | null },
  next: { description: string | null; calories: number; protein: number | null; carbs: number | null; fat: number | null } & Partial<FatSecretLinkColumns>,
): Partial<FatSecretLinkColumns> {
  if (next.fatsecretFoodId !== undefined) return {}
  if (!existing.fatsecretFoodId) return {}
  return keepLinkOnEdit(existing, next) ? {} : NO_FATSECRET_LINK
}

/**
 * The timeline posts a `mealSlot`; older clients (and the saved-meal/recipe
 * paths) post a `mealType`. Accept either and always store both, so one write
 * satisfies the timeline and every legacy reader of `mealType`.
 */
function resolveSlotAndMealType(body: Record<string, unknown>): {
  mealSlot: MealSlot
  mealType: string
} {
  const slot = asMealSlot(body.mealSlot) ?? asMealSlot(body.mealType)
  const rawMealType = typeof body.mealType === "string" ? body.mealType.trim() : ""

  if (slot) {
    // A legacy meal name is only kept when it already belongs to this block —
    // otherwise the two columns would disagree.
    const keepLegacy =
      rawMealType !== "" &&
      asMealSlot(rawMealType) == null &&
      resolveMealSlot({ mealType: rawMealType }) === slot
    return { mealSlot: slot, mealType: keepLegacy ? rawMealType : LEGACY_MEAL_TYPE_FOR_SLOT[slot] }
  }

  if (rawMealType === "") {
    throw new UserError("A meal slot or meal type is required.", 400)
  }
  return { mealSlot: resolveMealSlot({ mealType: rawMealType }), mealType: rawMealType }
}

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const dateParam = searchParams.get("date")

    const where: Record<string, unknown> = { userId }
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      where.date = utcRangeWhereForCalendarDay(dateParam)
    }

    const entries = await prisma.calorieEntry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: withIngredients,
    })
    return NextResponse.json(entries)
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

async function calorieEntryData(body: Record<string, unknown>, userId: string) {
  const dateStr = typeof body.date === "string" ? body.date.trim() : ""
  if (!dateStr) throw new UserError("A date is required.", 400)
  const { mealSlot, mealType } = resolveSlotAndMealType(body)

  let date: Date
  try {
    date = parseYyyyMmDdToStoredDate(dateStr)
  } catch {
    throw new UserError("Invalid date.", 400)
  }
  await assertNotVacationBlocked(userId, dateStr.slice(0, 10))

  // A recipe logged as one food: its numbers are its ingredients' sum, worked out here.
  const recipe = await parseIngredientList(body.ingredients)
  if (recipe === null) throw new UserError("A recipe needs between 1 and 100 valid ingredients.", 400)
  const calories = recipe ? recipe.totals.calories : Math.round(parseFloat(String(body.calories ?? "").trim()))
  const protein = recipe ? recipe.totals.protein : safeOptionalFloat(body.protein)
  const carbs = recipe ? recipe.totals.carbs : safeOptionalFloat(body.carbs)
  const fat = recipe ? recipe.totals.fat : safeOptionalFloat(body.fat)
  const calorieError = validateCalorieEntry(calories, { protein, carbs, fat })
  if (calorieError) throw new UserError(calorieError, 400)
  const portionAmount = safeOptionalFloat(body.portionAmount)

  const values = {
    date,
    mealType,
    mealSlot,
    description:
      typeof body.description === "string" && body.description.trim() !== ""
        ? body.description.trim()
        : null,
    calories,
    protein,
    carbs,
    fat,
    imageUrl: normalizeFoodImageUrl(body.imageUrl),
    portionAmount:
      portionAmount != null && portionAmount > 0 ? portionAmount : null,
    portionUnit: isFoodMeasurementUnit(body.portionUnit)
      ? body.portionUnit
      : null,
    ...(typeof body.oneOff === "boolean" ? { oneOff: body.oneOff } : {}),
    userId,
  }
  if (recipe) {
    const recipeId = typeof body.recipeId === "string" && body.recipeId.trim() !== "" ? body.recipeId.trim() : null
    // The links live on the ingredients; the row itself is not one FatSecret food.
    return { data: { ...values, ...NO_FATSECRET_LINK, recipeId }, ingredients: recipe.items }
  }
  return { data: await withFatSecretValues(body, values), ingredients: undefined }
}

type EntryWrite = Awaited<ReturnType<typeof calorieEntryData>>

function createArgs({ data, ingredients }: EntryWrite) {
  return {
    data: { ...data, ...(ingredients ? { ingredients: { create: ingredientCreateData(ingredients) } } : {}) },
    include: withIngredients,
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json()) as Record<string, unknown>
    if (Array.isArray(body.entries)) {
      if (body.entries.length === 0 || body.entries.length > 100) {
        return NextResponse.json({ error: "Add between 1 and 100 foods." }, { status: 400 })
      }
      const data = await Promise.all(
        body.entries.map((entry) =>
          calorieEntryData(
            entry && typeof entry === "object"
              ? (entry as Record<string, unknown>)
              : {},
            userId,
          ),
        ),
      )
      const entries = await prisma.$transaction(
        data.map((item) => prisma.calorieEntry.create(createArgs(item))),
      )
      return NextResponse.json(entries, { status: 201 })
    }

    const entry = await prisma.calorieEntry.create(createArgs(await calorieEntryData(body, userId)))
    return NextResponse.json(entry, { status: 201 })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[calories POST]", e)
    const dev = process.env.NODE_ENV === "development"
    return NextResponse.json(
      {
        error:
          dev && e instanceof Error
            ? e.message
            : "Could not save entry. Check your connection and try again.",
      },
      { status: 500 }
    )
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = (await req.json()) as Record<string, unknown>

    if (Array.isArray(body.entries)) {
      const rawEntries = body.entries
      const deleteIds = Array.isArray(body.deleteIds)
        ? body.deleteIds
            .filter((id): id is string => typeof id === "string" && id.trim() !== "")
            .map((id) => id.trim())
        : []
      if (rawEntries.length > 100 || deleteIds.length > 100 || rawEntries.length + deleteIds.length === 0) {
        return NextResponse.json(
          { error: "Update between 1 and 100 foods at a time." },
          { status: 400 },
        )
      }

      const entries = rawEntries.map((entry) =>
        entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {},
      )
      const updateIds = entries
        .map((entry) => (typeof entry.id === "string" ? entry.id.trim() : ""))
        .filter(Boolean)
      const touchedIds = [...new Set([...updateIds, ...deleteIds])]
      if (touchedIds.length !== updateIds.length + deleteIds.length) {
        return NextResponse.json({ error: "Duplicate entry ids are not allowed." }, { status: 400 })
      }

      const existingRows =
        touchedIds.length > 0
          ? await prisma.calorieEntry.findMany({
              where: { id: { in: touchedIds }, userId },
              include: { _count: { select: { ingredients: true } } },
            })
          : []
      if (existingRows.length !== touchedIds.length) {
        return NextResponse.json({ error: "One or more foods were not found." }, { status: 404 })
      }
      const existingById = new Map(existingRows.map((row) => [row.id, row]))

      const data = await Promise.all(entries.map((entry) => calorieEntryData(entry, userId)))
      const saved = await prisma.$transaction(async (tx) => {
        const nextEntries = await Promise.all(
          entries.map((entry, index) => {
            const id = typeof entry.id === "string" ? entry.id.trim() : ""
            const existing = id ? existingById.get(id) : undefined
            const { data: values, ingredients } = data[index]
            return id && existing
              ? tx.calorieEntry.update({
                  where: { id },
                  data: {
                    ...values,
                    ...(ingredients ? {} : linkOnUpdate(existing, values)),
                    ...ingredientsOnUpdate(existing, values, ingredients),
                  },
                  include: withIngredients,
                })
              : tx.calorieEntry.create(createArgs(data[index]))
          }),
        )
        if (deleteIds.length > 0) {
          await tx.calorieEntry.deleteMany({ where: { id: { in: deleteIds }, userId } })
        }
        return nextEntries
      })
      return NextResponse.json(saved)
    }

    const id = typeof body.id === "string" ? body.id.trim() : ""
    if (!id) {
      return NextResponse.json({ error: "Entry id is required." }, { status: 400 })
    }

    const dateStr = typeof body.date === "string" ? body.date.trim() : ""
    if (!dateStr) {
      return NextResponse.json({ error: "A date is required." }, { status: 400 })
    }
    const { mealSlot, mealType } = resolveSlotAndMealType(body)

    let date: Date
    try {
      date = parseYyyyMmDdToStoredDate(dateStr)
    } catch {
      return NextResponse.json({ error: "Invalid date." }, { status: 400 })
    }

    await assertNotVacationBlocked(userId, dateStr.slice(0, 10))

    const calories = Math.round(parseFloat(String(body.calories ?? "").trim()))
    const calorieError = validateCalorieEntry(calories, {
      protein: safeOptionalFloat(body.protein),
      carbs: safeOptionalFloat(body.carbs),
      fat: safeOptionalFloat(body.fat),
    })
    if (calorieError) return NextResponse.json({ error: calorieError }, { status: 400 })

    const existing = await prisma.calorieEntry.findFirst({
      where: { id, userId },
      include: { _count: { select: { ingredients: true } } },
    })
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const values = await withFatSecretValues(body, {
      description:
        typeof body.description === "string" && body.description.trim() !== ""
          ? body.description.trim()
          : null,
      calories,
      protein: safeOptionalFloat(body.protein),
      carbs: safeOptionalFloat(body.carbs),
      fat: safeOptionalFloat(body.fat),
    })

    const entry = await prisma.calorieEntry.update({
      where: { id },
      data: {
        date,
        mealType,
        mealSlot,
        ...values,
        ...linkOnUpdate(existing, values),
        ...ingredientsOnUpdate(existing, values, undefined),
        ...("imageUrl" in body
          ? { imageUrl: normalizeFoodImageUrl(body.imageUrl) }
          : {}),
        portionAmount:
          safeOptionalFloat(body.portionAmount) != null &&
          safeOptionalFloat(body.portionAmount)! > 0
            ? safeOptionalFloat(body.portionAmount)
            : null,
        portionUnit: isFoodMeasurementUnit(body.portionUnit)
          ? body.portionUnit
          : null,
      },
      include: withIngredients,
    })
    return NextResponse.json(entry)
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    console.error("[calories PUT]", e)
    const dev = process.env.NODE_ENV === "development"
    return NextResponse.json(
      {
        error:
          dev && e instanceof Error
            ? e.message
            : "Could not update entry. Check your connection and try again.",
      },
      { status: 500 }
    )
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 })

    const { count } = await prisma.calorieEntry.deleteMany({ where: { id, userId } })
    if (!count) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ success: true })
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 })
  }
}
