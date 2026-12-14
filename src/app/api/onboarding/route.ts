import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { resolveSignedInUserId, UserError } from "@/lib/current-user"
import { CALORIE_GOAL_MODES } from "@/lib/calorie-goal-mode"
import {
  ACTIVITY_LEVELS,
  AGE_MAX_YEARS,
  AGE_MIN_YEARS,
  HEIGHT_MAX_CM,
  HEIGHT_MIN_CM,
  SEXES,
  validateMacroTargets,
} from "@/lib/onboarding/nutrition"
import {
  TRAINING_DAYS_MAX,
  TRAINING_DAYS_MIN,
  TRAINING_GOALS,
} from "@/lib/onboarding/training"
import { loadOnboardingPrefill, saveOnboarding } from "@/lib/onboarding/server"
import { TRAINING_SPLITS } from "@/lib/workouts/training-split"

const submissionSchema = z.object({
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  calorieGoalMode: z.enum(CALORIE_GOAL_MODES),
  weight: z.number().finite(),
  sex: z.enum(SEXES),
  heightCm: z.number().min(HEIGHT_MIN_CM).max(HEIGHT_MAX_CM),
  ageYears: z.number().int().min(AGE_MIN_YEARS).max(AGE_MAX_YEARS),
  activityLevel: z.enum(ACTIVITY_LEVELS),
  targets: z.object({
    calories: z.number().finite(),
    protein: z.number().finite(),
    carbs: z.number().finite(),
    fat: z.number().finite(),
  }),
  trainingGoal: z.enum(TRAINING_GOALS),
  trainingDays: z.number().int().min(TRAINING_DAYS_MIN).max(TRAINING_DAYS_MAX),
  trainingSplit: z.enum(TRAINING_SPLITS),
})

function failure(error: unknown, label: string, fallback: string) {
  if (error instanceof UserError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  console.error(label, error)
  return NextResponse.json({ error: fallback }, { status: 500 })
}

/** What the setup wizard opens with: the profile's current answers and synced data. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveSignedInUserId(req)
    return NextResponse.json(await loadOnboardingPrefill(userId), {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch (error) {
    return failure(error, "[onboarding GET]", "Could not load your setup.")
  }
}

/** Commits the wizard and marks the profile as set up. */
export async function POST(req: NextRequest) {
  try {
    const userId = await resolveSignedInUserId(req)
    const parsed = submissionSchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Some answers are missing or out of range. Go back and check them." },
        { status: 400 },
      )
    }
    const targets = {
      calories: Math.round(parsed.data.targets.calories),
      protein: Math.round(parsed.data.targets.protein),
      carbs: Math.round(parsed.data.targets.carbs),
      fat: Math.round(parsed.data.targets.fat),
    }
    const targetError = validateMacroTargets(targets)
    if (targetError) return NextResponse.json({ error: targetError }, { status: 400 })

    return NextResponse.json(await saveOnboarding(userId, { ...parsed.data, targets }))
  } catch (error) {
    return failure(error, "[onboarding POST]", "Could not save your plan.")
  }
}
