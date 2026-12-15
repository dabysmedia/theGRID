import { describe, expect, it } from "vitest"
import {
  gradeSuggestionLabel,
  nextGradeBand,
  pickNextWorkout,
  suggestGradeBoost,
  type SuggestionContext,
  type SuggestionWeek,
  type WorkoutPick,
} from "@/lib/grade-suggestion"
import { trainingSplitFocuses } from "@/lib/workouts/training-split"
import {
  emptyDayValues,
  scoreDay,
  TRACK_ORDER,
  type DayValues,
  type ProgressGoals,
} from "@/lib/grid-progress"

const DATE = "2026-12-05"
const goals: ProgressGoals = {
  calories: { target: 2000, mode: "cut" },
  steps: { target: 10000, direction: "up" },
  sleep: { target: 8, direction: "up" },
  water: { target: 32, direction: "up" },
}
const tracks = [...TRACK_ORDER]

function day(partial: Partial<DayValues>): DayValues {
  return { ...emptyDayValues(), ...partial }
}
const gradeOf = (values: DayValues) => scoreDay(DATE, values, goals, tracks).grade
const suggest = (values: DayValues) => suggestGradeBoost(DATE, values, goals, tracks)

describe("nextGradeBand", () => {
  it("steps up one band and stops at S", () => {
    expect(nextGradeBand("F")).toBe("C")
    expect(nextGradeBand("C")).toBe("B")
    expect(nextGradeBand("B")).toBe("A")
    expect(nextGradeBand("A")).toBe("S")
    expect(nextGradeBand("S")).toBeNull()
  })
})

