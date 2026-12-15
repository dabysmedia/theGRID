import { describe, expect, it } from "vitest"
import {
  draftCount,
  draftToSave,
  initialDraft,
  isEditable,
  isOption,
  planOptions,
  restDay,
  setDayCardio,
  setDayWorkout,
  setRepeat,
  toggleTrainingDay,
} from "@/lib/week-plan-draft"
import { reconcileDay, REST_SLOT, type WeekPlanDay, type WeekPlanResponse } from "@/lib/week-plan"

const DATES = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]
const LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

/** A Mon–Sun week seen on `today`, with nothing planned or done unless given. */
function week(today: string, over: Partial<WeekPlanResponse> = {}, days: Record<string, Partial<WeekPlanDay>> = {}): WeekPlanResponse {
  return {
    today,
    period: { startDate: DATES[0]!, endDate: DATES[6]!, mode: "calendar", length: 7, goal: 3, which: "current" },
    days: DATES.map((date, index) => ({
      date,
      label: LABELS[index]!,
      past: date < today,
      today: date === today,
      done: { workouts: [], cardioMinutes: 0 },
      plan: { workouts: [], cardio: null },
      ...days[date],
    })),
    done: 0,
    repeat: null,
    suggestedDays: [],
    routines: [],
    split: "upper_lower",
    lastFocusId: null,
    planMode: "guide",
    ...over,
  }
}

const names = (slots: { workouts: { name: string }[] }[]) => slots.map((slot) => slot.workouts.map((w) => w.name).join("+"))

describe("initialDraft", () => {
  it("starts a fresh week on the suggested days, carrying the split on from the last focus", () => {
    const data = week("2026-12-14", { suggestedDays: ["2026-12-14", "2026-12-16", "2026-12-18"], lastFocusId: "upper" })
    expect(names(initialDraft(data).slots)).toEqual(["Lower", "", "Upper", "", "Lower", "", ""])
    expect(initialDraft(data).repeat).toBe(false)
  })

  it("plans a focus through the one routine of its name", () => {
    const data = week("2026-12-14", {
      suggestedDays: ["2026-12-14"],
      routines: [{ id: "r1", name: "upper" }, { id: "r2", name: "Arms" }],
    })
    expect(initialDraft(data).slots[0]!.workouts[0]).toEqual({ name: "Upper", templateId: "r1", focusId: "upper" })
  })

  it("keeps what's planned ahead, and shows the past as planned or trained", () => {
    const data = week(
      "2026-12-16",
      { routines: [{ id: "r1", name: "Push Day" }] },
      {
        "2026-12-14": { done: { workouts: ["Legs"], cardioMinutes: 0 } },
        "2026-12-15": { plan: { workouts: [{ id: "p0", name: "Upper" }], cardio: null } },
        "2026-12-17": {
          plan: { workouts: [{ id: "p1", name: "Push Day" }], cardio: { id: "c1", minutes: 20, placement: "after" } },
        },
      },
    )
    const draft = initialDraft(data)
    expect(names(draft.slots)).toEqual(["Legs", "Upper", "", "Push Day", "", "", ""])
    expect(draft.slots[3]).toEqual({
      workouts: [{ name: "Push Day", templateId: "r1", focusId: null }],
      cardio: { minutes: 20, placement: "after" },
    })
  })

  it("with a repeating week, starts from it where nothing is planned", () => {
    const slots = DATES.map((_, index) =>
      index % 2 === 0 ? { workouts: [{ name: "Full body", templateId: null, focusId: "full_body" }], cardio: null } : REST_SLOT,
    )
    const draft = initialDraft(week("2026-12-15", { repeat: { slots } }))
    expect(draft.repeat).toBe(true)
    expect(names(draft.slots)).toEqual(["Full body", "", "Full body", "", "Full body", "", "Full body"])
  })
})

