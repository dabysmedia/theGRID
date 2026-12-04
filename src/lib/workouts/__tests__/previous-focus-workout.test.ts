import { describe, expect, it } from "vitest"
import {
  freeFormWorkoutName,
  previousFocusWorkoutExercises,
  type PreviousFocusSessionLike,
} from "../free-form-recommender"

function s(
  id: string,
  name: string,
  finishedAt: string,
  exerciseNames: string[],
  status = "completed",
): PreviousFocusSessionLike {
  return {
    id,
    name,
    status,
    date: finishedAt.slice(0, 10),
    startedAt: finishedAt,
    finishedAt,
    exercises: JSON.stringify(
      exerciseNames.map((n) => ({
        id: `${id}-${n}`,
        name: n,
        notes: "",
        primaryMuscles: [{ name: "Chest", color: "#fff", code: "CH" }],
        secondaryMuscles: [],
        category: "Free weight",
        sets: [{ id: "x", setNumber: 1, weight: 185, reps: 8, type: "working", completed: true }],
      })),
    ),
  }
}

describe("freeFormWorkoutName", () => {
  it("matches the name the free-form builder assigns", () => {
    expect(freeFormWorkoutName("Chest")).toBe("Chest workout")
  })
})

describe("previousFocusWorkoutExercises", () => {
  it("returns the most recent completed workout's exercises in the same order", () => {
    const sessions = [
      s("old", "Chest workout", "2026-11-20T18:00:00Z", ["Barbell Bench Press", "Cable Fly"]),
      s("new", "Chest workout", "2026-11-27T18:00:00Z", ["Cable Fly", "Incline Dumbbell Press", "Dips"]),
      s("back", "Back workout", "2026-12-01T18:00:00Z", ["Lat Pulldown"]),
    ]
    const result = previousFocusWorkoutExercises(sessions, "Chest")
    expect(result?.map((e) => e.name)).toEqual(["Cable Fly", "Incline Dumbbell Press", "Dips"])
    expect(result?.[0]).toEqual({
      name: "Cable Fly",
      primaryMuscles: [{ name: "Chest", color: "#fff", code: "CH" }],
      secondaryMuscles: [],
      category: "Free weight",
    })
  })

  it("does not carry over sets, reps or weights", () => {
    const result = previousFocusWorkoutExercises(
      [s("a", "Chest workout", "2026-11-27T18:00:00Z", ["Barbell Bench Press"])],
      "Chest",
    )
    expect(result?.[0]).not.toHaveProperty("sets")
  })

  it("ignores non-completed sessions, other focuses, and the current session", () => {
    const sessions = [
      s("done", "Chest workout", "2026-11-20T18:00:00Z", ["Barbell Bench Press"]),
      s("active", "Chest workout", "2026-12-04T18:00:00Z", ["Cable Fly"], "active"),
      s("current", "Chest workout", "2026-12-03T18:00:00Z", ["Pec Deck"]),
      s("legs", "Legs workout", "2026-12-02T18:00:00Z", ["Back Squat"]),
    ]
    const result = previousFocusWorkoutExercises(sessions, "Chest", {
      excludeSessionId: "current",
    })
    expect(result?.map((e) => e.name)).toEqual(["Barbell Bench Press"])
  })

  it("matches names case-insensitively and accepts array-shaped exercises", () => {
    const result = previousFocusWorkoutExercises(
      [
        {
          id: "a",
          name: " chest WORKOUT ",
          status: "Completed",
          date: "2026-11-27",
          exercises: [{ name: "Barbell Bench Press" }, { name: "" }, { name: "Cable Fly" }],
        },
      ],
      "Chest",
    )
    expect(result?.map((e) => e.name)).toEqual(["Barbell Bench Press", "Cable Fly"])
    expect(result?.[0].primaryMuscles).toEqual([])
  })

  it("skips a most-recent workout with no exercises", () => {
    const sessions = [
      s("older", "Chest workout", "2026-11-20T18:00:00Z", ["Barbell Bench Press"]),
      s("empty", "Chest workout", "2026-11-27T18:00:00Z", []),
    ]
    expect(previousFocusWorkoutExercises(sessions, "Chest")?.map((e) => e.name)).toEqual([
      "Barbell Bench Press",
    ])
  })

  it("returns null when there is no previous workout for the focus", () => {
    const sessions = [s("back", "Back workout", "2026-12-01T18:00:00Z", ["Lat Pulldown"])]
    expect(previousFocusWorkoutExercises(sessions, "Chest")).toBeNull()
    expect(previousFocusWorkoutExercises([], "Chest")).toBeNull()
  })
})