describe("suggestGradeBoost", () => {
  it("workout done + 5 cardio min suggests the exact 10 more minutes for the A floor", () => {
    const values = day({ workouts: 1, cardioMinutes: 5, steps: 4000 })
    expect(gradeOf(values)).toBe("B")
    const suggestion = suggest(values)
    expect(suggestion).toMatchObject({ kind: "cardio", cardioMinutes: 10, grade: "A" })
    expect(gradeSuggestionLabel(suggestion!)).toBe("Cardio · 10 min")
  })

  it("at 9,000 steps with nothing else suggests the last 1,000 steps for B, not cardio", () => {
    const values = day({ steps: 9000 })
    expect(gradeOf(values)).toBe("C")
    const suggestion = suggest(values)
    expect(suggestion).toMatchObject({ kind: "steps", steps: 1000, grade: "B" })
    expect(gradeSuggestionLabel(suggestion!)).toBe("1,000 steps")
  })

  it("a big steps gap loses to a short cardio session on an active C day", () => {
    const values = day({ steps: 6000 })
    expect(gradeOf(values)).toBe("C")
    // 4,000 steps (~40 min walking) vs a 30-min real cardio session vs a workout:
    // cardio is the cheapest path to B.
    expect(suggest(values)).toMatchObject({ kind: "cardio", cardioMinutes: 30, grade: "B" })
  })

  it("never suggests anything that doesn't lift the band and never suggests food below S", () => {
    for (const values of [day({ steps: 4000 }), day({ steps: 6000 }), day({ steps: 9000 }), day({})]) {
      const suggestion = suggest(values)!
      expect(["steps", "cardio", "workout", "workoutCardio"]).toContain(suggestion.kind)
      expect(suggestion.grade).not.toBe("S")
      expect(["F", "C", "B", "A", "S"].indexOf(suggestion.grade)).toBeGreaterThan(
        ["F", "C", "B", "A", "S"].indexOf(gradeOf(values)),
      )
    }
  })

  it("an A day over a cut calorie target can't reach S by logging more and shows nothing", () => {
    const values = day({ workouts: 1, cardioMinutes: 20, steps: 5000, calories: 2500 })
    expect(gradeOf(values)).toBe("A")
    expect(suggest(values)).toBeNull()
  })

  it("an A day suggests the cheapest full combo to S, food included", () => {
    const values = day({ workouts: 1, cardioMinutes: 20, steps: 5000 })
    expect(gradeOf(values)).toBe("A")
    const suggestion = suggest(values)!
    expect(suggestion).toMatchObject({
      kind: "combo",
      workout: null,
      cardioMinutes: 10,
      steps: 5000,
      food: true,
      grade: "S",
    })
    expect(gradeSuggestionLabel(suggestion)).toBe("Cardio · 10 min + 5,000 steps + food on goal")
    expect(gradeOf(day({ workouts: 1, cardioMinutes: 30, steps: 10000, calories: 2000 }))).toBe("S")
  })

  it("an A day missing only food suggests food on goal", () => {
    const values = day({ workouts: 1, cardioMinutes: 30, steps: 10000 })
    expect(gradeOf(values)).toBe("A")
    const suggestion = suggest(values)!
    expect(suggestion).toMatchObject({ kind: "combo", food: true, grade: "S" })
    expect(gradeSuggestionLabel(suggestion)).toBe("Food on goal")
  })

  it("an A day from cardio alone suggests the workout that completes S", () => {
    const values = day({ cardioMinutes: 60, steps: 10000, calories: 1800 })
    expect(gradeOf(values)).toBe("A")
    expect(suggest(values)).toMatchObject({ kind: "workout", grade: "S" })
  })

  it("a B day with nothing logged (steps only) suggests the cheapest path to the A floor", () => {
    const values = day({ steps: 10000 })
    expect(gradeOf(values)).toBe("B")
    // With the step goal met, 30 min of cardio floors it at A — cheaper than 60 min of
    // cardio alone or a workout + 15 min.
    const suggestion = suggest(values)!
    expect(suggestion).toMatchObject({ kind: "cardio", cardioMinutes: 30, grade: "A" })
    expect(suggestion.effortMinutes).toBe(30)
  })

  it("steps at goal + 25 cardio min with no workout suggests the 5 more minutes for A", () => {
    const values = day({ steps: 10000, cardioMinutes: 25 })
    expect(gradeOf(values)).toBe("B")
    const suggestion = suggest(values)!
    expect(suggestion).toMatchObject({ kind: "cardio", cardioMinutes: 5, grade: "A" })
    expect(gradeSuggestionLabel(suggestion)).toBe("Cardio · 5 min")
  })

  it("near the step goal with 30 cardio min, the missing steps can be the path to A", () => {
    const values = day({ steps: 9800, cardioMinutes: 30 })
    expect(gradeOf(values)).toBe("B")
    // 200 steps (~2 min walking) beats a workout or 30 more cardio minutes.
    expect(suggest(values)).toMatchObject({ kind: "steps", steps: 200, grade: "A" })
  })

  it("a B day from one real cardio session reaches A", () => {
    const values = day({ cardioMinutes: 30 })
    expect(gradeOf(values)).toBe("B")
    expect(suggest(values)).toMatchObject({ grade: "A" })
  })

  it("every non-S day gets a suggestion that lifts it a band when one is reachable", () => {
    const rank = ["F", "C", "B", "A", "S"]
    for (const workouts of [0, 1])
      for (const cardioMinutes of [0, 5, 15, 30, 45, 59])
        for (const steps of [0, 3000, 5000, 8000, 10000])
          for (const calories of [0, 1800]) {
            const values = day({ workouts, cardioMinutes, steps, calories })
            const current = gradeOf(values)
            const suggestion = suggest(values)
            if (current === "S") {
              expect(suggestion).toBeNull()
              continue
            }
            expect(suggestion, JSON.stringify(values)).not.toBeNull()
            expect(rank.indexOf(suggestion!.grade)).toBeGreaterThan(rank.indexOf(current))
          }
  })

  it("an A day missing only activity parts of S suggests the activity that completes it", () => {
    const values = day({ workouts: 1, cardioMinutes: 30, steps: 8000, calories: 1800 })
    expect(gradeOf(values)).toBe("A")
    expect(suggest(values)).toMatchObject({ kind: "steps", steps: 2000, grade: "S" })
  })

  it("an S day shows nothing", () => {
    const values = day({ workouts: 1, cardioMinutes: 30, steps: 10000, calories: 1800 })
    expect(gradeOf(values)).toBe("S")
    expect(suggest(values)).toBeNull()
  })

  it("a 4,999-step day is dead and its suggestion lifts it off F", () => {
    const values = day({ steps: 4999 })
    expect(gradeOf(values)).toBe("F")
    expect(suggest(values)!.grade).not.toBe("F")
  })

  it("a dead day suggests a workout or cardio that lifts it off F", () => {
    const values = day({ steps: 500 })
    expect(gradeOf(values)).toBe("F")
    const suggestion = suggest(values)!
    expect(["cardio", "workout"]).toContain(suggestion.kind)
    expect(suggestion.grade).not.toBe("F")
  })

  it("a B workout-only day suggests the 15 cardio minutes that floor it at A", () => {
    const values = day({ workouts: 1, steps: 2000 })
    expect(gradeOf(values)).toBe("B")
    expect(suggest(values)).toMatchObject({ kind: "cardio", cardioMinutes: 15, grade: "A" })
  })

  it("workout done and steps near 10k suggests the walk to the 10k A line, not cardio", () => {
    const values = day({ workouts: 1, steps: 9200 })
    expect(gradeOf(values)).toBe("B")
    // 800 steps (~8 min walking) beats 15 min of cardio.
    const suggestion = suggest(values)!
    expect(suggestion).toMatchObject({ kind: "steps", steps: 800, grade: "A" })
    expect(gradeSuggestionLabel(suggestion)).toBe("800 steps")
  })

  it("the 10k walk is suggested even when a low step goal is already met", () => {
    const lowGoal: ProgressGoals = { ...goals, steps: { target: 8000, direction: "up" } }
    const values = day({ workouts: 1, steps: 9200 })
    expect(scoreDay(DATE, values, lowGoal, tracks).grade).toBe("B")
    expect(suggestGradeBoost(DATE, values, lowGoal, tracks)).toMatchObject({
      kind: "steps",
      steps: 800,
      grade: "A",
    })
  })

  it("with a step goal above 10k, the walk is to 10k, not to the goal", () => {
    const highGoal: ProgressGoals = { ...goals, steps: { target: 12000, direction: "up" } }
    const values = day({ workouts: 1, steps: 9500 })
    expect(scoreDay(DATE, values, highGoal, tracks).grade).toBe("B")
    expect(suggestGradeBoost(DATE, values, highGoal, tracks)).toMatchObject({
      kind: "steps",
      steps: 500,
      grade: "A",
    })
  })

  it("workout done but steps far from 10k still suggests the shorter cardio", () => {
    const values = day({ workouts: 1, steps: 6000 })
    expect(gradeOf(values)).toBe("B")
    // 4,000 steps (~40 min) loses to 15 min of cardio.
    expect(suggest(values)).toMatchObject({ kind: "cardio", cardioMinutes: 15, grade: "A" })
  })

  it("an A from workout + 10k steps suggests the real cardio and food that complete S", () => {
    const values = day({ workouts: 1, steps: 10500 })
    expect(gradeOf(values)).toBe("A")
    const suggestion = suggest(values)!
    expect(suggestion).toMatchObject({ kind: "combo", cardioMinutes: 30, food: true, grade: "S" })
    expect(gradeSuggestionLabel(suggestion)).toBe("Cardio · 30 min + food on goal")
  })

  it("labels workout suggestions, referencing a planned session when there is one", () => {
    expect(
      gradeSuggestionLabel({ kind: "workout", planned: true, grade: "B", effortMinutes: 45 }),
    ).toBe("Finish your planned workout")
    expect(
      gradeSuggestionLabel({ kind: "workout", planned: false, grade: "B", effortMinutes: 45 }),
    ).toBe("Workout")
    expect(
      gradeSuggestionLabel({
        kind: "workoutCardio",
        planned: false,
        cardioMinutes: 15,
        grade: "A",
        effortMinutes: 60,
      }),
    ).toBe("Workout + cardio · 15 min")
  })

  it("a B day with a planned session still open still finds the cheapest path to A", () => {
    const values = day({ workouts: 1, plannedWorkouts: 1, steps: 2000 })
    expect(gradeOf(values)).toBe("B")
    expect(suggest(values)).toMatchObject({ kind: "cardio", cardioMinutes: 15, grade: "A" })
  })

  it("is a pure preview: the input day is left untouched", () => {
    const values = day({ workouts: 1, cardioMinutes: 5, steps: 4000, plannedWorkouts: 1 })
    const before = JSON.stringify(values)
    suggest(values)
    expect(JSON.stringify(values)).toBe(before)
  })
})

