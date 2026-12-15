import { describe, expect, it } from "vitest"
import {
  cardioPlanText,
  findMissed,
  focusForName,
  focusWorkout,
  moveTargets,
  normalizePlanMode,
  normalizeSlot,
  parseSlots,
  periodDayLabel,
  planNextPromptFrom,
  suggestTrainingDays,
  splitRotation,
  templateFill,
  unplannedWorkouts,
} from "@/lib/week-plan"
import { getTrackingPeriod } from "@/lib/work-cycle"
import { trainingSplitFocuses } from "@/lib/workouts/training-split"

// Mon 2026-12-14 → Sun 2026-12-20.
const week = getTrackingPeriod("2026-12-16", { goal: 3 })
const upperLower = trainingSplitFocuses("upper_lower")

describe("plan mode", () => {
  it("is Guide me unless I'll plan myself was chosen", () => {
    expect(normalizePlanMode(null)).toBe("guide")
    expect(normalizePlanMode("guide")).toBe("guide")
    expect(normalizePlanMode("self")).toBe("self")
    expect(normalizePlanMode("anything")).toBe("guide")
  })
})

describe("normalizeSlot", () => {
  it("keeps named workouts and valid cardio, drops the rest", () => {
    expect(
      normalizeSlot({
        workouts: [{ name: " Push Day ", templateId: "t1" }, { name: "" }, null],
        cardio: { minutes: 30, placement: "after" },
      }),
    ).toEqual({
      workouts: [{ name: "Push Day", templateId: "t1", focusId: null }],
      cardio: { minutes: 30, placement: "after" },
    })
  })

  it("cardio around a lift needs a lift that day", () => {
    expect(normalizeSlot({ workouts: [], cardio: { minutes: 20, placement: "before" } }).cardio).toEqual({
      minutes: 20,
      placement: null,
    })
  })

  it("reads anything unreadable as rest, and a stored template as exactly its length", () => {
    expect(normalizeSlot("nope")).toEqual({ workouts: [], cardio: null })
    expect(normalizeSlot({ cardio: { minutes: 0 } }).cardio).toBeNull()
    expect(parseSlots("not json", 3)).toHaveLength(3)
    expect(parseSlots(JSON.stringify([{ workouts: [{ name: "Legs" }] }]), 2)[1]).toEqual({ workouts: [], cardio: null })
  })
})

describe("unplannedWorkouts", () => {
  it("is the goal less what's done and planned, never below zero", () => {
    expect(unplannedWorkouts({ goal: 3, done: 0, planned: 0 })).toBe(3)
    expect(unplannedWorkouts({ goal: 3, done: 1, planned: 1 })).toBe(1)
    expect(unplannedWorkouts({ goal: 3, done: 2, planned: 2 })).toBe(0)
  })
})

describe("suggestTrainingDays", () => {
  it("starts a fresh week on onboarding's Mon / Wed / Fri", () => {
    expect(suggestTrainingDays({ period: week, today: "2026-12-14", goal: 3, done: 0 })).toEqual([
      "2026-12-14",
      "2026-12-16",
      "2026-12-18",
    ])
  })

  it("mid-week, keeps what's left of the pattern and spreads the rest out", () => {
    // Thursday, nothing done: Friday from the pattern, then the open days furthest from it.
    expect(suggestTrainingDays({ period: week, today: "2026-12-17", goal: 3, done: 0 })).toEqual([
      "2026-12-17",
      "2026-12-18",
      "2026-12-20",
    ])
    expect(suggestTrainingDays({ period: week, today: "2026-12-17", goal: 3, done: 2 })).toEqual(["2026-12-18"])
  })

  it("never suggests more days than are left, nor any once the goal is done", () => {
    expect(suggestTrainingDays({ period: week, today: "2026-12-20", goal: 3, done: 0 })).toEqual(["2026-12-20"])
    expect(suggestTrainingDays({ period: week, today: "2026-12-14", goal: 3, done: 3 })).toEqual([])
  })

  it("on a work rotation, prefers the off days", () => {
    const rotation = getTrackingPeriod("2026-12-14", {
      enabled: true,
      anchorDate: "2026-12-14",
      length: 8,
      patternJson: JSON.stringify(["day", "day", "night", "night", "off", "off", "off", "off"]),
      goal: 3,
    })
    expect(suggestTrainingDays({ period: rotation, today: "2026-12-14", goal: 3, done: 0 })).toEqual([
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ])
  })
})

