import { describe, expect, it } from "vitest"
import {
  isFuturePlanDay,
  plannedDayLabel,
  replacePlannedDay,
  type PlannedWorkoutRow,
} from "@/lib/workouts/plan-day"
import { trainingSplitFocuses } from "@/lib/workouts/training-split"

const bro = trainingSplitFocuses("bro_split")
const back = bro.find((focus) => focus.id === "back")!
const legs = bro.find((focus) => focus.id === "legs")!

type Call = { url: string; method: string; body: Record<string, unknown> | null }

function fakeFetcher(options: { failPost?: boolean } = {}) {
  const calls: Call[] = []
  const fetcher = async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET"
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
    calls.push({ url, method, body })
    if (method === "POST") {
      if (options.failPost) {
        return new Response(JSON.stringify({ error: "Routine not found." }), { status: 404 })
      }
      return new Response(
        JSON.stringify({ id: "new", name: body!.name, date: `${body!.date}T12:00:00.000Z` }),
        { status: 201 },
      )
    }
    return new Response(JSON.stringify({ success: true }), { status: 200 })
  }
  return { calls, fetcher }
}

const plan = (id: string, name: string): PlannedWorkoutRow => ({
  id,
  name,
  date: "2026-12-10T12:00:00.000Z",
})

describe("isFuturePlanDay", () => {
  // 2026-12-05 15:00 UTC = 10:00 in New York.
  const now = new Date("2026-12-05T15:00:00.000Z")

  it("is true only for days after today in the user's timezone", () => {
    expect(isFuturePlanDay("2026-12-06", now, "America/New_York")).toBe(true)
    expect(isFuturePlanDay("2027-01-01", now, "America/New_York")).toBe(true)
    expect(isFuturePlanDay("2026-12-05", now, "America/New_York")).toBe(false)
    expect(isFuturePlanDay("2026-12-04", now, "America/New_York")).toBe(false)
  })

  it("uses the user's timezone, not UTC", () => {
    // 2026-12-06 02:00 UTC is still Dec 5 (21:00) in New York, but Dec 6 in Tokyo.
    const lateEvening = new Date("2026-12-06T02:00:00.000Z")
    expect(isFuturePlanDay("2026-12-06", lateEvening, "America/New_York")).toBe(true)
    expect(isFuturePlanDay("2026-12-06", lateEvening, "Asia/Tokyo")).toBe(false)
  })

  it("follows the 5am tracking day during the midnight–5am window", () => {
    // 01:30 New York on Dec 6: the tracking day is still Dec 5, so Dec 6 hasn't begun.
    const earlyMorning = new Date("2026-12-06T06:30:00.000Z")
    expect(isFuturePlanDay("2026-12-05", earlyMorning, "America/New_York")).toBe(false)
    expect(isFuturePlanDay("2026-12-06", earlyMorning, "America/New_York")).toBe(true)
    expect(isFuturePlanDay("2026-12-07", earlyMorning, "America/New_York")).toBe(true)
  })

  it("rejects malformed keys", () => {
    expect(isFuturePlanDay("2099-1-1", now, "UTC")).toBe(false)
    expect(isFuturePlanDay("", now, "UTC")).toBe(false)
  })
})

describe("plannedDayLabel", () => {
  it("shows the split focus short label, like the planner grid", () => {
    expect(plannedDayLabel(["Back"], bro)).toBe("Back")
    expect(plannedDayLabel(["shoulders  & ARMS"], bro)).toBe("Arms")
  })

  it("falls back to the routine name, truncated for the cell", () => {
    expect(plannedDayLabel(["Hotel gym"], bro)).toBe("Hotel gym")
    expect(plannedDayLabel(["Posterior chain day"], bro)).toBe("Posterior…")
  })

  it("is null when nothing is planned", () => {
    expect(plannedDayLabel([], bro)).toBeNull()
  })
})

describe("replacePlannedDay", () => {
  it("plans a focus on an empty day, linking a same-named routine", async () => {
    const { calls, fetcher } = fakeFetcher()
    const created = await replacePlannedDay({
      date: "2026-12-10",
      existing: [],
      choice: { kind: "focus", focus: back },
      templates: [{ id: "tpl-back", name: "back" }, { id: "tpl-legs", name: "Legs" }],
      fetcher,
    })
    expect(calls).toEqual([
      {
        url: "/api/workout-plans",
        method: "POST",
        body: { date: "2026-12-10", name: "Back", templateId: "tpl-back" },
      },
    ])
    expect(created?.name).toBe("Back")
  })

  it("plans a focus without a template when the routine name is ambiguous", async () => {
    const { calls, fetcher } = fakeFetcher()
    await replacePlannedDay({
      date: "2026-12-10",
      existing: [],
      choice: { kind: "focus", focus: legs },
      templates: [{ id: "a", name: "Legs" }, { id: "b", name: "legs" }],
      fetcher,
    })
    expect(calls[0]!.body).toEqual({ date: "2026-12-10", name: "Legs" })
  })

  it("plans a routine by template id, replacing what was planned", async () => {
    const { calls, fetcher } = fakeFetcher()
    const created = await replacePlannedDay({
      date: "2026-12-10",
      existing: [plan("old", "Back")],
      choice: { kind: "routine", routine: { id: "tpl-hotel", name: "Hotel gym" } },
      templates: [],
      fetcher,
    })
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "DELETE /api/workout-plans?id=old",
      "POST /api/workout-plans",
    ])
    expect(calls[1]!.body).toEqual({ date: "2026-12-10", name: "Hotel gym", templateId: "tpl-hotel" })
    expect(created?.name).toBe("Hotel gym")
  })

  it("toggles off when the same choice is already the day's plan", async () => {
    const { calls, fetcher } = fakeFetcher()
    const created = await replacePlannedDay({
      date: "2026-12-10",
      existing: [plan("p1", "Back")],
      choice: { kind: "focus", focus: back },
      templates: [],
      fetcher,
    })
    expect(created).toBeNull()
    expect(calls.map((call) => call.method)).toEqual(["DELETE"])
  })

  it("clears every plan on the day", async () => {
    const { calls, fetcher } = fakeFetcher()
    const created = await replacePlannedDay({
      date: "2026-12-10",
      existing: [plan("p1", "Back"), plan("p2", "Legs")],
      choice: null,
      templates: [],
      fetcher,
    })
    expect(created).toBeNull()
    expect(calls.map((call) => call.url)).toEqual([
      "/api/workout-plans?id=p1",
      "/api/workout-plans?id=p2",
    ])
  })

  it("surfaces the API error", async () => {
    const { fetcher } = fakeFetcher({ failPost: true })
    await expect(
      replacePlannedDay({
        date: "2026-12-10",
        existing: [],
        choice: { kind: "routine", routine: { id: "gone", name: "Gone" } },
        templates: [],
        fetcher,
      }),
    ).rejects.toThrow("Routine not found.")
  })
})
