import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Plain walking is never cardio: steps already capture it. Hiking and rucking still are.
 * Walks that an earlier Whoop sync filed as cardio stay in the table until they age out,
 * so the loaders drop them live; these tests run the real loaders against a fake prisma
 * (same pattern as planned-cardio.test.ts) that returns canned rows.
 */
const db = vi.hoisted(() => {
  const state = { results: {} as Record<string, Record<string, unknown>> }
  const delegate = (model: string) =>
    new Proxy(
      {},
      {
        get: (_target, method: string) => () => {
          const canned = state.results[model]?.[method]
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

import { isPlainWalkingActivity, isWalkingCardioEntry, withoutWalkingCardio } from "@/lib/cardio"
import { mapWhoopWorkout } from "@/lib/whoop/records"
import { emptyDayValues, scoreDay, TRACK_ORDER } from "@/lib/grid-progress"
import { loadProgression } from "@/lib/progression-data"

const DAY = "2026-12-01"
const STORED = new Date(`${DAY}T12:00:00Z`)
const profile = { id: "u1", timeZone: "UTC" }

function cardioRow(displayName: string, minutes = 30, source: string | null = "whoop") {
  return {
    id: displayName,
    userId: "u1",
    date: STORED,
    source,
    displayName,
    activityType: "cardio",
    minutes,
    calories: 150,
    distanceMeters: 3000,
    avgHeartRate: 110,
    startTime: new Date(`${DAY}T15:00:00Z`),
    endTime: new Date(`${DAY}T15:30:00Z`),
  }
}

async function gradeDay(cardio: ReturnType<typeof cardioRow>[], steps: number) {
  db.state.results = {
    cardioEntry: { findMany: cardio },
    stepEntry: {
      groupBy: [{ userId: "u1", date: STORED, source: "whoop", _sum: { count: steps } }],
    },
  }
  const log = (await loadProgression([profile], DAY, DAY)).get("u1")!
  const values = log.days.get(DAY) ?? emptyDayValues()
  const score = scoreDay(DAY, values, log.goalsOn(DAY), [...TRACK_ORDER])
  return {
    values,
    score,
    cardioPoints: score.tracks.find((track) => track.key === "cardio")?.points ?? 0,
  }
}

beforeEach(() => {
  db.state.results = {}
})

describe("walking classification", () => {
  it("treats plain walks as walking and hiking/rucking as not", () => {
    for (const name of ["Walking", "walk", "Dog Walking", "casual_walking", "speed_walking"]) {
      expect(isPlainWalkingActivity(name)).toBe(true)
    }
    for (const name of ["Hiking", "Hiking/Rucking", "Rucking", "running", "Sidewalk skating", null]) {
      expect(isPlainWalkingActivity(name)).toBe(false)
    }
  })

  it("flags only Whoop rows, since other sources store the member's own title", () => {
    expect(isWalkingCardioEntry({ source: "whoop", displayName: "Walking" })).toBe(true)
    expect(isWalkingCardioEntry({ source: "whoop", displayName: "Hiking/Rucking" })).toBe(false)
    expect(isWalkingCardioEntry({ source: "strava", displayName: "Walk to work" })).toBe(false)
    expect(isWalkingCardioEntry({ source: null, displayName: null })).toBe(false)
    expect(
      withoutWalkingCardio([cardioRow("Walking"), cardioRow("Rucking")]).map((r) => r.displayName),
    ).toEqual(["Rucking"])
  })
})

describe("Whoop sync mapping", () => {
  const base = {
    id: "x",
    start: "2026-11-10T14:00:00Z",
    end: "2026-11-10T14:45:00Z",
    score_state: "SCORED",
    score: { kilojoule: 836.8, average_heart_rate: 104.6, distance_meter: 4000 },
  }

  it("drops plain walks entirely — not cardio, not a workout", () => {
    for (const sport of ["Walking", "walking", "Walk", "Dog Walking"]) {
      expect(mapWhoopWorkout({ ...base, sport_name: sport }, "America/New_York")).toMatchObject({
        kind: "skip",
        reason: "walking",
      })
    }
  })

  it("still files hiking and rucking as cardio", () => {
    for (const sport of ["Hiking", "Hiking/Rucking", "Rucking"]) {
      expect(mapWhoopWorkout({ ...base, sport_name: sport }, "America/New_York")).toMatchObject({
        kind: "cardio",
        data: { activityType: "cardio", minutes: 45, calories: 200 },
      })
    }
  })
})

describe("grading: a walk already synced as cardio counts for nothing", () => {
  it("earns no cardio minutes, no cardio points and no floor", async () => {
    const { values, score, cardioPoints } = await gradeDay([cardioRow("Walking", 30)], 8000)
    expect(values.cardioMinutes).toBe(0)
    expect(values.cardioSessions ?? []).toEqual([])
    expect(cardioPoints).toBe(0)
    // Identical to the same day with no cardio rows at all.
    const none = await gradeDay([], 8000)
    expect(score.grade).toBe(none.score.grade)
    expect(score.xp).toBe(none.score.xp)
  })

  it("a walk-only day under 5,000 steps grades F, and its steps still count", async () => {
    const { values, score } = await gradeDay([cardioRow("Walking", 30)], 3000)
    expect(values.steps).toBe(3000)
    expect(score.grade).toBe("F")
  })

  it("steps from the same day are unaffected by dropping the walk", async () => {
    const withWalk = await gradeDay([cardioRow("Walking", 30)], 6500)
    const without = await gradeDay([], 6500)
    expect(withWalk.values.steps).toBe(6500)
    expect(withWalk.score.tracks.find((t) => t.key === "steps")).toEqual(
      without.score.tracks.find((t) => t.key === "steps"),
    )
  })

  it("hiking and rucking still earn cardio minutes, points and the real-cardio floor", async () => {
    for (const name of ["Hiking", "Hiking/Rucking", "Rucking"]) {
      const { values, score, cardioPoints } = await gradeDay([cardioRow(name, 30)], 3000)
      expect(values.cardioMinutes).toBe(30)
      expect(cardioPoints).toBeGreaterThan(0)
      // 30+ min of real cardio floors the day at B even with low steps.
      expect(score.grade).toBe("B")
    }
  })

  it("non-Whoop cardio titled like a walk still counts (it is the source's real type)", async () => {
    const { values } = await gradeDay([cardioRow("Morning walk", 30, "strava")], 3000)
    expect(values.cardioMinutes).toBe(30)
  })
})

describe("cardio day list", () => {
  it("leaves the synced walk out of the cardio list", async () => {
    const { GET } = await import("@/app/api/cardio/route")
    db.state.results = {
      cardioEntry: { findMany: [cardioRow("Walking", 30), cardioRow("Rucking", 40)] },
    }
    const response = await GET(new NextRequest(`http://x/api/cardio?date=${DAY}`))
    expect(response.status).toBe(200)
    const body = JSON.stringify(await response.json())
    expect(body).toContain("Rucking")
    expect(body).not.toContain("Walking")
  })
})