const PUSH: WorkoutPick = { name: "Push Day", source: "routine", templateId: "t-push", sessionId: null }
function week(partial: Partial<SuggestionWeek>): SuggestionWeek {
  return { goal: 3, done: 0, plannedAhead: 0, plannedAheadDays: 0, daysLeft: 3, mode: "calendar", ...partial }
}
const withContext = (values: DayValues, context: SuggestionContext) =>
  suggestGradeBoost(DATE, values, goals, tracks, { hour: 14, workout: PUSH, ...context })

describe("suggestGradeBoost with the member's week", () => {
  it("with the week's gym days covered by plans and today unplanned, never suggests the gym", () => {
    // Dead day: a workout (45 min) is the cheapest lift on its own, and stays out once
    // 2 done + 1 planned ahead cover a goal of 3.
    const values = day({ steps: 1000 })
    const suggestion = withContext(values, {
      week: week({ done: 2, plannedAhead: 1, plannedAheadDays: 1, daysLeft: 2 }),
    })!
    expect(suggestion.kind).not.toBe("workout")
    expect(gradeSuggestionLabel(suggestion)).not.toMatch(/Workout/)
    expect(suggestion.reason).toBe("Gym days covered: 2 done, 1 planned")
    expect(suggestion.alternative == null || !/Workout/.test(gradeSuggestionLabel(suggestion.alternative))).toBe(true)
  })

  it("with the weekly goal already hit, says so and offers steps or cardio", () => {
    const suggestion = withContext(day({ steps: 1000 }), { week: week({ done: 3 }) })!
    expect(["steps", "cardio"]).toContain(suggestion.kind)
    expect(suggestion.reason).toBe("3 of 3 workouts done this week")
  })

  it("still suggests the workout when only a workout can reach the next band", () => {
    // A from cardio alone: S needs the workout, budget or not.
    const values = day({ cardioMinutes: 60, steps: 10000, calories: 1900 })
    expect(gradeOf(values)).toBe("A")
    const suggestion = withContext(values, { week: week({ done: 3 }) })!
    expect(suggestion).toMatchObject({ kind: "workout", grade: "S" })
  })

  it("behind on the goal, recommends the next routine by name with the week's count", () => {
    const suggestion = withContext(day({ steps: 1000 }), { week: week({ done: 1, daysLeft: 4 }) })!
    expect(suggestion).toMatchObject({ kind: "workout", routine: PUSH })
    expect(gradeSuggestionLabel(suggestion)).toBe("Workout · Push Day")
    expect(suggestion.reason).toBe("1 of 3 done this week")
    expect(suggestion.alternative).toBeTruthy()
  })

  it("on the last open day to make the goal, the workout leads over a short walk", () => {
    const values = day({ steps: 9000 })
    // Without the week, 1,000 steps for B is the pick.
    expect(suggest(values)).toMatchObject({ kind: "steps" })
    const suggestion = withContext(values, { week: week({ done: 2, daysLeft: 0 }) })!
    expect(suggestion).toMatchObject({ kind: "workout" })
    expect(suggestion.reason).toBe("Needed for 3 this week")
    expect(suggestion.alternative).toMatchObject({ kind: "steps", steps: 1000 })
  })

  it("leads with today's planned session, by its name", () => {
    const planned: WorkoutPick = { name: "Legs", source: "planned", templateId: null, sessionId: "s1" }
    const suggestion = withContext(day({ steps: 9000, plannedWorkouts: 1 }), {
      week: week({ done: 2, daysLeft: 2 }),
      workout: planned,
    })!
    expect(suggestion).toMatchObject({ kind: "workout", planned: true, routine: planned })
    expect(gradeSuggestionLabel(suggestion)).toBe("Planned · Legs")
    expect(suggestion.reason).toBe("Planned for today · 2 of 3 done this week")
  })

  it("a planned day still suggests the plan even when the budget is covered", () => {
    const suggestion = withContext(day({ steps: 1000, plannedWorkouts: 1 }), {
      week: week({ done: 2, plannedAhead: 1, plannedAheadDays: 1 }),
    })!
    expect(suggestion.kind).toBe("workout")
  })

  it("late at night a fresh gym trip loses to cardio", () => {
    const values = day({ steps: 1000 })
    const daytime = withContext(values, { week: week({ done: 1, daysLeft: 4 }) })!
    expect(daytime.kind).toBe("workout")
    const late = withContext(values, { hour: 22, week: week({ done: 1, daysLeft: 4 }) })!
    expect(late.kind).not.toBe("workout")
  })

  it("never pushes a second session on a day already trained", () => {
    const values = day({ workouts: 1, steps: 2000 })
    const suggestion = withContext(values, { week: week({ done: 1, daysLeft: 0 }) })!
    expect(suggestion).toMatchObject({ kind: "cardio", cardioMinutes: 15, grade: "A" })
  })

  it("cardio planned today is named as the reason", () => {
    const values = day({ workouts: 1, steps: 2000 })
    const suggestion = withContext(values, { plannedCardioMinutes: 30, week: week({ done: 1 }) })!
    expect(suggestion).toMatchObject({ kind: "cardio", cardioMinutes: 15 })
    expect(suggestion.reason).toBe("30 min cardio planned today")
  })

  it("without a context, behaves exactly as before (no alternative, no reason)", () => {
    const suggestion = suggest(day({ steps: 9000 }))!
    expect(suggestion.alternative).toBeUndefined()
    expect(suggestion.reason).toBeUndefined()
  })
})

