import { describe, expect, it } from "vitest"
import {
  filterRoutines,
  parseRoutineExercises,
  parseRoutineTags,
  routineMuscleGroups,
  routinePreview,
  routineSetCount,
  routineTagCounts,
  type RoutineLike,
} from "@/lib/workouts/routine-browse"

const push: RoutineLike = {
  id: "push",
  name: "Push Day",
  tags: JSON.stringify(["Strength", "Hypertrophy"]),
  exercises: JSON.stringify([
    {
      name: "Bench Press",
      setRows: [{ reps: "5" }, { reps: "5" }],
      primaryMuscles: [{ name: "Chest" }],
    },
    {
      name: "Incline Dumbbell Press",
      setRows: [{ reps: "8-12" }],
      primaryMuscles: [{ name: "Chest" }, { name: "Shoulders" }],
    },
    { name: "Triceps Pushdown", targetSets: 4, primaryMuscles: [{ name: "Triceps" }] },
  ]),
}
const legs: RoutineLike = {
  id: "legs",
  name: "Leg Day",
  tags: JSON.stringify(["strength"]),
  exercises: JSON.stringify([{ name: "Back Squat" }]),
}
const run: RoutineLike = { id: "run", name: "Conditioning", tags: null, exercises: "not json" }

describe("parseRoutineExercises", () => {
  it("parses JSON strings, passes arrays through, and tolerates garbage", () => {
    expect(parseRoutineExercises(push.exercises)).toHaveLength(3)
    expect(parseRoutineExercises([{ name: "Curl" }])).toEqual([{ name: "Curl" }])
    expect(parseRoutineExercises("not json")).toEqual([])
    expect(parseRoutineExercises('{"name":"x"}')).toEqual([])
    expect(parseRoutineExercises(null)).toEqual([])
  })
})

describe("parseRoutineTags", () => {
  it("handles JSON, arrays, legacy comma lists, and empties", () => {
    expect(parseRoutineTags('["A"," B ","A"]')).toEqual(["A", "B"])
    expect(parseRoutineTags(["x", "", "x"])).toEqual(["x"])
    expect(parseRoutineTags("a, b,a")).toEqual(["a", "b"])
    expect(parseRoutineTags("single")).toEqual([])
    expect(parseRoutineTags(null)).toEqual([])
    expect(parseRoutineTags("")).toEqual([])
  })

  it("caps at 12 tags", () => {
    const many = Array.from({ length: 20 }, (_, i) => `t${i}`)
    expect(parseRoutineTags(many)).toHaveLength(12)
  })
})

describe("routine summaries", () => {
  it("previews the first two exercises with an overflow count", () => {
    const exs = parseRoutineExercises(push.exercises)
    expect(routinePreview(exs)).toBe("Bench Press · Incline Dumbbell Press +1")
    expect(routinePreview(exs.slice(0, 2))).toBe("Bench Press · Incline Dumbbell Press")
    expect(routinePreview([])).toBe("No exercises")
  })

  it("counts sets from setRows, then legacy targetSets, then defaults to 3", () => {
    const [bench, , pushdown] = parseRoutineExercises(push.exercises)
    expect(routineSetCount(bench)).toBe(2)
    expect(routineSetCount(pushdown)).toBe(4)
    expect(routineSetCount({ name: "Curl" })).toBe(3)
    expect(routineSetCount({ name: "Curl", targetSets: 0 })).toBe(1)
  })

  it("ranks muscle groups by how often they are trained", () => {
    const exs = parseRoutineExercises(push.exercises)
    expect(routineMuscleGroups(exs)).toEqual(["Chest", "Shoulders", "Triceps"])
    expect(routineMuscleGroups(exs, 1)).toEqual(["Chest"])
    expect(routineMuscleGroups([{ name: "Curl" }])).toEqual([])
  })
})

describe("routineTagCounts", () => {
  it("merges tags case-insensitively and sorts by usage", () => {
    expect(routineTagCounts([push, legs, run])).toEqual([
      { tag: "Strength", count: 2 },
      { tag: "Hypertrophy", count: 1 },
    ])
  })
})

describe("filterRoutines", () => {
  const all = [push, legs, run]

  it("returns the same list when there is no filter", () => {
    expect(filterRoutines(all, {})).toBe(all)
    expect(filterRoutines(all, { query: "  ", tag: null })).toBe(all)
  })

  it("filters by tag regardless of case", () => {
    expect(filterRoutines(all, { tag: "STRENGTH" }).map((r) => r.id)).toEqual(["push", "legs"])
    expect(filterRoutines(all, { tag: "Hypertrophy" }).map((r) => r.id)).toEqual(["push"])
  })

  it("matches the query against name, tags, and exercise names", () => {
    expect(filterRoutines(all, { query: "leg" }).map((r) => r.id)).toEqual(["legs"])
    expect(filterRoutines(all, { query: "squat" }).map((r) => r.id)).toEqual(["legs"])
    expect(filterRoutines(all, { query: "hyper" }).map((r) => r.id)).toEqual(["push"])
    expect(filterRoutines(all, { query: "zzz" })).toEqual([])
  })

  it("combines tag and query", () => {
    expect(filterRoutines(all, { tag: "strength", query: "bench" }).map((r) => r.id)).toEqual([
      "push",
    ])
  })
})