describe("editing a draft", () => {
  const data = week("2026-12-16", { routines: [{ id: "r1", name: "Push Day" }] })

  it("locks the past unless the week repeats", () => {
    const draft = initialDraft(data)
    expect(isEditable(draft, data.days[0]!)).toBe(false)
    expect(isEditable(draft, data.days[2]!)).toBe(true)
    expect(isEditable(setRepeat(draft, true), data.days[0]!)).toBe(true)
  })

  it("adds a day with the focus after the nearest training day, and makes it rest again", () => {
    let draft = initialDraft(data)
    draft = toggleTrainingDay(draft, 2, data)
    draft = toggleTrainingDay(draft, 4, data)
    expect(names(draft.slots)).toEqual(["", "", "Upper", "", "Lower", "", ""])
    draft = setDayCardio(draft, 4, 30, "after")
    draft = toggleTrainingDay(draft, 4, data)
    // Rest keeps its cardio, on its own.
    expect(draft.slots[4]).toEqual({ workouts: [], cardio: { minutes: 30, placement: "separate" } })
  })

  it("picks a routine for a day, and puts cardio on a rest day on its own", () => {
    const options = planOptions(data)
    expect(options.map((option) => option.name)).toEqual(["Upper", "Lower", "Push Day"])
    let draft = toggleTrainingDay(initialDraft(data), 3, data)
    draft = setDayWorkout(draft, 3, options[2]!)
    expect(draft.slots[3]!.workouts).toEqual([{ name: "Push Day", templateId: "r1", focusId: null }])
    expect(isOption(draft.slots[3]!.workouts[0], options[2]!)).toBe(true)
    expect(isOption(draft.slots[3]!.workouts[0], options[0]!)).toBe(false)
    draft = setDayCardio(draft, 5, 20, "before")
    expect(draft.slots[5]!.cardio).toEqual({ minutes: 20, placement: "separate" })
    draft = setDayCardio(draft, 3, 15, "before")
    expect(draft.slots[3]!.cardio).toEqual({ minutes: 15, placement: "before" })
  })

  it("picks a routine straight onto a rest day, and rests it again keeping its cardio", () => {
    const options = planOptions(data)
    let draft = setDayWorkout(initialDraft(data), 4, options[2]!)
    expect(draft.slots[4]!.workouts.map((workout) => workout.name)).toEqual(["Push Day"])
    draft = setDayCardio(draft, 4, 30, "after")
    draft = restDay(draft, 4)
    expect(draft.slots[4]).toEqual({ workouts: [], cardio: { minutes: 30, placement: "separate" } })
  })

  it("counts what's done and what's planned ahead against the goal", () => {
    const busy = { ...data, done: 1 }
    const draft = toggleTrainingDay(toggleTrainingDay(initialDraft(busy), 2, busy), 5, busy)
    expect(draftCount(busy, draft)).toEqual({ workouts: 3, goal: 3 })
  })
})

describe("draftToSave", () => {
  it("sends the days from today on, and the repeating week only when it changes", () => {
    const data = week("2026-12-16")
    const draft = toggleTrainingDay(initialDraft(data), 2, data)
    const once = draftToSave(data, draft)
    expect(once.days.map((day) => day.date)).toEqual(DATES.slice(2))
    expect("repeat" in once).toBe(false)
    const always = draftToSave(data, setRepeat(draft, true))
    expect(always.repeat?.slots).toHaveLength(7)
    const repeating = week("2026-12-16", { repeat: { slots: DATES.map(() => REST_SLOT) } })
    expect(draftToSave(repeating, setRepeat(initialDraft(repeating), false)).repeat).toBeNull()
  })
})

describe("reconcileDay", () => {
  it("keeps plans the day still wants, removes the rest and adds what's new", () => {
    const existing = [
      { id: "a", name: "Upper" },
      { id: "b", name: "Push Day" },
    ]
    const wanted = [
      { name: "push day", templateId: "r1", focusId: null },
      { name: "Lower", templateId: null, focusId: "lower" },
    ]
    expect(reconcileDay(existing, wanted)).toEqual({ keep: ["b"], remove: ["a"], create: [wanted[1]] })
    expect(reconcileDay(existing, [])).toEqual({ keep: [], remove: ["a", "b"], create: [] })
  })
})
