import { NextRequest } from "next/server"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Audit W1 / W2: server routes must use the signed-in user's stored timezone for "today"
 * (not the server clock), and a blank manual sleep log must stay unscored.
 */
const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userFindUniqueOrThrow: vi.fn(),
  userFindMany: vi.fn(),
  sleepCreate: vi.fn(),
  loadProgression: vi.fn(),
  loadCommunityStandings: vi.fn(),
  zero: vi.fn(async () => 0),
  none: vi.fn(async () => []),
  sumOf: vi.fn(async () => ({ _sum: { count: null, amountOz: null } })),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
      findUniqueOrThrow: mocks.userFindUniqueOrThrow,
      findMany: mocks.userFindMany,
    },
    stepEntry: { aggregate: mocks.sumOf },
    runEntry: { findMany: mocks.none },
    workoutEntry: { count: mocks.zero },
    workoutSession: { count: mocks.zero },
    cardioEntry: { findMany: mocks.none },
    sleepEntry: { findMany: mocks.none, create: mocks.sleepCreate },
    calorieEntry: { groupBy: mocks.none },
    waterEntry: { aggregate: mocks.sumOf },
    habitCompletion: { count: mocks.zero },
    journalEntry: { count: mocks.zero },
    longGoalEntry: { count: mocks.zero },
  },
}))
vi.mock("@/lib/current-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/current-user")>()),
  resolveUserId: async () => "u1",
}))
vi.mock("@/lib/progression-data", () => ({ loadProgression: mocks.loadProgression }))
vi.mock("@/lib/community-rankings", () => ({ loadCommunityStandings: mocks.loadCommunityStandings }))
// The viewer's community: they and one other member (alone, ranks are skipped).
vi.mock("@/lib/communities/scope", () => ({
  communityScope: async () => ({ communityId: "crew", memberIds: ["u1", "u2"] }),
}))

import { COMMUNITY_START, TRACK_ORDER } from "@/lib/grid-progress"
import { GET as getProgress } from "@/app/api/progress/route"
import { GET as getProfileOverview } from "@/app/api/profile/overview/route"
import { POST as postSleep } from "@/app/api/sleep/route"

const USER_TZ = "America/Los_Angeles"
/** 09:00 UTC Tue Dec 8 = 1:00 AM Dec 8 in Los Angeles → tracking day is still Dec 7. */
const NOW = new Date("2026-12-08T09:00:00.000Z")
const SERVER_DAY = "2026-12-08"
const USER_DAY = "2026-12-07"

const originalTz = process.env.TZ

beforeAll(() => {
  // Server clock in UTC, as on Railway: its tracking day differs from the user's.
  process.env.TZ = "UTC"
})
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ
  else process.env.TZ = originalTz
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  const user = {
    id: "u1",
    timeZone: USER_TZ,
    createdAt: new Date("2026-11-01T12:00:00Z"),
    workCycleEnabled: false,
    workCycleAnchorDate: null,
    workCycleLength: null,
    workCyclePatternJson: null,
    workoutGoalPerCycle: null,
  }
  mocks.userFindUnique.mockResolvedValue(user)
  mocks.userFindUniqueOrThrow.mockResolvedValue(user)
  mocks.userFindMany.mockResolvedValue([user])
  mocks.loadProgression.mockResolvedValue(
    new Map([["u1", { days: new Map(), enabledTracks: [...TRACK_ORDER], goalsOn: undefined }]]),
  )
  mocks.loadCommunityStandings.mockResolvedValue({ daily: {}, weeks: {}, month: {}, accountRanks: {} })
  mocks.sleepCreate.mockImplementation(async ({ data }: { data: unknown }) => data)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

function request(path: string, init?: { method?: string; body?: unknown }): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: init?.method ?? "GET",
    headers: { "x-user-id": "u1", "content-type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
}

describe("streak 'today' follows the user's timezone (audit W1)", () => {
  it("sanity: the server clock alone would say the next day", async () => {
    const { stepsDayKey } = await import("@/lib/steps-day")
    expect(stepsDayKey(NOW, "UTC")).toBe(SERVER_DAY)
    expect(stepsDayKey(NOW, USER_TZ)).toBe(USER_DAY)
  })

  it("/api/progress scores through the user's tracking day", async () => {
    mocks.loadProgression.mockImplementation(async () => {
      const { DEFAULT_PROGRESS_GOALS } = await import("@/lib/grid-progress")
      return new Map([
        ["u1", { days: new Map(), enabledTracks: [...TRACK_ORDER], goalsOn: () => DEFAULT_PROGRESS_GOALS }],
      ])
    })
    const res = await getProgress(request("/api/progress"))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.asOf).toBe(USER_DAY)
    expect(body.isCurrent).toBe(true)
    expect(mocks.loadProgression).toHaveBeenCalledWith(
      [{ id: "u1", timeZone: USER_TZ }],
      COMMUNITY_START,
      USER_DAY,
    )
  })

  it("/api/profile/overview ranks the user's tracking day", async () => {
    const res = await getProfileOverview(request("/api/profile/overview"))
    expect(res.status).toBe(200)
    expect(mocks.loadCommunityStandings).toHaveBeenCalledWith(
      expect.anything(),
      "2026-12-01",
      "2026-12-31",
      USER_DAY,
    )
  })
})

describe("manual sleep log scoring (audit W2)", () => {
  const night = {
    date: USER_DAY,
    bedtime: "2026-12-07T06:00:00.000Z",
    wakeTime: "2026-12-07T14:00:00.000Z",
  }

  it("stores a blank score as unscored (null), not a duration-derived 100", async () => {
    const res = await postSleep(request("/api/sleep", { method: "POST", body: night }))
    expect(res.status).toBe(201)
    expect(mocks.sleepCreate.mock.calls[0][0].data).toMatchObject({ score: null, quality: 3 })
  })

  it("still maps an explicit score or quality", async () => {
    await postSleep(request("/api/sleep", { method: "POST", body: { ...night, score: 85 } }))
    expect(mocks.sleepCreate.mock.calls[0][0].data).toMatchObject({ score: 85, quality: 4 })
    await postSleep(request("/api/sleep", { method: "POST", body: { ...night, quality: 4 } }))
    expect(mocks.sleepCreate.mock.calls[1][0].data).toMatchObject({ score: 80, quality: 4 })
  })
})
