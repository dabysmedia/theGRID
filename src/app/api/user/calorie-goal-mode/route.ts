import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { resolveUserId, UserError } from "@/lib/current-user"
import { parseCalorieGoalMode } from "@/lib/calorie-goal-mode"
import { loadCalorieGoalMode } from "@/lib/calorie-goal-mode-server"

/** Effective mode (stored, or the default implied by the goal setup) and whether it was picked. */
export async function GET(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const [user, calorieGoalMode] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { calorieGoalMode: true } }),
      loadCalorieGoalMode(userId),
    ])
    return NextResponse.json({
      calorieGoalMode,
      stored: parseCalorieGoalMode(user?.calorieGoalMode) != null,
    })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error("[user calorie-goal-mode GET]", error)
    return NextResponse.json({ error: "Failed to load calorie goal mode." }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await resolveUserId(req)
    const body = await req.json().catch(() => ({}))
    const calorieGoalMode = parseCalorieGoalMode(body?.calorieGoalMode)

    if (!calorieGoalMode) {
      return NextResponse.json(
        { error: "Choose Cutting, Bulking or Maintenance." },
        { status: 400 },
      )
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { calorieGoalMode },
      select: { calorieGoalMode: true },
    })

    return NextResponse.json({ calorieGoalMode: user.calorieGoalMode, stored: true })
  } catch (error) {
    if (error instanceof UserError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error("[user calorie-goal-mode PATCH]", error)
    return NextResponse.json({ error: "Failed to save calorie goal mode." }, { status: 500 })
  }
}