describe("pickNextWorkout", () => {
  const focuses = trainingSplitFocuses("upper_lower")
  const routines = [
    { id: "a", name: "Push Day" },
    { id: "b", name: "Pull Day" },
    { id: "c", name: "Leg Day" },
  ]

  it("today's plan wins", () => {
    expect(
      pickNextWorkout({
        plannedToday: [{ id: "s1", name: "Pull Day", templateId: "b" }],
        routines,
        recent: [],
        focuses,
      }),
    ).toEqual({ name: "Pull Day", source: "planned", templateId: "b", sessionId: "s1" })
  })

  it("picks the routine in rotation done longest ago", () => {
    const pick = pickNextWorkout({
      plannedToday: [],
      routines,
      recent: [
        { name: "Push Day", date: "2026-12-04" },
        { name: "pull day", date: "2026-12-02" },
        { name: "Leg Day", date: "2026-12-03" },
        { name: "Push Day", date: "2026-11-30" },
      ],
      focuses,
    })
    expect(pick).toMatchObject({ name: "Pull Day", source: "routine", templateId: "b" })
  })

  it("leaves out routines not done in the window", () => {
    const pick = pickNextWorkout({
      plannedToday: [],
      routines,
      recent: [
        { name: "Push Day", date: "2026-12-04" },
        { name: "Leg Day", date: "2026-12-03" },
      ],
      focuses,
    })
    expect(pick?.name).toBe("Leg Day")
  })

  it("follows the split when the member trains by focus", () => {
    const pick = pickNextWorkout({
      plannedToday: [],
      routines,
      recent: [{ name: "Upper workout", date: "2026-12-04" }],
      focuses,
    })
    expect(pick).toMatchObject({ name: "Lower", source: "split" })
  })

  it("with no history, the first routine, else the first focus", () => {
    expect(pickNextWorkout({ plannedToday: [], routines, recent: [], focuses })?.name).toBe("Push Day")
    expect(pickNextWorkout({ plannedToday: [], routines: [], recent: [], focuses })?.name).toBe("Upper")
  })
})
