import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Re-planning TODAY: the planner (Community calendar + Workout planner modal) can swap or
 * clear today's plan, but only rows that are still plans. A started/completed workout or
 * logged cardio is history and must survive. Fake prisma records every call so we can
 * prove which rows the routes would touch.
 */
const db = vi.hoisted(() => {
  type Call = { model: string; method: string; args: unknown }
  const state = {
    calls: [] as Call[],
    results: {} as Record<string, Record<string, unknown>>,
  }
  const delegate = (model: string) =>
    new Proxy(
      {},
      {
        get: (_target, method: string) => (args: unknown) => {
          state.calls.push({ model, method, args })
          const canned = state.results[model]?.[method]
          if (typeof canned === "function") return Promise.resolve(canned(args))
          if (canned !== undefined) return Promise.resolve(canned)
          if (method === "findFirst" || method === "findUnique") return Promise.resolve(null)
          if (method === "deleteMany") return Promise.resolve({ count: 0 })
          return Promise.resolve([])
        },
      },
    )
  const prisma = new Proxy(
    {},
    {
      get: (_target, model: string) => {
        if (model === "then") return undefined
        return delegate(model)
      },
    },
  )
  return { state, prisma }
})

vi.mock("@/lib/prisma", () => ({ prisma: db.prisma }))
vi.mock("@/lib/current-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/current-user")>()),
  resolveUserId: async () => "u1",
}))

import { setPlannedCardio } from "@/lib/cardio-plan"
import {
  isFuturePlanDay,
  isPlannableDay,
  isWorkoutPlanEditable,
  replacePlannedDay,
  WORKOUT_PLAN_LOCKED_MESSAGE,
  type PlannedWorkoutRow,
} from "@/lib/workouts/plan-day"
import { trainingSplitFocuses } from "@/lib/workouts/training-split"
import { addDaysToYmd, stepsDayKey } from "@/lib/steps-day"
import { DELETE as deleteWorkoutPlan } from "@/app/api/workout-plans/route"
import { DELETE as deleteCardioPlan } from "@/app/api/cardio-plans/route"

const bro = trainingSplitFocuses("bro_split")
const back = bro.find((focus) => focus.id === "back")!
const legs = bro.find((focus) => focus.id === "legs")!

const TODAY = stepsDayKey(new Date())
const TOMORROW = addDaysToYmd(TODAY, 1)

type Call = { url: string; method: string; body: Record<string, unknown> | null }

/**
 * Client-side fetcher stub. `deleteStatus` maps a plan id to the status the DELETE
 * returns (default 200), so we can simulate a plan that was started meanwhile (409).
 */
function fakeFetcher(deleteStatus: Record<string, number> = {}) {
  const calls: Call[] = []
  const fetcher = async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET"
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null
    calls.push({ url, method, body })
    if (method === "POST") {
      const isCardio = url.startsWith("/api/cardio-plans")
      return new Response(
        JSON.stringify(
          isCardio
            ? { id: "c-new", date: `${body!.date}T12:00:00.000Z`, minutes: body!.minutes }
            : { id: "w-new", name: body!.name, date: `${body!.date}T12:00:00.000Z` },
        ),
        { status: 201 },
      )
    }
    const id = new URL(url, "http://x").searchParams.get("id") ?? ""
    const status = deleteStatus[id] ?? 200
    const payload =
      status === 200
        ? { success: true }
        : status === 409
          ? { error: WORKOUT_PLAN_LOCKED_MESSAGE }
          : { error: "Not found." }
    return new Response(JSON.stringify(payload), { status })
  }
  return { calls, fetcher }
}

const todayPlan = (id: string, name: string): PlannedWorkoutRow => ({
  id,
  name,
  date: `${TODAY}T12:00:00.000Z`,
})

function deleteRequest(path: string, id: string) {
  return new NextRequest(new URL(`${path}?id=${id}`, "http://0.0.0.0:8080"), {
    method: "DELETE",
  })
}

beforeEach(() => {
  db.state.calls = []
  db.state.results = {}
})

