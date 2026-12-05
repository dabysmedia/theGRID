import "server-only"

import { prisma } from "@/lib/prisma"
import { resolveCalorieGoalMode, type CalorieGoalMode } from "@/lib/calorie-goal-mode"

/**
 * Effective calorie goal mode per profile: the stored `User.calorieGoalMode`, or — for
 * profiles that never picked one — the default implied by their goal setup.
 */
export async function loadCalorieGoalModes(userIds: string[]): Promise<Map<string, CalorieGoalMode>> {
  if (userIds.length === 0) return new Map()
  const [users, bodyweightGoals, calorieGoals] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, calorieGoalMode: true },
    }),
    prisma.longGoal.findMany({
      where: { userId: { in: userIds }, category: "bodyweight", active: true },
      select: { userId: true, direction: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.goal.findMany({
      where: { userId: { in: userIds }, category: "calories", active: true },
      select: { userId: true, direction: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ])
  const firstBy = (rows: { userId: string | null; direction: string }[]) => {
    const map = new Map<string, string>()
    for (const row of rows) if (row.userId && !map.has(row.userId)) map.set(row.userId, row.direction)
    return map
  }
  const bodyweight = firstBy(bodyweightGoals)
  const calories = firstBy(calorieGoals)
  return new Map(
    users.map((user) => [
      user.id,
      resolveCalorieGoalMode(user.calorieGoalMode, {
        bodyweightGoalDirection: bodyweight.get(user.id),
        calorieGoalDirection: calories.get(user.id),
      }),
    ]),
  )
}

export async function loadCalorieGoalMode(userId: string): Promise<CalorieGoalMode> {
  const modes = await loadCalorieGoalModes([userId])
  return modes.get(userId) ?? resolveCalorieGoalMode(null)
}
