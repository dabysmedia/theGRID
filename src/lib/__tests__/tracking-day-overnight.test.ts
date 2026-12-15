import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * One "today" everywhere: the 5am→5am tracking day in the signed-in user's timezone.
 * Regression cover for the overnight window (midnight–5am), when the calendar date has
 * already rolled but the tracking day is still yesterday. Every surface that used to
 * derive "today" from the midnight calendar date is pinned here at 12:30 AM and 3 AM.
 */
const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  userFindMany: vi.fn(),
  loadProgression: vi.fn(),
  loadCrewDayGrades: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique, findMany: mocks.userFindMany },
    // The grade suggestion's week: no plans, routines or past sessions.
    workoutSession: { findMany: async () => [] },
    workoutTemplate: { findMany: async () => [] },
    plannedCardio: { findFirst: async () => null },
  },
}))
vi.mock("@/lib/current-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/current-user")>()),
  resolveUserId: async () => "u1",
}))
vi.mock("@/lib/progression-data", () => ({ loadProgression: mocks.loadProgression }))
vi.mock("@/lib/community-rankings", () => ({ loadCrewDayGrades: mocks.loadCrewDayGrades }))
// The viewer's community: they and one other member.
vi.mock("@/lib/communities/scope", () => ({
  communityParam: () => null,
  communityScope: async () => ({ communityId: "crew", memberIds: ["u1", "u2"] }),
}))

import { agentTodayKey } from "@/lib/agent/timezone"
import { resolveAgentRange } from "@/lib/agent/ranges"
import { stepsDayKey } from "@/lib/steps-day"
import { suggestionForMemberCard, type GradeSuggestion } from "@/lib/grade-suggestion"
import { TRACK_ORDER, type ProgressGoals } from "@/lib/grid-progress"
import { communityDayView, isFuturePlanDay, isPlannableDay } from "@/lib/workouts/plan-day"
import { GET as getGradeSuggestion } from "@/app/api/grade-suggestion/route"
import { GET as getCommunityToday } from "@/app/api/community/today/route"

const TZ = "America/New_York"
const YESTERDAY = "2026-12-07"
const CALENDAR_TODAY = "2026-12-08"
/** Tue Dec 8 2026 in New York (EST, UTC-5). */
const OVERNIGHT = [
  { label: "12:30 AM", now: new Date("2026-12-08T05:30:00.000Z") },
  { label: "3:00 AM", now: new Date("2026-12-08T08:00:00.000Z") },
]

const goals: ProgressGoals = {
  calories: { target: 2000, mode: "cut" },
  steps: { target: 10000, direction: "up" },
  sleep: { target: 8, direction: "up" },
  water: { target: 32, direction: "up" },
}

function request(path: string): NextRequest {
  return new NextRequest(`http://localhost${path}`, { headers: { "x-user-id": "u1" } })
}

