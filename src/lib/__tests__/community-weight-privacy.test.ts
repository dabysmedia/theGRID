import { describe, expect, it } from "vitest"
import type { CommunityActivity, CommunityMonth, CommunityWeight } from "@/lib/community"
import {
  applyCommunityWeightPrivacy,
  communityWeightTrend,
} from "@/lib/community-weight-privacy"

const lb = (date: string, value: number): CommunityWeight => ({ date, value, unit: "lbs" })

describe("communityWeightTrend", () => {
  it("reports a loss as a negative change between the first and last weigh-in day", () => {
    expect(
      communityWeightTrend([lb("2026-11-10", 182.4), lb("2026-11-20", 181.1), lb("2026-12-05", 180)], "2026-12-07"),
    ).toEqual({ change: -2.4, unit: "lbs", from: "2026-11-10", to: "2026-12-05", windowDays: 30 })
  })

  it("reports a gain as a positive change", () => {
    expect(communityWeightTrend([lb("2026-12-01", 150), lb("2026-12-07", 151.26)], "2026-12-07")?.change).toBe(1.3)
  })

  it("reports a flat trend as zero", () => {
    expect(communityWeightTrend([lb("2026-11-20", 170.2), lb("2026-12-06", 170.2)], "2026-12-07")?.change).toBe(0)
    // Rounds to 0.1, and never to a negative zero.
    expect(Object.is(communityWeightTrend([lb("2026-11-20", 170.21), lb("2026-12-06", 170.2)], "2026-12-07")?.change, 0)).toBe(true)
  })

  it("returns null with fewer than two weigh-in days in the window", () => {
    expect(communityWeightTrend([], "2026-12-07")).toBeNull()
    expect(communityWeightTrend([lb("2026-12-01", 180)], "2026-12-07")).toBeNull()
    // Two entries on the same day are one weigh-in day.
    expect(communityWeightTrend([lb("2026-12-01", 180), lb("2026-12-01", 179)], "2026-12-07")).toBeNull()
    // Weigh-ins outside the 30-day window (Nov 8 – Dec 7) or after its end don't count.
    expect(communityWeightTrend([lb("2026-11-07", 190), lb("2026-12-01", 180)], "2026-12-07")).toBeNull()
    expect(communityWeightTrend([lb("2026-12-01", 180), lb("2026-12-08", 178)], "2026-12-07")).toBeNull()
  })

  it("includes the window's first day and uses each day's last entry", () => {
    expect(
      communityWeightTrend([lb("2026-11-08", 190), lb("2026-12-07", 188), lb("2026-12-07", 187)], "2026-12-07"),
    ).toMatchObject({ change: -3, from: "2026-11-08", to: "2026-12-07" })
  })

  it("converts mixed lb/kg into the latest unit and skips units it can't compare", () => {
    const trend = communityWeightTrend(
      [{ date: "2026-12-01", value: 80, unit: "kg" }, lb("2026-12-07", 174.4)],
      "2026-12-07",
    )
    expect(trend).toMatchObject({ change: -2, unit: "lbs" })
    expect(
      communityWeightTrend([{ date: "2026-12-01", value: 80, unit: "st" }, lb("2026-12-07", 174.4)], "2026-12-07"),
    ).toBeNull()
  })
})

function activity(weights: CommunityWeight[]): CommunityActivity {
  return { training: [], cardio: [], weights, steps: 9000, sleepHours: 7, calories: 2100 }
}

function samplePayload(): CommunityMonth {
  const member = (id: string, previousWeights: CommunityWeight[]) => ({
    id,
    name: id,
    avatarColor: "#3b82f6",
    avatarUrl: null,
    wearable: null,
    previousWeights,
  })
  return {
    members: [
      member("viewer", [lb("2026-11-28", 201.7)]),
      member("private", [lb("2026-11-29", 187.3), lb("2026-11-25", 188.9)]),
      member("public", [lb("2026-11-27", 163.1)]),
    ],
    days: {
      "2026-12-03": {
        viewer: activity([lb("2026-12-03", 200.9)]),
        private: activity([lb("2026-12-03", 186.6)]),
        public: activity([lb("2026-12-03", 162.8)]),
      },
      "2026-12-05": { private: activity([lb("2026-12-05", 185.4)]) },
    },
    records: [],
    standings: {} as CommunityMonth["standings"],
    viewerTimeZone: "UTC",
  }
}

describe("applyCommunityWeightPrivacy", () => {
  const trend = { change: -2.4, unit: "lbs", from: "2026-11-08", to: "2026-12-05", windowDays: 30 }

  it("removes every absolute weight of a private member and adds the trend instead", () => {
    const data = applyCommunityWeightPrivacy(samplePayload(), {
      viewerId: "viewer",
      privateIds: new Set(["private"]),
      trends: new Map([["private", trend]]),
    })
    const member = data.members.find((m) => m.id === "private")!
    expect(member.previousWeights).toEqual([])
    expect(member.weightPrivate).toBe(true)
    expect(member.weightTrend).toEqual(trend)
    expect(data.days["2026-12-03"].private.weights).toEqual([])
    expect(data.days["2026-12-05"].private.weights).toEqual([])
    // Other activity for the private member is untouched.
    expect(data.days["2026-12-03"].private.steps).toBe(9000)

    // None of the private member's weigh-in values appear anywhere in the serialized payload.
    const json = JSON.stringify(data)
    for (const value of [187.3, 188.9, 186.6, 185.4]) expect(json).not.toContain(String(value))
    // Everyone else's weights are still there.
    for (const value of [201.7, 200.9, 163.1, 162.8]) expect(json).toContain(String(value))
  })

  it("shows no weight info at all when the private member has no trend", () => {
    const data = applyCommunityWeightPrivacy(samplePayload(), {
      viewerId: "viewer",
      privateIds: new Set(["private"]),
      trends: new Map([["private", null]]),
    })
    const member = data.members.find((m) => m.id === "private")!
    expect(member.weightTrend).toBeNull()
    expect(member.previousWeights).toEqual([])
    expect(data.days["2026-12-05"].private.weights).toEqual([])
  })

  it("leaves the payload unchanged when nobody has the setting on", () => {
    const data = applyCommunityWeightPrivacy(samplePayload(), {
      viewerId: "viewer",
      privateIds: new Set(),
      trends: new Map(),
    })
    expect(data).toEqual(samplePayload())
  })

  it("leaves the viewer's own weights alone even with their setting on", () => {
    const data = applyCommunityWeightPrivacy(samplePayload(), {
      viewerId: "viewer",
      privateIds: new Set(["viewer"]),
      trends: new Map([["viewer", trend]]),
    })
    expect(data).toEqual(samplePayload())
  })
})