describe("isPlannableDay", () => {
  // 2026-12-05 15:00 UTC = 10:00 in New York.
  const now = new Date("2026-12-05T15:00:00.000Z")

  it("includes today and future days, not past days", () => {
    expect(isPlannableDay("2026-12-05", now, "America/New_York")).toBe(true)
    expect(isPlannableDay("2026-12-06", now, "America/New_York")).toBe(true)
    expect(isPlannableDay("2026-12-04", now, "America/New_York")).toBe(false)
    // Today is plannable but not "future": future days still get the full planning view.
    expect(isFuturePlanDay("2026-12-05", now, "America/New_York")).toBe(false)
  })

  it("follows the 5am tracking day, so midnight–5am still re-plans the running day", () => {
    // 01:30 New York on Dec 6: the 5am tracking day is still Dec 5, so Dec 5 is today.
    const earlyMorning = new Date("2026-12-06T06:30:00.000Z")
    expect(isPlannableDay("2026-12-05", earlyMorning, "America/New_York")).toBe(true)
    expect(isPlannableDay("2026-12-06", earlyMorning, "America/New_York")).toBe(true)
    expect(isPlannableDay("2026-12-04", earlyMorning, "America/New_York")).toBe(false)
  })

  it("rejects malformed keys", () => {
    expect(isPlannableDay("2099-1-1", now, "UTC")).toBe(false)
  })
})

describe("isWorkoutPlanEditable", () => {
  it("only a row that is still a plan can be swapped or un-planned", () => {
    expect(isWorkoutPlanEditable("planned")).toBe(true)
    expect(isWorkoutPlanEditable(" Planned ")).toBe(true)
    expect(isWorkoutPlanEditable("active")).toBe(false)
    expect(isWorkoutPlanEditable("completed")).toBe(false)
    expect(isWorkoutPlanEditable("superseded")).toBe(false)
    expect(isWorkoutPlanEditable(null)).toBe(false)
  })
})

describe("today's planned workout (replacePlannedDay)", () => {
  it("clearing today's plan leaves the day unplanned", async () => {
    const { calls, fetcher } = fakeFetcher()
    const result = await replacePlannedDay({
      date: TODAY,
      existing: [todayPlan("p1", "Back")],
      choice: null,
      templates: [],
      fetcher,
    })
    expect(result).toBeNull()
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "DELETE /api/workout-plans?id=p1",
    ])
  })

  it("swapping today's focus replaces the plan", async () => {
    const { calls, fetcher } = fakeFetcher()
    const result = await replacePlannedDay({
      date: TODAY,
      existing: [todayPlan("p1", "Back")],
      choice: { kind: "focus", focus: legs },
      templates: [],
      fetcher,
    })
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "DELETE /api/workout-plans?id=p1",
      "POST /api/workout-plans",
    ])
    expect(calls[1]!.body).toEqual({ date: TODAY, name: "Legs" })
    expect(result).toMatchObject({ name: "Legs" })
  })

  it("swapping today's plan for a saved routine replaces it", async () => {
    const { calls, fetcher } = fakeFetcher()
    const result = await replacePlannedDay({
      date: TODAY,
      existing: [todayPlan("p1", "Back")],
      choice: { kind: "routine", routine: { id: "tpl-hotel", name: "Hotel gym" } },
      templates: [],
      fetcher,
    })
    expect(calls[1]!.body).toEqual({ date: TODAY, name: "Hotel gym", templateId: "tpl-hotel" })
    expect(result).toMatchObject({ name: "Hotel gym" })
  })

  it("a plan started meanwhile (409) blocks the swap: nothing new is planned on top", async () => {
    const { calls, fetcher } = fakeFetcher({ p1: 409 })
    await expect(
      replacePlannedDay({
        date: TODAY,
        existing: [todayPlan("p1", "Back")],
        choice: { kind: "focus", focus: legs },
        templates: [],
        fetcher,
      }),
    ).rejects.toThrow(WORKOUT_PLAN_LOCKED_MESSAGE)
    expect(calls.map((call) => call.method)).toEqual(["DELETE"])
  })

  it("a plan already removed elsewhere (404) still lets the swap go through", async () => {
    const { calls, fetcher } = fakeFetcher({ p1: 404 })
    const result = await replacePlannedDay({
      date: TODAY,
      existing: [todayPlan("p1", "Back")],
      choice: { kind: "focus", focus: legs },
      templates: [],
      fetcher,
    })
    expect(calls.map((call) => call.method)).toEqual(["DELETE", "POST"])
    expect(result).toMatchObject({ name: "Legs" })
  })

  it("future-date planning still works as before", async () => {
    const { calls, fetcher } = fakeFetcher()
    const planned = await replacePlannedDay({
      date: TOMORROW,
      existing: [],
      choice: { kind: "focus", focus: back },
      templates: [{ id: "tpl-back", name: "Back" }],
      fetcher,
    })
    expect(calls).toEqual([
      {
        url: "/api/workout-plans",
        method: "POST",
        body: { date: TOMORROW, name: "Back", templateId: "tpl-back" },
      },
    ])
    const toggled = await replacePlannedDay({
      date: TOMORROW,
      existing: [planned!],
      choice: { kind: "focus", focus: back },
      templates: [],
      fetcher,
    })
    expect(toggled).toBeNull()
    expect(isPlannableDay(TOMORROW)).toBe(true)
    expect(isFuturePlanDay(TOMORROW)).toBe(true)
  })
})

