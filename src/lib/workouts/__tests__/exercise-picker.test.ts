import { describe, expect, it } from "vitest"
import { FALLBACK_EXERCISES, type ApiExercise } from "../exercise-library"
import { aggregateExerciseFrequency } from "../free-form-recommender"
import {
  exercisePickerGroup,
  groupLibrarySections,
  inferPickerGroupsFromText,
  pickerGroupForMuscle,
  pickerGroupsForFocus,
  resolvePickerInitialView,
  searchPickerLibrary,
  starterExercises,
  summarizePickerGroups,
  usualExercises,
} from "../exercise-picker"

function libEx(name: string, primary: string | null, category = "Free weight"): ApiExercise {
  return {
    id: name,
    code: name,
    name,
    primaryMuscles: primary
      ? [{ id: primary, code: primary.slice(0, 2).toUpperCase(), color: "#123456", name: primary }]
      : [],
    secondaryMuscles: [],
    types: [],
    categories: [{ id: category, code: category, name: category }],
  }
}

const LIBRARY: ApiExercise[] = [
  libEx("Barbell Bench Press", "Chest"),
  libEx("Cable Fly", "Chest", "Cable"),
  libEx("Lat Pulldown", "Lats", "Cable"),
  libEx("Seated Cable Row", "Upper Back", "Cable"),
  libEx("Barbell Shrug", "Trapezius"),
  libEx("Back Extension", "Lower Back", "Machine"),
  libEx("Dumbbell Shoulder Press", "Shoulders"),
  libEx("Lateral Raise", "Shoulders"),
  libEx("Barbell Curl", "Biceps"),
  libEx("Triceps Pushdown", "Triceps", "Cable"),
  libEx("Back Squat", "Quadriceps"),
  libEx("Leg Extension", "Quadriceps", "Machine"),
  libEx("Romanian Deadlift", "Hamstrings"),
  libEx("Cable Crunch", "Abdominals", "Cable"),
  libEx("Treadmill Run", "Cardio", "Machine"),
  libEx("Mystery Move", null),
]

function session(names: string[]) {
  return {
    date: "2026-11-01",
    status: "completed",
    exercises: names.map((name) => ({
      name,
      sets: [1, 2, 3].map(() => ({ weight: 100, reps: 8, completed: true })),
    })),
  }
}

describe("pickerGroupForMuscle", () => {
  it("maps library muscles and aliases to groups", () => {
    expect(pickerGroupForMuscle("Lats")).toBe("back")
    expect(pickerGroupForMuscle("upper back")).toBe("back")
    expect(pickerGroupForMuscle("Trapezius")).toBe("back")
    expect(pickerGroupForMuscle("Triceps")).toBe("arms")
    expect(pickerGroupForMuscle("Glutes")).toBe("legs")
    expect(pickerGroupForMuscle("Abdominals")).toBe("core")
    expect(pickerGroupForMuscle("delts")).toBe("shoulders")
  })

  it("files unknown or missing muscles under other", () => {
    expect(pickerGroupForMuscle("Cardio")).toBe("other")
    expect(pickerGroupForMuscle("")).toBe("other")
    expect(pickerGroupForMuscle(null)).toBe("other")
  })
})

describe("summarizePickerGroups", () => {
  it("lists only populated groups with ordered sub-muscles", () => {
    const groups = summarizePickerGroups(LIBRARY)
    expect(groups.map((g) => g.id)).toEqual([
      "chest",
      "back",
      "shoulders",
      "arms",
      "legs",
      "core",
      "other",
    ])
    const back = groups.find((g) => g.id === "back")!
    expect(back.subMuscles.map((s) => s.name)).toEqual([
      "Lats",
      "Upper Back",
      "Trapezius",
      "Lower Back",
    ])
    expect(back.count).toBe(4)
    expect(groups.reduce((n, g) => n + g.count, 0)).toBe(LIBRARY.length)
  })

  it("keeps the full built-in library reachable through group browsing", () => {
    const groups = summarizePickerGroups(FALLBACK_EXERCISES)
    expect(groups.reduce((n, g) => n + g.count, 0)).toBe(FALLBACK_EXERCISES.length)

    const browsed = new Set<string>()
    for (const g of groups) {
      for (const section of groupLibrarySections(FALLBACK_EXERCISES, g.id)) {
        for (const ex of section.exercises) {
          expect(browsed.has(ex.id)).toBe(false) // never listed twice
          browsed.add(ex.id)
        }
      }
    }
    expect(browsed.size).toBe(FALLBACK_EXERCISES.length)
  })
})

