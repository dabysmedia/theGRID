import { describe, expect, it } from "vitest"
import {
  gradeSuggestionLabel,
  nextGradeBand,
  suggestGradeBoost,
} from "@/lib/grade-suggestion"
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

  it("never suggests anything that doesn't lift the band and never suggests food", () => {
    for (const values of [day({ steps: 4000 }), day({ steps: 6000 }), day({ steps: 9000 }), day({})]) {
      const suggestion = suggest(values)!
      expect(["steps", "cardio", "workout", "workoutCardio"]).toContain(suggestion.kind)
      expect(["F", "C", "B", "A", "S"].indexOf(suggestion.grade)).toBeGreaterThan(
        ["F", "C", "B", "A", "S"].indexOf(gradeOf(values)),
      )
    }
  })

  it("an A day with no reachable S (food not on goal) shows nothing", () => {
    const values = day({ workouts: 1, cardioMinutes: 20, steps: 5000 })
    expect(gradeOf(values)).toBe("A")
    expect(suggest(values)).toBeNull()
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
