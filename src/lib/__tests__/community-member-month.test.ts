import { NextRequest } from "next/server"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * GET /api/community/member-month: one member's read-only month. Runs the real routes and
 * serializer against a fake prisma that returns canned rows (same pattern as
 * walking-not-cardio.test.ts), so `/api/community` (today's member cards) and the member
 * month can be compared on identical data.
 */
const db = vi.hoisted(() => {
  const state = {
    results: {} as Record<string, Record<string, unknown>>,
    viewerId: "viewer",
  }
  const delegate = (model: string) =>
    new Proxy(
      {},
      {
        get: (_target, method: string) => () => {
          const canned = state.results[model]?.[method]
          if (canned !== undefined) return Promise.resolve(structuredClone(canned))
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
  resolveUserId: async () => db.state.viewerId,
}))
// Everyone in the canned user rows shares the viewer's community.
vi.mock("@/lib/communities/scope", () => ({
  communityParam: () => null,
  communityScope: async () => ({
    communityId: "crew",
    memberIds: ((db.state.results.user?.findMany ?? []) as { id: string }[]).map((u) => u.id),
  }),
}))

import { GET as getCommunity } from "@/app/api/community/route"
import { GET as getMemberMonth } from "@/app/api/community/member-month/route"
import type { CommunityMemberMonth, CommunityMonth } from "@/lib/community"
import { memberDayPlans, memberStanding, summarizeMonthGrades } from "@/lib/community"
import { memberPrPlacements, type PrLiftBoard } from "@/lib/community-prs"

const MONTH = "2026-12"
const DAY = "2026-12-03"
// Future days (the fake clock's today is Dec 10) the member has planned.
const PLAN_DAY = "2026-12-15"
const CARDIO_PLAN_DAY = "2026-12-16"
// Logged bench set: a lift load (PR board), never a body weight.
const BENCH = { weight: 185, reps: 5 }
const noon = (day: string) => new Date(`${day}T12:00:00.000Z`)
// Distinctive values so a leak is easy to spot anywhere in the serialized payload.
const DAY_WEIGHT = 201.7
const PREVIOUS_WEIGHT = 205.3

function user(id: string, name: string, weightPrivate = false) {
  return {
    id,
    name,
    avatarColor: "#123456",
    avatarUrl: null,
    timeZone: "UTC",
    createdAt: noon("2026-11-01"),
    weightPrivate,
    birthDate: null,
    garminConnection: null,
    googleHealthConnection: null,
    stravaConnection: null,
    whoopConnection: { lastSyncAt: noon(DAY), lastSyncError: null },
    longGoals: [
      {
        unit: "lbs",
        entries: [{ date: noon("2026-11-20"), value: PREVIOUS_WEIGHT, createdAt: noon("2026-11-20") }],
      },
    ],
  }
}

function seed({ memberPrivate = false, users = ["viewer", "member"] } = {}) {
  const profiles = [
    user("member", "Member", memberPrivate),
    user("viewer", "Viewer"),
  ].filter((p) => users.includes(p.id))
  const cardio = (displayName: string, minutes: number) => ({
    id: displayName,
    userId: "member",
    date: noon(DAY),
    source: "whoop",
    displayName,
    activityType: "cardio",
    minutes,
    calories: 150,
    distanceMeters: 3000,
    avgHeartRate: 140,
    startTime: noon(DAY),
    endTime: noon(DAY),
  })
  db.state.results = {
    user: {
      findMany: profiles,
      // The member's split: only used server-side to label planned days.
      findUnique: { trainingSplit: "push_pull_legs" },
    },
    workoutSession: {
      findMany: [
        {
          userId: "member",
          date: noon(DAY),
          name: "Push Day",
          duration: 55,
          status: "completed",
          exercises: JSON.stringify([
            { name: "Bench Press", sets: [{ ...BENCH, type: "working", completed: true }] },
          ]),
        },
        {
          userId: "member",
          date: noon(PLAN_DAY),
          name: "Push",
          duration: null,
          status: "planned",
          exercises: "[]",
        },
      ],
    },
    plannedCardio: {
      findMany: [{ userId: "member", date: noon(CARDIO_PLAN_DAY), minutes: 25 }],
    },
    // A walk synced as cardio must never show up as cardio.
    cardioEntry: { findMany: [cardio("Walk", 40), cardio("Cycling", 30)] },
    stepEntry: { findMany: [{ userId: "member", date: noon(DAY), count: 9876 }] },
    calorieEntry: {
      groupBy: [{ userId: "member", date: noon(DAY), _sum: { calories: 2100 } }],
    },
    sleepEntry: {
      findMany: [
        {
          userId: "member",
          date: noon(DAY),
          bedtime: "23:00",
          wakeTime: "07:00",
          minutesAsleep: 450,
          source: "manual",
        },
      ],
    },
    longGoalEntry: {
      findMany: [
        { date: noon(DAY), value: DAY_WEIGHT, goal: { userId: "member", unit: "lbs" } },
        // A weigh-in on a planned day: the plan must never carry it.
        { date: noon(PLAN_DAY), value: DAY_WEIGHT, goal: { userId: "member", unit: "lbs" } },
      ],
    },
  }
}

const request = (path: string) =>
  new NextRequest(new URL(path, "http://0.0.0.0:8080"), { method: "GET" })

async function memberMonth(query: string) {
  const response = await getMemberMonth(request("/api/community/member-month?" + query))
  return { status: response.status, text: await response.clone().text(), json: await response.json() }
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-12-10T18:00:00.000Z"))
})
afterAll(() => vi.useRealTimers())
beforeEach(() => {
  db.state.viewerId = "viewer"
  seed()
})

describe("GET /api/community/member-month", () => {
  it("returns 404 for an unknown user id without leaking anyone's data", async () => {
    // Only the viewer exists; the requested id matches no profile.
    seed({ users: ["viewer"] })
    const result = await memberMonth(`userId=nobody&month=${MONTH}`)
    expect(result.status).toBe(404)
    expect(result.json).toEqual({ error: "Member not found." })
    expect(result.text).not.toContain("9876")
  })

  it("rejects a missing user id or an invalid month", async () => {
    expect((await memberMonth(`month=${MONTH}`)).status).toBe(400)
    expect((await memberMonth(`userId=member&month=2026-13`)).status).toBe(400)
    expect((await memberMonth(`userId=member`)).status).toBe(400)
  })

  it("keeps a weight-private member's absolute weight out of the payload", async () => {
    seed({ memberPrivate: true })
    const result = await memberMonth(`userId=member&month=${MONTH}`)
    expect(result.status).toBe(200)
    expect(result.text).not.toContain(String(DAY_WEIGHT))
    expect(result.text).not.toContain(String(PREVIOUS_WEIGHT))
    const data = result.json as CommunityMemberMonth
    expect(data.member.weightPrivate).toBe(true)
    expect(data.member.previousWeights).toEqual([])
    expect(data.days[DAY].weights).toEqual([])
  })

  it("shows real weights when privacy is off, and to the member themself", async () => {
    const shared = await memberMonth(`userId=member&month=${MONTH}`)
    expect(shared.text).toContain(String(DAY_WEIGHT))
    expect((shared.json as CommunityMemberMonth).member.weightPrivate).toBeUndefined()

    seed({ memberPrivate: true })
    db.state.viewerId = "member"
    const own = await memberMonth(`userId=member&month=${MONTH}`)
    expect(own.text).toContain(String(DAY_WEIGHT))
  })

  it("builds each day exactly like today's member card payload", async () => {
    for (const memberPrivate of [false, true]) {
      seed({ memberPrivate })
      const community = (await (
        await getCommunity(request("/api/community?month=" + MONTH))
      ).json()) as CommunityMonth
      const result = (await memberMonth(`userId=member&month=${MONTH}`)).json as CommunityMemberMonth

      const card = community.days[DAY].member
      expect(result.days[DAY]).toEqual(card)
      expect(Object.keys(result.days[DAY]).sort()).toEqual(Object.keys(card).sort())
      // Same member fields (incl. privacy fields) as the Community payload.
      expect(result.member).toEqual(community.members.find((m) => m.id === "member"))
      // Only the member's own days, only inside the month.
      expect(Object.keys(result.days).every((day) => day.startsWith(MONTH))).toBe(true)
    }
    // Walks never count as cardio; the logged workout and ride do.
    const { days } = (await memberMonth(`userId=member&month=${MONTH}`)).json as CommunityMemberMonth
    expect(days[DAY].cardio.map((c) => c.name)).toEqual(["Cycling"])
    expect(days[DAY].training).toEqual([{ name: "Push Day", minutes: 55, planned: false }])
    expect(days[DAY].steps).toBe(9876)
  })

  it("uses the Community day grades and summarizes them like the leaderboard", async () => {
    const community = (await (
      await getCommunity(request("/api/community?month=" + MONTH))
    ).json()) as CommunityMonth
    const result = (await memberMonth(`userId=member&month=${MONTH}`)).json as CommunityMemberMonth
    const expected = Object.fromEntries(
      Object.entries(community.standings.daily)
        .filter(([, members]) => members.member)
        .map(([day, members]) => [day, members.member.grade]),
    )
    expect(result.grades).toEqual(expected)
    expect(Object.keys(result.grades).length).toBeGreaterThan(0)
    expect(result.summary).toEqual(summarizeMonthGrades(Object.values(expected)))
  })

  it("reads the member's standing from the full Leaderboard, ranked against everyone", async () => {
    const community = (await (
      await getCommunity(request("/api/community?month=" + MONTH))
    ).json()) as CommunityMonth
    const { standing } = (await memberMonth(`userId=member&month=${MONTH}`))
      .json as CommunityMemberMonth
    // Same numbers the Leaderboard shows for this member (all members ranked, not just one).
    expect(standing).toEqual(memberStanding(community.standings, "member"))
    expect(standing.memberCount).toBe(2)
    expect(standing.xpMonth).toBe(MONTH)
    expect(standing.allTime.rank).toBe(community.standings.accountRanks.member)
    expect(standing.month.rank).toBe(community.standings.monthRanks.member)
    expect(standing.allTime.grades).toEqual(community.standings.accountAverages.member.grades)
    expect(standing.month.grades).toEqual(community.standings.monthGrades.member)
    expect(standing.month.grades.gradedDays).toBeGreaterThan(0)
  })

  it("lists the member's planned workouts and cardio, read-only and labelled", async () => {
    const { plans, days } = (await memberMonth(`userId=member&month=${MONTH}`))
      .json as CommunityMemberMonth
    expect(plans).toEqual({
      [PLAN_DAY]: { label: "Push", workouts: ["Push"], cardioMinutes: null },
      [CARDIO_PLAN_DAY]: { label: null, workouts: [], cardioMinutes: 25 },
    })
    // Derived from the day payload itself, so it can't drift from the cards.
    expect(memberDayPlans(days)).toEqual({
      [PLAN_DAY]: { label: "Push", workouts: ["Push"], cardioMinutes: null },
      [CARDIO_PLAN_DAY]: { label: null, workouts: [], cardioMinutes: 25 },
    })
    // Planned cardio is display only: never cardio minutes.
    expect(days[CARDIO_PLAN_DAY].cardio).toEqual([])
  })

  it("returns the member's PR board placements, nothing below the podium", async () => {
    const { prs } = (await memberMonth(`userId=member&month=${MONTH}`))
      .json as CommunityMemberMonth
    expect(prs).toEqual([
      {
        liftId: "bench",
        label: "Bench Press",
        rank: 1,
        userId: "member",
        ...BENCH,
        day: DAY,
        exercise: "Bench Press",
        machine: null,
      },
    ])
    const lifts: PrLiftBoard[] = [
      {
        id: "squat",
        label: "Squat",
        podium: [
          { rank: 1, userId: "other", weight: 300, reps: 3, day: DAY, exercise: "Squat", machine: null },
        ],
      },
    ]
    expect(memberPrPlacements(lifts, "member")).toEqual([])
  })

  it("never leaks a weight-private member's weight through plans, standing or PRs", async () => {
    seed({ memberPrivate: true })
    const result = await memberMonth(`userId=member&month=${MONTH}`)
    expect(result.status).toBe(200)
    const data = result.json as CommunityMemberMonth
    for (const field of [data.plans, data.standing, data.prs]) {
      const text = JSON.stringify(field)
      expect(text).not.toContain(String(DAY_WEIGHT))
      expect(text).not.toContain(String(PREVIOUS_WEIGHT))
    }
    // Plans and standing carry no weight or food fields at all.
    expect(JSON.stringify([data.plans, data.standing])).not.toMatch(/weigh|lbs|calor|food/i)
    // Plans: exactly label / workouts / cardio minutes, even on a day with a weigh-in.
    expect(data.days[PLAN_DAY].weights).toEqual([])
    for (const plan of Object.values(data.plans))
      expect(Object.keys(plan).sort()).toEqual(["cardioMinutes", "label", "workouts"])
    // Standing: ranks, XP, level and grade summaries only.
    expect(Object.keys(data.standing).sort()).toEqual([
      "allTime",
      "level",
      "memberCount",
      "month",
      "xpMonth",
    ])
    for (const period of [data.standing.month, data.standing.allTime]) {
      expect(Object.keys(period).sort()).toEqual(["grades", "rank", "xp"])
      expect(Object.keys(period.grades).sort()).toEqual([
        "aDays",
        "averagePoints",
        "gradedDays",
        "sDays",
      ])
    }
    // PRs: lift loads (bench 185) only — no body weight, no food.
    for (const pr of data.prs)
      expect(Object.keys(pr).sort()).toEqual(
        ["day", "exercise", "label", "liftId", "machine", "rank", "reps", "userId", "weight"].sort(),
      )
    // And nowhere else in the whole payload either.
    expect(result.text).not.toContain(String(DAY_WEIGHT))
    expect(result.text).not.toContain(String(PREVIOUS_WEIGHT))
  })
})

describe("memberStanding", () => {
  it("leaves a member with no XP unranked, with empty grade summaries", () => {
    const standings = {
      daily: {},
      weeks: {},
      month: {},
      levels: { a: 3, b: 0 },
      accountRanks: { a: 1 },
      accountXp: { a: 500, b: 0 },
      monthRanks: { a: 1 },
      monthXp: { a: 120, b: 0 },
      xpMonth: MONTH,
      accountAverages: {},
      monthGrades: {},
    } as CommunityMonth["standings"]
    expect(memberStanding(standings, "b")).toEqual({
      xpMonth: MONTH,
      memberCount: 2,
      level: 0,
      month: { rank: null, xp: 0, grades: { gradedDays: 0, averagePoints: null, aDays: 0, sDays: 0 } },
      allTime: { rank: null, xp: 0, grades: { gradedDays: 0, averagePoints: null, aDays: 0, sDays: 0 } },
    })
    expect(memberStanding(standings, "a").allTime).toMatchObject({ rank: 1, xp: 500 })
  })
})

describe("summarizeMonthGrades", () => {
  it("counts each letter and averages with the leaderboard's grade points", () => {
    expect(summarizeMonthGrades(["S", "A", "A", "B", "F"])).toEqual({
      counts: { S: 1, A: 2, B: 1, C: 0, F: 1 },
      gradedDays: 5,
      averagePoints: (4 + 3 + 3 + 2 + 0) / 5,
      aDays: 2,
      sDays: 1,
    })
    expect(summarizeMonthGrades([]).averagePoints).toBeNull()
  })
})