describe("groupLibrarySections", () => {
  it("sections a multi-muscle group by sub-muscle, preferred first", () => {
    const sections = groupLibrarySections(LIBRARY, "back", { preferredSub: "Upper Back" })
    expect(sections.map((s) => s.title)).toEqual([
      "Upper Back",
      "Lats",
      "Trapezius",
      "Lower Back",
    ])
  })

  it("splits a single sub-muscle into compound and isolation", () => {
    const sections = groupLibrarySections(LIBRARY, "chest")
    expect(sections.map((s) => s.title)).toEqual(["Compound lifts", "Isolation & accessories"])
    expect(sections[0].exercises.map((e) => e.name)).toEqual(["Barbell Bench Press"])
    expect(sections[1].exercises.map((e) => e.name)).toEqual(["Cable Fly"])
  })

  it("filters to one sub-muscle and drops excluded exercises", () => {
    const sections = groupLibrarySections(LIBRARY, "legs", {
      subMuscle: "Quadriceps",
      excludeKeys: new Set(["back squat"]),
    })
    const names = sections.flatMap((s) => s.exercises.map((e) => e.name))
    expect(names).toEqual(["Leg Extension"])
    expect(sections[0].title).toBe("Exercises")
  })

  it("puts untagged exercises in the other group", () => {
    expect(exercisePickerGroup(LIBRARY.find((e) => e.name === "Mystery Move")!)).toBe("other")
    const names = groupLibrarySections(LIBRARY, "other").flatMap((s) =>
      s.exercises.map((e) => e.name),
    )
    expect(names.sort()).toEqual(["Mystery Move", "Treadmill Run"])
  })
})

describe("usualExercises", () => {
  const freq = aggregateExerciseFrequency([
    session(["Lat Pulldown", "Barbell Curl", "Back Squat"]),
    session(["Lat Pulldown", "Barbell Curl"]),
    session(["Lat Pulldown"]),
  ])

  it("ranks logged exercises by how often they were done", () => {
    expect(usualExercises(LIBRARY, freq).map((e) => e.name)).toEqual([
      "Lat Pulldown",
      "Barbell Curl",
      "Back Squat",
    ])
  })

  it("scopes to a group and honours exclusions", () => {
    expect(usualExercises(LIBRARY, freq, { groupId: "arms" }).map((e) => e.name)).toEqual([
      "Barbell Curl",
    ])
    expect(
      usualExercises(LIBRARY, freq, { excludeKeys: new Set(["lat pulldown"]) }).map(
        (e) => e.name,
      ),
    ).toEqual(["Barbell Curl", "Back Squat"])
  })

  it("is empty without history", () => {
    expect(usualExercises(LIBRARY, new Map())).toEqual([])
  })
})

describe("starterExercises", () => {
  it("offers familiar compounds from the library", () => {
    const names = starterExercises(LIBRARY).map((e) => e.name)
    expect(names).toContain("Barbell Bench Press")
    expect(names).toContain("Lat Pulldown")
    expect(names).toContain("Back Squat")
  })
})

describe("context", () => {
  it("maps workout focuses to groups", () => {
    expect(pickerGroupsForFocus("chest")).toEqual(["chest"])
    expect(pickerGroupsForFocus("lower")).toEqual(["legs"])
    expect(pickerGroupsForFocus("pull")).toEqual(["back", "arms"])
    expect(pickerGroupsForFocus("full_body")).toEqual([])
    expect(pickerGroupsForFocus(null)).toEqual([])
  })

  it("infers groups from workout and routine names", () => {
    expect(inferPickerGroupsFromText("Leg Day")).toEqual(["legs"])
    expect(inferPickerGroupsFromText("Chest workout")).toEqual(["chest"])
    expect(inferPickerGroupsFromText(["Back & Biceps", null])).toEqual(["back", "arms"])
    expect(inferPickerGroupsFromText("Push workout")).toEqual(["chest", "shoulders", "arms"])
    expect(inferPickerGroupsFromText("Full Body A")).toEqual([])
    expect(inferPickerGroupsFromText("Morning Workout")).toEqual([])
    expect(inferPickerGroupsFromText("Backyard circuit")).toEqual([])
  })

  it("opens a swap on the replaced exercise's group", () => {
    expect(resolvePickerInitialView({ focusMuscle: "Lats" })).toEqual({
      kind: "group",
      groupId: "back",
      preferredSub: "Lats",
    })
  })

  it("opens on a single known focus group, otherwise home", () => {
    expect(resolvePickerInitialView({ focusGroups: ["legs"] })).toEqual({
      kind: "group",
      groupId: "legs",
      preferredSub: null,
    })
    expect(resolvePickerInitialView({ focusGroups: ["chest", "arms"] })).toEqual({
      kind: "home",
    })
    expect(resolvePickerInitialView({})).toEqual({ kind: "home" })
  })

  it("ignores context groups missing from the library", () => {
    expect(
      resolvePickerInitialView({ focusMuscle: "Calves", availableGroups: ["chest"] }),
    ).toEqual({ kind: "home" })
  })
})

describe("searchPickerLibrary", () => {
  it("matches every query word and sections results by group", () => {
    const sections = searchPickerLibrary(LIBRARY, "barbell")
    expect(sections.map((s) => s.title).sort()).toEqual(["Arms", "Back", "Chest"])
    expect(searchPickerLibrary(LIBRARY, "cable row")[0].exercises.map((e) => e.name)).toEqual([
      "Seated Cable Row",
    ])
    expect(searchPickerLibrary(LIBRARY, "   ")).toEqual([])
    expect(searchPickerLibrary(LIBRARY, "zzz")).toEqual([])
  })

  it("puts prefix matches first", () => {
    const flat = searchPickerLibrary(LIBRARY, "back").flatMap((s) => s.exercises.map((e) => e.name))
    expect(flat.slice(0, 2).sort()).toEqual(["Back Extension", "Back Squat"])
  })
})