beforeEach(() => {
  mocks.userFindUnique.mockResolvedValue({ id: "u1", timeZone: TZ })
  mocks.userFindMany.mockResolvedValue([{ id: "u1", name: "Carlos", timeZone: TZ }])
  mocks.loadProgression.mockImplementation(async (profiles: Array<{ id: string }>) => {
    return new Map(
      profiles.map((p) => [
        p.id,
        { days: new Map(), enabledTracks: [...TRACK_ORDER], goalsOn: () => goals },
      ]),
    )
  })
  mocks.loadCrewDayGrades.mockResolvedValue({})
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

for (const { label, now } of OVERNIGHT) {
  describe(`at ${label} the tracking day is still yesterday`, () => {
    it("the shared helper and the agent export todayKey both say yesterday", () => {
      expect(stepsDayKey(now, TZ)).toBe(YESTERDAY)
      expect(agentTodayKey(now, TZ)).toBe(YESTERDAY)
      // The export's "today" range (and so rollup.todayKey) covers yesterday only.
      expect(resolveAgentRange("today", agentTodayKey(now, TZ), TZ)).toMatchObject({
        from: YESTERDAY,
        to: YESTERDAY,
      })
    })

    it("yesterday's unstarted plans stay editable; the new date is still the future", () => {
      // isPlannableDay backs the "This day has passed" guard in the planner modal and
      // the Community "Edit plan" button on the viewer's own card.
      expect(isPlannableDay(YESTERDAY, now, TZ)).toBe(true)
      expect(isFuturePlanDay(YESTERDAY, now, TZ)).toBe(false)
      expect(isFuturePlanDay(CALENDAR_TODAY, now, TZ)).toBe(true)
      expect(isPlannableDay("2026-12-06", now, TZ)).toBe(false)
    })

    it("the Community calendar shows yesterday as today, with today's Edit plan controls", () => {
      expect(communityDayView(YESTERDAY, now, TZ)).toEqual({
        today: YESTERDAY,
        planning: false,
        planningToday: true,
      })
      expect(communityDayView(CALENDAR_TODAY, now, TZ)).toEqual({
        today: YESTERDAY,
        planning: true,
        planningToday: false,
      })
    })

    it("the grade suggestion is scored for, and renders on, the tracking day's card", async () => {
      vi.useFakeTimers({ toFake: ["Date"] })
      vi.setSystemTime(now)
      const response = await getGradeSuggestion(request("/api/grade-suggestion"))
      expect(response.status).toBe(200)
      const body = (await response.json()) as { day: string; suggestion: GradeSuggestion | null }
      expect(body.day).toBe(YESTERDAY)
      // Loaded through the tracking day (from the start of its week, for the week's workouts).
      expect(mocks.loadProgression).toHaveBeenCalledWith(expect.anything(), expect.any(String), YESTERDAY)
      expect(mocks.loadProgression.mock.calls[0][1] <= YESTERDAY).toBe(true)
      expect(body.suggestion).not.toBeNull()

      // The panel's viewed day defaults to the tracking day, so the card it shows is
      // yesterday's activity card (not the planning panel) and the gate lets it through.
      const viewedDay = stepsDayKey(now, TZ)
      expect(communityDayView(viewedDay, now, TZ).planning).toBe(false)
      expect(
        suggestionForMemberCard({ memberId: "u1", viewerId: "u1", viewedDay, response: body }),
      ).toEqual(body.suggestion)
      // Never on another member's card, and not on a day the suggestion wasn't scored for.
      expect(
        suggestionForMemberCard({ memberId: "u2", viewerId: "u1", viewedDay, response: body }),
      ).toBeNull()
      expect(
        suggestionForMemberCard({
          memberId: "u1",
          viewerId: "u1",
          viewedDay: CALENDAR_TODAY,
          response: body,
        }),
      ).toBeNull()
    })

    it("the community today endpoint (Crew Board teaser) reports yesterday", async () => {
      vi.useFakeTimers({ toFake: ["Date"] })
      vi.setSystemTime(now)
      const response = await getCommunityToday(request("/api/community/today"))
      expect(response.status).toBe(200)
      expect(((await response.json()) as { day: string }).day).toBe(YESTERDAY)
      expect(mocks.loadCrewDayGrades).toHaveBeenCalledWith(expect.anything(), YESTERDAY)
    })
  })
}

describe("at 5 AM the tracking day rolls over", () => {
  const fiveAm = new Date("2026-12-08T10:00:00.000Z")

  it("every surface moves to the new date together", () => {
    expect(stepsDayKey(fiveAm, TZ)).toBe(CALENDAR_TODAY)
    expect(agentTodayKey(fiveAm, TZ)).toBe(CALENDAR_TODAY)
    expect(isPlannableDay(YESTERDAY, fiveAm, TZ)).toBe(false)
    expect(communityDayView(CALENDAR_TODAY, fiveAm, TZ)).toEqual({
      today: CALENDAR_TODAY,
      planning: false,
      planningToday: true,
    })
  })

  it("a day with no suggestion response renders nothing", () => {
    expect(
      suggestionForMemberCard({
        memberId: "u1",
        viewerId: "u1",
        viewedDay: CALENDAR_TODAY,
        response: { day: CALENDAR_TODAY, suggestion: null },
      }),
    ).toBeNull()
  })
})
