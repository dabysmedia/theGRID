import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Fake prisma: every `prisma.<model>.<method>(args)` is recorded and resolves to a canned
 * result (default: [] for findMany/groupBy, null for findFirst/findUnique). Lets us run the
 * real progression loader and the completion route without a database, and prove which
 * tables they read.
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
          if (method === "count") return Promise.resolve(0)
          return Promise.resolve([])
        },
      },
    )
  const prisma = new Proxy(
    {},
    {
      get: (_target, model: string) => {
        if (model === "$transaction") return (ops: Promise<unknown>[]) => Promise.all(ops)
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

import {
  DEFAULT_PLANNED_CARDIO_MINUTES,
  normalizePlannedCardioMinutes,
  setPlannedCardio,
  type PlannedCardioRow,
} from "@/lib/cardio-plan"
import { trainingTotals, type CommunityActivity } from "@/lib/community"
import { emptyDayValues, scoreDay, TRACK_ORDER } from "@/lib/grid-progress"
import { loadProgression } from "@/lib/progression-data"
import { replacePlannedDay } from "@/lib/workouts/plan-day"
import { addDaysToYmd, localCalendarDayKey } from "@/lib/steps-day"

type Call = { url: string; method: string; body: unknown }

function fakeFetcher(respond: (call: Call) => { status?: number; body?: unknown } = () => ({})) {
  const calls: Call[] = []
  const fetcher = async (url: string, init?: RequestInit) => {
    const call = {
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    }
    calls.push(call)
    const { status = 200, body = {} } = respond(call)
    return new Response(JSON.stringify(body), { status })
  }
  return { calls, fetcher }
}

const DAY = "2026-12-20"
const plan = (minutes: number): PlannedCardioRow => ({
  id: "pc1",
  date: `${DAY}T12:00:00.000Z`,
  minutes,
})

beforeEach(() => {
  db.state.calls = []
  db.state.results = {}
})

describe("normalizePlannedCardioMinutes", () => {
  it("defaults to 30 when no duration is picked", () => {
    expect(DEFAULT_PLANNED_CARDIO_MINUTES).toBe(30)
    expect(normalizePlannedCardioMinutes(undefined)).toBe(30)
    expect(normalizePlannedCardioMinutes(null)).toBe(30)
    expect(normalizePlannedCardioMinutes("")).toBe(30)
  })

  it("rounds to whole minutes and rejects out-of-range values", () => {
    expect(normalizePlannedCardioMinutes(44.6)).toBe(45)
    expect(normalizePlannedCardioMinutes("20")).toBe(20)
    expect(normalizePlannedCardioMinutes(0)).toBeNull()
    expect(normalizePlannedCardioMinutes(601)).toBeNull()
    expect(normalizePlannedCardioMinutes("abc")).toBeNull()
  })
})

describe("setPlannedCardio (planning save path)", () => {
  it("plans cardio for a day through /api/cardio-plans only", async () => {
    const { calls, fetcher } = fakeFetcher(() => ({ status: 201, body: plan(45) }))
    const saved = await setPlannedCardio({ date: DAY, existing: null, minutes: 45, fetcher })
    expect(saved).toEqual(plan(45))
    expect(calls).toEqual([{ url: "/api/cardio-plans", method: "POST", body: { date: DAY, minutes: 45 } }])
  })

  it("changing the duration re-plans in place (upsert, no delete)", async () => {
    const { calls, fetcher } = fakeFetcher(() => ({ status: 201, body: plan(15) }))
    const saved = await setPlannedCardio({ date: DAY, existing: plan(30), minutes: 15, fetcher })
    expect(saved?.minutes).toBe(15)
    expect(calls.map((call) => call.method)).toEqual(["POST"])
  })

  it("picking the planned duration again unplans it", async () => {
    const { calls, fetcher } = fakeFetcher()
    const saved = await setPlannedCardio({ date: DAY, existing: plan(30), minutes: 30, fetcher })
    expect(saved).toBeNull()
    expect(calls).toEqual([{ url: "/api/cardio-plans?id=pc1", method: "DELETE", body: undefined }])
  })

  it("remove clears it; removing when nothing is planned is a no-op", async () => {
    const a = fakeFetcher()
    expect(await setPlannedCardio({ date: DAY, existing: plan(30), minutes: null, fetcher: a.fetcher })).toBeNull()
    expect(a.calls.map((call) => call.method)).toEqual(["DELETE"])

    const b = fakeFetcher()
    expect(await setPlannedCardio({ date: DAY, existing: null, minutes: null, fetcher: b.fetcher })).toBeNull()
    expect(b.calls).toEqual([])
  })

  it("treats an already-removed plan as cleared, but surfaces real failures", async () => {
    const gone = fakeFetcher(() => ({ status: 404, body: { error: "Planned cardio not found." } }))
    await expect(
      setPlannedCardio({ date: DAY, existing: plan(30), minutes: null, fetcher: gone.fetcher }),
    ).resolves.toBeNull()

    const broken = fakeFetcher(() => ({ status: 500, body: { error: "Failed to plan cardio." } }))
    await expect(
      setPlannedCardio({ date: DAY, existing: null, minutes: 30, fetcher: broken.fetcher }),
    ).rejects.toThrow("Failed to plan cardio.")
    await expect(
      setPlannedCardio({ date: DAY, existing: null, minutes: 0, fetcher: broken.fetcher }),
    ).rejects.toThrow(/between 1 and 600/)
  })

  it("is independent of the workout plan in both directions", async () => {
    const cardio = fakeFetcher(() => ({ status: 201, body: plan(30) }))
    await setPlannedCardio({ date: DAY, existing: null, minutes: 30, fetcher: cardio.fetcher })
    await setPlannedCardio({ date: DAY, existing: plan(30), minutes: null, fetcher: cardio.fetcher })
    expect(cardio.calls.every((call) => call.url.startsWith("/api/cardio-plans"))).toBe(true)

    // Clearing (or replacing) the workout never touches planned cardio.
    const workout = fakeFetcher()
    await replacePlannedDay({
      date: DAY,
      existing: [{ id: "w1", name: "Push", date: `${DAY}T12:00:00.000Z` }],
      choice: null,
      templates: [],
      fetcher: workout.fetcher,
    })
    expect(workout.calls.map((call) => call.url)).toEqual(["/api/workout-plans?id=w1"])
  })
})

describe("cardio-plans API", () => {
  it("POST upserts one plan per user and day, defaulting to 30 minutes", async () => {
    const { POST } = await import("@/app/api/cardio-plans/route")
    db.state.results.plannedCardio = { upsert: (args: unknown) => args }
    const response = await POST(
      new NextRequest("http://x/api/cardio-plans", {
        method: "POST",
        body: JSON.stringify({ date: DAY }),
      }),
    )
    expect(response.status).toBe(201)
    const upsert = db.state.calls.find((call) => call.method === "upsert")!.args as {
      where: { userId_date: { userId: string; date: Date } }
      create: { minutes: number }
    }
    expect(upsert.where.userId_date.userId).toBe("u1")
    expect(upsert.where.userId_date.date.toISOString()).toBe(`${DAY}T12:00:00.000Z`)
    expect(upsert.create.minutes).toBe(30)
    // Planning writes nothing a grade reads.
    expect(db.state.calls.some((call) => call.model === "cardioEntry")).toBe(false)
  })
})

describe("grading guard: planned cardio counts for nothing until completed", () => {
  const profile = { id: "u1", timeZone: "UTC" }

  it("the grade/XP loader never reads planned cardio, so a planned-only day earns no points", async () => {
    // Even if the planned table had a big session on the day, it is never queried.
    db.state.results.plannedCardio = {
      findMany: [{ userId: "u1", date: new Date(`${DAY}T12:00:00Z`), minutes: 90 }],
    }
    const logs = await loadProgression([profile], DAY, DAY)
    expect(db.state.calls.some((call) => call.model === "plannedCardio")).toBe(false)

    const log = logs.get("u1")!
    const values = log.days.get(DAY) ?? emptyDayValues()
    expect(values.cardioMinutes).toBe(0)

    const score = scoreDay(DAY, values, log.goalsOn(DAY), [...TRACK_ORDER])
    expect(score.tracks.find((track) => track.key === "cardio")?.points ?? 0).toBe(0)
    expect(score.xp).toBe(0)
    expect(score.grade).toBe("F")
  })

  it("Community calendar totals ignore planned cardio minutes", () => {
    const entry: CommunityActivity = {
      training: [{ name: "Push", minutes: null, planned: true }],
      cardio: [],
      plannedCardioMinutes: 45,
      weights: [],
      steps: null,
      sleepHours: null,
      calories: null,
    }
    expect(trainingTotals([entry])).toEqual({ workouts: 0, cardioMinutes: 0 })
  })

  it("completing a plan logs real cardio (which then counts) and removes the plan", async () => {
    const { POST } = await import("@/app/api/cardio-plans/complete/route")
    const past = "2026-01-10"
    db.state.results.plannedCardio = {
      findFirst: { id: "pc1", userId: "u1", date: new Date(`${past}T12:00:00Z`), minutes: 40 },
    }
    db.state.results.user = { findUnique: { timeZone: "UTC" } }
    db.state.results.cardioEntry = { create: (args: { data: unknown }) => args.data }

    const response = await POST(
      new NextRequest("http://x/api/cardio-plans/complete", {
        method: "POST",
        body: JSON.stringify({ id: "pc1" }),
      }),
    )
    expect(response.status).toBe(201)
    const created = db.state.calls.find(
      (call) => call.model === "cardioEntry" && call.method === "create",
    )!.args as { data: { minutes: number; activityType: string; userId: string; date: Date } }
    expect(created.data).toMatchObject({ minutes: 40, activityType: "cardio", userId: "u1" })
    expect(created.data.date.toISOString()).toBe(`${past}T12:00:00.000Z`)
    expect(
      db.state.calls.some((call) => call.model === "plannedCardio" && call.method === "delete"),
    ).toBe(true)

    // Once it is a real CardioEntry, the same loader counts it.
    db.state.calls = []
    db.state.results = {
      cardioEntry: {
        findMany: [
          { userId: "u1", date: created.data.date, source: null, minutes: 40, avgHeartRate: null },
        ],
      },
    }
    const logs = await loadProgression([profile], past, past)
    expect(logs.get("u1")!.days.get(past)?.cardioMinutes).toBe(40)
  })

  it("a future plan cannot be completed early", async () => {
    const { POST } = await import("@/app/api/cardio-plans/complete/route")
    const future = addDaysToYmd(localCalendarDayKey(new Date(), "UTC"), 3)
    db.state.results.plannedCardio = {
      findFirst: { id: "pc1", userId: "u1", date: new Date(`${future}T12:00:00Z`), minutes: 30 },
    }
    db.state.results.user = { findUnique: { timeZone: "UTC" } }

    const response = await POST(
      new NextRequest("http://x/api/cardio-plans/complete", {
        method: "POST",
        body: JSON.stringify({ id: "pc1" }),
      }),
    )
    expect(response.status).toBe(409)
    expect(db.state.calls.some((call) => call.model === "cardioEntry")).toBe(false)
    expect(db.state.calls.some((call) => call.method === "delete")).toBe(false)
  })
})