describe("split rotation", () => {
  it("carries on after the focus last trained", () => {
    expect(splitRotation(3, upperLower, "upper").map((focus) => focus.id)).toEqual(["lower", "upper", "lower"])
    expect(splitRotation(2, upperLower, null).map((focus) => focus.id)).toEqual(["upper", "lower"])
  })

  it("matches a focus by its name, free-form or not, and plans it through a routine of the same name", () => {
    expect(focusForName("Lower workout", upperLower)?.id).toBe("lower")
    expect(focusForName("Push Day", upperLower)).toBeNull()
    expect(focusWorkout(upperLower[0]!, [{ id: "r1", name: "upper" }])).toEqual({
      name: "Upper",
      templateId: "r1",
      focusId: "upper",
    })
  })
})

describe("findMissed", () => {
  const workouts = [
    { id: "a", date: "2026-12-14", name: "Push Day" },
    { id: "b", date: "2026-12-15", name: "Pull Day" },
    { id: "c", date: "2026-12-16", name: "Legs" },
    { id: "old", date: "2026-12-12", name: "Old" },
  ]
  const cardio = [
    { id: "x", date: "2026-12-14", minutes: 30, placement: null },
    { id: "y", date: "2026-12-15", minutes: 20, placement: "after" as const },
  ]

  it("asks only about past plans this period on days nothing of their kind was logged", () => {
    const missed = findMissed({
      today: "2026-12-16",
      periodStart: "2026-12-14",
      workouts,
      cardio,
      // Monday trained something else: not a miss. Tuesday nothing.
      trainedDays: new Set(["2026-12-14"]),
      cardioDays: new Set(["2026-12-15"]),
    })
    expect(missed.workouts.map((row) => row.id)).toEqual(["b"])
    expect(missed.cardio.map((row) => row.id)).toEqual(["x"])
  })
})

describe("moveTargets", () => {
  it("offers today to the period's end, skipping days already planned", () => {
    expect(
      moveTargets({ today: "2026-12-18", dates: week.dates, taken: new Set(["2026-12-19"]) }),
    ).toEqual(["2026-12-18", "2026-12-20"])
  })
})

describe("templateFill", () => {
  const slots = week.dates.map((_, index) =>
    index % 2 === 0
      ? { workouts: [{ name: "Full body", templateId: null, focusId: "full_body" }], cardio: { minutes: 20, placement: "after" as const } }
      : { workouts: [], cardio: null },
  )

  it("fills the days from today on, leaving planned, trained and past days alone", () => {
    const fill = templateFill({
      slots,
      dates: week.dates,
      today: "2026-12-16",
      plannedWorkoutDays: new Set(["2026-12-18"]),
      trainedDays: new Set(["2026-12-16"]),
      plannedCardioDays: new Set(),
    })
    expect(fill).toEqual([
      // Trained today already: only its cardio.
      { date: "2026-12-16", workouts: [], cardio: { minutes: 20, placement: "after" } },
      // A plan there already: only its cardio.
      { date: "2026-12-18", workouts: [], cardio: { minutes: 20, placement: "after" } },
      { date: "2026-12-20", workouts: slots[6]!.workouts, cardio: { minutes: 20, placement: "after" } },
    ])
  })
})

describe("labels", () => {
  it("names calendar days by weekday and cardio by where it sits", () => {
    expect(periodDayLabel(week, "2026-12-14")).toBe("Mon")
    expect(periodDayLabel(week, "2026-12-20")).toBe("Sun")
    expect(cardioPlanText(30, "after")).toBe("30 min cardio after the lift")
    expect(cardioPlanText(15, null)).toBe("15 min cardio")
  })
})

describe("planNextPromptFrom", () => {
  it("asks about next week from Sunday", () => {
    expect(planNextPromptFrom(week)).toBe("2026-12-20")
  })

  it("asks about the next rotation from the second night shift", () => {
    const options = { enabled: true, anchorDate: "2026-12-14", length: 8, goal: 3 }
    const nights = getTrackingPeriod("2026-12-14", {
      ...options,
      patternJson: JSON.stringify(["day", "day", "night", "night", "off", "off", "off", "off"]),
    })
    expect(planNextPromptFrom(nights)).toBe("2026-12-17")
    const days = getTrackingPeriod("2026-12-14", {
      ...options,
      patternJson: JSON.stringify(["day", "day", "day", "day", "off", "off", "off", "off"]),
    })
    // No night shifts: the second-to-last day.
    expect(planNextPromptFrom(days)).toBe("2026-12-20")
  })
})
