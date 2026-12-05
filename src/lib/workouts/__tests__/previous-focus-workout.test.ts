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
  /** Primary muscle per exercise (by index); defaults to Chest. */
  muscles: string[] = [],
): PreviousFocusSessionLike {
  return {
    id,
    name,
    status,
    date: finishedAt.slice(0, 10),
    startedAt: finishedAt,
    finishedAt,
    exercises: JSON.stringify(
      exerciseNames.map((n, i) => ({
        id: `${id}-${n}`,
        name: n,
        notes: "",
        primaryMuscles: [{ name: muscles[i] ?? "Chest", color: "#fff", code: "CH" }],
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

describe("previousFocusWorkoutExercises — how sessions are actually named", () => {
  it("matches a completed session named just the focus label", () => {
    const sessions = [
      s("older", "Chest workout", "2026-11-26T18:00:00Z", ["Pec Deck"]),
      s("dec3", "Chest", "2026-12-03T18:00:00Z", ["Barbell Bench Press", "Incline Dumbbell Press", "Cable Fly"]),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Chest", { focus: "chest" })?.map((e) => e.name),
    ).toEqual(["Barbell Bench Press", "Incline Dumbbell Press", "Cable Fly"])
    // Name match alone works even without the focus id.
    expect(previousFocusWorkoutExercises(sessions, "Chest")?.map((e) => e.name)).toEqual([
      "Barbell Bench Press",
      "Incline Dumbbell Press",
      "Cable Fly",
    ])
  })

  it("still matches the '<Focus> workout' name", () => {
    const sessions = [
      s("plain", "Chest", "2026-11-20T18:00:00Z", ["Pec Deck"]),
      s("suffix", "Chest workout", "2026-11-27T18:00:00Z", ["Dips", "Cable Fly"]),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Chest", { focus: "chest" })?.map((e) => e.name),
    ).toEqual(["Dips", "Cable Fly"])
  })

  it("matches a session with an unrelated name whose exercises mostly target the focus", () => {
    const sessions = [
      s("named", "Chest", "2026-11-20T18:00:00Z", ["Pec Deck"]),
      // 2 of 3 exercises chest-primary → predominantly chest.
      s("monday", "Monday pump", "2026-12-01T18:00:00Z", ["Bench Press", "Cable Fly", "Tricep Pushdown"], "completed", [
        "Chest",
        "chest",
        "Triceps",
      ]),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Chest", { focus: "chest" })?.map((e) => e.name),
    ).toEqual(["Bench Press", "Cable Fly", "Tricep Pushdown"])
  })

  it("counts exactly half as predominant but not less than half", () => {
    const half = s("half", "Session A", "2026-12-01T18:00:00Z", ["Bench Press", "Lat Pulldown"], "completed", [
      "Chest",
      "Lats",
    ])
    expect(previousFocusWorkoutExercises([half], "Chest", { focus: "chest" })?.map((e) => e.name)).toEqual([
      "Bench Press",
      "Lat Pulldown",
    ])
    const minority = s(
      "minority",
      "Session B",
      "2026-12-02T18:00:00Z",
      ["Bench Press", "Lat Pulldown", "Barbell Row"],
      "completed",
      ["Chest", "Lats", "Upper Back"],
    )
    expect(previousFocusWorkoutExercises([minority], "Chest", { focus: "chest" })).toBeNull()
  })

  it("picks the most recent qualifying session across name and muscle matches", () => {
    const sessions = [
      s("by-name", "Back", "2026-11-25T18:00:00Z", ["Deadlift"], "completed", ["Lower Back"]),
      s("by-muscle", "Thursday", "2026-12-03T18:00:00Z", ["Lat Pulldown", "Seated Row"], "completed", [
        "Lats",
        "Rhomboids",
      ]),
      s("current", "Back workout", "2026-12-04T18:00:00Z", ["Pull-up"], "completed", ["Lats"]),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Back", { focus: "back", excludeSessionId: "current" })?.map(
        (e) => e.name,
      ),
    ).toEqual(["Lat Pulldown", "Seated Row"])
  })

  it("still matches a narrow focus (legs) by muscles alone", () => {
    const sessions = [
      s("legday", "Leg day", "2026-12-02T18:00:00Z", ["Back Squat", "Leg Press"], "completed", [
        "Quadriceps",
        "Quadriceps",
      ]),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Legs", { focus: "legs" })?.map((e) => e.name),
    ).toEqual(["Back Squat", "Leg Press"])
  })

  it("falls back (null) when no completed session qualifies by name or muscles", () => {
    const sessions = [
      s("legs", "Leg day", "2026-12-02T18:00:00Z", ["Back Squat", "Leg Press"], "completed", [
        "Quadriceps",
        "Quadriceps",
      ]),
      s("active-chest", "Chest", "2026-12-04T18:00:00Z", ["Bench Press"], "active"),
      s("current", "Chest", "2026-12-04T19:00:00Z", ["Bench Press"]),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Chest", { focus: "chest", excludeSessionId: "current" }),
    ).toBeNull()
  })
})

describe("previousFocusWorkoutExercises — broad focuses match by name only", () => {
  const chestDay = () =>
    s("chest", "Monday pump", "2026-12-03T18:00:00Z", ["Bench Press", "Cable Fly"], "completed", [
      "Chest",
      "Chest",
    ])
  const legDay = () =>
    s("legs", "Leg day", "2026-12-03T18:00:00Z", ["Back Squat", "Leg Press"], "completed", [
      "Quadriceps",
      "Quadriceps",
    ])

  it("Full body no longer matches a session by muscles alone", () => {
    // All exercises are in the full-body muscle set, but the name doesn't match.
    expect(previousFocusWorkoutExercises([chestDay()], "Full body", { focus: "full_body" })).toBeNull()
    expect(previousFocusWorkoutExercises([legDay()], "Full body", { focus: "full_body" })).toBeNull()
  })

  it("Upper does not pull in a Chest session by muscles", () => {
    const sessions = [
      chestDay(),
      s("named-chest", "Chest", "2026-12-04T18:00:00Z", ["Pec Deck"], "completed", ["Chest"]),
    ]
    expect(previousFocusWorkoutExercises(sessions, "Upper", { focus: "upper" })).toBeNull()
  })

  it("Lower does not pull in a Legs session by muscles", () => {
    expect(previousFocusWorkoutExercises([legDay()], "Lower", { focus: "lower" })).toBeNull()
  })

  it("broad focuses still match by name, with or without 'workout'", () => {
    const sessions = [
      s("fb-old", "Full body workout", "2026-11-20T18:00:00Z", ["Deadlift"], "completed", ["Hamstrings"]),
      s("fb-new", " full BODY ", "2026-11-27T18:00:00Z", ["Back Squat", "Bench Press"], "completed", [
        "Quadriceps",
        "Chest",
      ]),
      chestDay(),
    ]
    expect(
      previousFocusWorkoutExercises(sessions, "Full body", { focus: "full_body" })?.map((e) => e.name),
    ).toEqual(["Back Squat", "Bench Press"])
    expect(
      previousFocusWorkoutExercises([sessions[0], chestDay()], "Full body", { focus: "full_body" })?.map(
        (e) => e.name,
      ),
    ).toEqual(["Deadlift"])

    const upper = s("up", "Upper workout", "2026-11-25T18:00:00Z", ["Pull-up", "Overhead Press"], "completed", [
      "Lats",
      "Shoulders",
    ])
    expect(
      previousFocusWorkoutExercises([upper, chestDay()], "Upper", { focus: "upper" })?.map((e) => e.name),
    ).toEqual(["Pull-up", "Overhead Press"])

    const lower = s("low", "Lower", "2026-11-25T18:00:00Z", ["Romanian Deadlift"], "completed", ["Hamstrings"])
    expect(
      previousFocusWorkoutExercises([lower, legDay()], "Lower", { focus: "lower" })?.map((e) => e.name),
    ).toEqual(["Romanian Deadlift"])
  })
})