describe("DELETE /api/workout-plans guards real workouts", () => {
  it("un-plans a row that is still a plan", async () => {
    db.state.results.workoutSession = {
      findFirst: { status: "planned" },
      deleteMany: { count: 1 },
    }
    const response = await deleteWorkoutPlan(deleteRequest("/api/workout-plans", "p1"))
    expect(response.status).toBe(200)
    const deleteCall = db.state.calls.find((call) => call.method === "deleteMany")
    expect(deleteCall?.args).toEqual({ where: { id: "p1", userId: "u1", status: "planned" } })
  })

  for (const status of ["active", "completed"]) {
    it(`refuses to delete a ${status} workout (409) and never issues a delete`, async () => {
      db.state.results.workoutSession = { findFirst: { status } }
      const response = await deleteWorkoutPlan(deleteRequest("/api/workout-plans", "w1"))
      expect(response.status).toBe(409)
      expect(((await response.json()) as { error: string }).error).toBe(
        WORKOUT_PLAN_LOCKED_MESSAGE,
      )
      expect(db.state.calls.some((call) => call.method.startsWith("delete"))).toBe(false)
    })
  }

  it("a start racing the delete still can't remove the workout", async () => {
    // Read says planned, but by the time of the delete it was started: status filter wins.
    db.state.results.workoutSession = {
      findFirst: { status: "planned" },
      deleteMany: { count: 0 },
    }
    const response = await deleteWorkoutPlan(deleteRequest("/api/workout-plans", "p1"))
    expect(response.status).toBe(409)
  })

  it("is 404 for a missing or another user's row", async () => {
    const response = await deleteWorkoutPlan(deleteRequest("/api/workout-plans", "nope"))
    expect(response.status).toBe(404)
    expect(db.state.calls[0]).toMatchObject({
      model: "workoutSession",
      method: "findFirst",
      args: { where: { id: "nope", userId: "u1" } },
    })
  })
})

describe("today's planned cardio", () => {
  const todayCardio = { id: "c1", date: `${TODAY}T12:00:00.000Z`, minutes: 30 }

  it("changing today's minutes re-plans it in place", async () => {
    const { calls, fetcher } = fakeFetcher()
    const saved = await setPlannedCardio({ date: TODAY, existing: todayCardio, minutes: 45, fetcher })
    expect(calls).toEqual([
      { url: "/api/cardio-plans", method: "POST", body: { date: TODAY, minutes: 45 } },
    ])
    expect(saved?.minutes).toBe(45)
  })

  it("removing today's planned cardio clears it", async () => {
    const { calls, fetcher } = fakeFetcher()
    expect(
      await setPlannedCardio({ date: TODAY, existing: todayCardio, minutes: null, fetcher }),
    ).toBeNull()
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "DELETE /api/cardio-plans?id=c1",
    ])
  })

  it("the cardio-plans DELETE only ever touches PlannedCardio, never logged cardio", async () => {
    db.state.results.plannedCardio = { deleteMany: { count: 1 } }
    const ok = await deleteCardioPlan(deleteRequest("/api/cardio-plans", "c1"))
    expect(ok.status).toBe(200)
    // Once completed, the plan row is gone (the cardio is a CardioEntry now): 404, still untouched.
    db.state.results.plannedCardio = { deleteMany: { count: 0 } }
    const gone = await deleteCardioPlan(deleteRequest("/api/cardio-plans", "c1"))
    expect(gone.status).toBe(404)
    expect(db.state.calls.every((call) => call.model === "plannedCardio")).toBe(true)
    expect(db.state.calls.map((call) => call.args)).toEqual([
      { where: { id: "c1", userId: "u1" } },
      { where: { id: "c1", userId: "u1" } },
    ])
  })
})
