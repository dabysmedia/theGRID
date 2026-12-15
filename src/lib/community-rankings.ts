import "server-only"

import {
  addDaysYmdSafe,
  COMMUNITY_START,
  enumerateDaysInclusive,
  type DailyGrade,
  levelFromXp,
  mondayOnOrBefore,
  scoreDay,
} from "@/lib/grid-progress"
import { loadProgression } from "@/lib/progression-data"
import {
  rankByXp,
  rankCrewDay,
  summarizeGrades,
  xpTotals,
  type CommunityStandings,
  type CrewDayGrade,
} from "@/lib/community"
import { localCalendarDayKey } from "@/lib/steps-day"
import { vacationDayCount } from "@/lib/vacation-mode"

/**
 * Lightweight single-day version of the daily standings: each member's grade and rank for `day`,
 * scored exactly like `loadCommunityStandings`. Used by the hub's Crew Board teaser so it doesn't
 * have to fetch the full monthly community payload.
 */
export async function loadCrewDayGrades(
  profiles: { id: string; name: string; timeZone: string | null }[],
  day: string,
): Promise<CrewDayGrade[]> {
  if (day < COMMUNITY_START || profiles.length === 0) return []
  const logs = await loadProgression(profiles, day, day)
  const scores = new Map<string, { score: number; grade: DailyGrade }>()
  for (const [id, log] of logs) {
    const record = log.days.get(day)
    if (!record) continue
    const score = scoreDay(day, record, log.goalsOn(day), log.enabledTracks)
    if (score.performance > 0)
      scores.set(id, { score: Math.round(score.performance * 100), grade: score.grade })
  }
  return rankCrewDay(profiles, scores)
}

export async function loadCommunityStandings(
  profiles: { id: string; timeZone: string | null; createdAt: Date }[],
  firstDay: string,
  lastDay: string,
  today: string,
): Promise<CommunityStandings> {
  const standings: CommunityStandings = {
    daily: {},
    weeks: {},
    month: {},
    levels: {},
    accountRanks: {},
    accountXp: {},
    monthRanks: {},
    monthXp: {},
    xpMonth: today.slice(0, 7),
    accountAverages: {},
    monthGrades: {},
  }
  if (today < COMMUNITY_START) return standings

  const logs = await loadProgression(profiles, COMMUNITY_START, today)
  const firstWeek = mondayOnOrBefore(firstDay)
  const lastWeek = mondayOnOrBefore(lastDay)
  const throughWeeks = addDaysYmdSafe(lastWeek, 6)
  const daily = new Map<
    string,
    Map<string, { score: number; grade: ReturnType<typeof scoreDay>["grade"] }>
  >()
  const weeks = new Map<string, Map<string, { score: number; days: number }>>()
  const month = new Map<string, { score: number; days: number }>()
  const startByProfile = new Map(
    profiles.map((profile) => [
      profile.id,
      localCalendarDayKey(profile.createdAt, profile.timeZone),
    ]),
  )

  function addPeriod(
    table: Map<string, { score: number; days: number }>,
    id: string,
    score: number,
  ) {
    const entry = table.get(id) ?? { score: 0, days: 0 }
    entry.score += score
    entry.days++
    table.set(id, entry)
  }

  function ranks<T extends { score: number }>(rows: Map<string, T>) {
    let previousScore: number | undefined
    let rank = 0
    return [...rows]
      .sort(([, a], [, b]) => b.score - a.score)
      .map(([id, row], index) => {
        if (row.score !== previousScore) rank = index + 1
        previousScore = row.score
        return { id, row, rank }
      })
  }

  const currentMonth = standings.xpMonth
  for (const [id, log] of logs) {
    const xpDays: { day: string; xp: number }[] = []
    let steps = 0
    let workouts = 0
    let cardioMinutes = 0
    let calories = 0
    let calorieDays = 0
    let calorieTargetDays = 0
    const joined = startByProfile.get(id) ?? COMMUNITY_START
    const averagesStart = joined > COMMUNITY_START ? joined : COMMUNITY_START
    const graded: DailyGrade[] = []
    const gradedThisMonth: DailyGrade[] = []
    for (const [day, record] of log.days) {
      const score = scoreDay(day, record, log.goalsOn(day), log.enabledTracks)
      xpDays.push({ day, xp: score.xp })
      // Same "graded day" rule as the daily standings below: a zero score gets no grade.
      if (score.performance > 0) {
        graded.push(score.grade)
        if (day.slice(0, 7) === currentMonth) gradedThisMonth.push(score.grade)
      }
      if (day >= averagesStart) {
        steps += record.steps
        workouts += record.workouts
        cardioMinutes += record.cardioMinutes
        if (record.calories > 0) {
          calories += record.calories
          calorieDays++
          if (score.tracks.some((track) => track.key === "calories" && track.goalHit))
            calorieTargetDays++
        }
      }
      if (score.performance <= 0 || day < firstWeek || day > throughWeeks) continue
      const points = Math.round(score.performance * 100)
      const week = mondayOnOrBefore(day)
      const weekTotals = weeks.get(week) ?? new Map()
      addPeriod(weekTotals, id, points)
      weeks.set(week, weekTotals)
      if (day < firstDay || day > lastDay) continue
      const members = daily.get(day) ?? new Map()
      members.set(id, { score: points, grade: score.grade })
      daily.set(day, members)
      addPeriod(month, id, points)
    }
    const xp = xpTotals(xpDays, currentMonth)
    standings.levels[id] = levelFromXp(xp.allTime).level
    standings.accountXp[id] = xp.allTime
    standings.monthXp[id] = xp.month
    // Vacation days don't count against the averages.
    const elapsedDays = Math.max(
      1,
      (Date.parse(today) - Date.parse(averagesStart)) / 86_400_000 +
        1 -
        vacationDayCount(log.vacations, averagesStart, today),
    )
    const elapsedWeeks = Math.max(1, elapsedDays / 7)
    standings.accountAverages[id] = {
      dailySteps: steps / elapsedDays,
      weeklyWorkouts: workouts / elapsedWeeks,
      weeklyCardioMinutes: cardioMinutes / elapsedWeeks,
      dailyCalories: calorieDays ? calories / calorieDays : null,
      calorieDays,
      calorieTargetDays,
      grades: summarizeGrades(graded),
    }
    standings.monthGrades[id] = summarizeGrades(gradedThisMonth)
  }
  standings.accountRanks = rankByXp(standings.accountXp)
  standings.monthRanks = rankByXp(standings.monthXp)

  for (const day of enumerateDaysInclusive(
    firstDay > COMMUNITY_START ? firstDay : COMMUNITY_START,
    lastDay < today ? lastDay : today,
  )) {
    standings.daily[day] = Object.fromEntries(
      ranks(daily.get(day) ?? new Map()).map(({ id, row, rank }) => [
        id,
        { rank, grade: row.grade },
      ]),
    )
  }
  for (const [week, rows] of weeks) {
    standings.weeks[week] = Object.fromEntries(
      ranks(rows).map(({ id, row, rank }) => [id, { rank, days: row.days }]),
    )
  }
  standings.month = Object.fromEntries(
    ranks(month).map(({ id, row, rank }) => [id, { rank, days: row.days }]),
  )
  return standings
}
