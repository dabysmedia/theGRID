import { addDaysYmdSafe, mondayOnOrBefore } from "@/lib/grid-progress"

export type WeekCalorieAverage = {
  /** Mean calories over the days counted, rounded to a whole calorie. */
  average: number
  /** How many days went into the average. */
  days: number
}

/**
 * This week's average daily calories, shown on the food card as context only. It never
 * feeds grades, points or goal hits.
 *
 * - The week runs Monday through the day before `refDay`. Today is still being logged,
 *   so counting it would drag the average down every morning.
 * - Only days with food logged count, like the Community "calories / logged day" stat.
 * - Null when no earlier day this week has food logged (e.g. every Monday).
 *
 * `last7` is the dashboard series: index 6 is `refDay`, index i is `refDay` − (6 − i).
 */
export function weekAverageCalories(last7: number[], refDay: string): WeekCalorieAverage | null {
  const monday = mondayOnOrBefore(refDay)
  const logged: number[] = []
  for (let i = 0; i < 6; i++) {
    const date = addDaysYmdSafe(refDay, -(6 - i))
    const calories = last7[i] ?? 0
    if (date >= monday && calories > 0) logged.push(calories)
  }
  if (logged.length === 0) return null
  const total = logged.reduce((sum, value) => sum + value, 0)
  return { average: Math.round(total / logged.length), days: logged.length }
}
