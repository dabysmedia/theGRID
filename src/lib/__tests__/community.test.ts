import { describe, expect, it } from "vitest"
import {
  communityRecords,
  gradeFromPoints,
  rankByXp,
  rankCrewDay,
  summarizeGrades,
  xpTotals,
  trainingTotals,
  type CommunityActivity,
} from "@/lib/community"

function session(
  userId: string,
  day: string,
  name: string,
  weight: number | null,
  reps: number,
  machineId?: string,
) {
  return {
    userId,
    date: new Date(day + "T12:00:00Z"),
    exercises: JSON.stringify([
      {
        name,
        machineId,
        sets: [
          { weight: 999, reps: 10, type: "warmup", completed: true },
          { weight: 998, reps: 12, completed: false },
          { weight, reps, completed: true },
        ],
      },
    ]),
  }
}

describe("community personal records", () => {
  it("keeps historical baselines separate by athlete and machine and ignores tied sets", () => {
    const marks = communityRecords(
      [
        session("a", "2026-09-12", "Leg Press", 150, 5, "custom:horizontal"),
        session("a", "2026-11-01", "Leg Press", 140, 8, "custom:horizontal"),
        session("b", "2026-11-02", "Leg Press", 100, 5, "custom:horizontal"),
        session("a", "2026-11-03", "Leg Press", 150, 6, "custom:horizontal"),
        session("a", "2026-11-04", "Leg Press", 150, 6, "custom:horizontal"),
        session("a", "2026-11-05", "Leg Press", 80, 8, "custom:vertical"),
        session("a", "2026-11-06", "Leg Press", 140, 10, "custom:horizontal"),
      ],
      "2026-11-01",
    )
    expect(marks.map((r) => [r.userId, r.day, r.best.weight, r.previous?.reps])).toEqual([
      ["a", "2026-11-06", 140, 8],
      ["a", "2026-11-05", 80, undefined],
      ["a", "2026-11-03", 150, 5],
      ["b", "2026-11-02", 100, undefined],
    ])
  })

  it("tracks decreasing assistance and bodyweight reps and accepts legacy set rows", () => {
    const marks = communityRecords(
      [
        session("a", "2026-10-01", "Assisted pull-up", 40, 5),
        session("a", "2026-10-02", "Push-up", null, 8),
        session("a", "2026-11-01", "Assisted pull-up", 50, 5),
        session("a", "2026-11-02", "Assisted pull-up", 30, 5),
        {
          userId: "a",
          date: new Date("2026-11-03"),
          exercises: JSON.stringify([
            { name: "Push-up", setRows: [{ reps: "10", completed: true }] },
          ]),
        },
        { userId: "a", date: new Date("2026-11-04"), exercises: "invalid" },
      ],
      "2026-11-01",
    )
    expect(marks.map((r) => [r.basis, r.best.weight, r.best.reps])).toEqual([
      ["bodyweight", 0, 10],
      ["assisted", 30, 5],
    ])
  })
})

describe("summarizeGrades", () => {
  it("averages graded days on the S 4 / A 3 / B 2 / C 1 / F 0 scale", () => {
    const summary = summarizeGrades(["A", "A", "C", "B"])
    expect(summary).toEqual({ gradedDays: 4, averagePoints: 2.25, aDays: 2, sDays: 0 })
    expect(gradeFromPoints(summary.averagePoints!)).toBe("B")
    expect(summarizeGrades(["S", "A", "B", "C", "F"]).averagePoints).toBe(2)
  })

  it("returns a null average and zero counts when there are no graded days", () => {
    expect(summarizeGrades([])).toEqual({
      gradedDays: 0,
      averagePoints: null,
      aDays: 0,
      sDays: 0,
    })
  })

  it("counts A and S days separately across all time", () => {
    // Days from different months all count: the badges are all-time.
    const summary = summarizeGrades(["S", "A", "B", "S", "A", "A", "F"])
    expect(summary.aDays).toBe(3)
    expect(summary.sDays).toBe(2)
    expect(summary.averagePoints).toBeCloseTo(19 / 7)
  })

  it("only rounds an average up to S when it is nearly all S days", () => {
    expect([4, 3.9, 3.89, 3.5].map(gradeFromPoints)).toEqual(["S", "S", "A", "A"])
  })

  it("maps averages to the nearest letter", () => {
    expect([3, 2.5, 2.49, 1.49, 0.5, 0.49, 0].map(gradeFromPoints)).toEqual([
      "A",
      "A",
      "B",
      "C",
      "C",
      "F",
      "F",
    ])
  })
})

describe("leaderboard XP windows", () => {
  const days = [
    { day: "2026-11-30", xp: 120 },
    { day: "2026-12-01", xp: 80 },
    { day: "2026-12-04", xp: 50 },
  ]

  it("splits XP into the current calendar month and all-time since XP tracking began", () => {
    expect(xpTotals(days, "2026-12")).toEqual({ allTime: 250, month: 130 })
    expect(xpTotals(days, "2026-11")).toEqual({ allTime: 250, month: 120 })
    expect(xpTotals(days, "2027-01")).toEqual({ allTime: 250, month: 0 })
    expect(xpTotals([], "2026-12")).toEqual({ allTime: 0, month: 0 })
  })

  it("ranks the month and all-time windows independently", () => {
    // a banked a big November; b has out-earned a so far in December.
    const a = xpTotals([{ day: "2026-11-30", xp: 500 }, { day: "2026-12-02", xp: 40 }], "2026-12")
    const b = xpTotals([{ day: "2026-12-01", xp: 90 }, { day: "2026-12-03", xp: 60 }], "2026-12")
    const c = xpTotals([{ day: "2026-11-30", xp: 30 }], "2026-12")
    expect(rankByXp({ a: a.allTime, b: b.allTime, c: c.allTime })).toEqual({ a: 1, b: 2, c: 3 })
    // c earned nothing this month, so it is unranked in the month view.
    expect(rankByXp({ a: a.month, b: b.month, c: c.month })).toEqual({ b: 1, a: 2 })
  })

  it("shares a rank on tied XP and skips the next place", () => {
    expect(rankByXp({ a: 100, b: 100, c: 40, d: 0 })).toEqual({ a: 1, b: 1, c: 3 })
  })
})

describe("trainingTotals", () => {
  const day = (
    training: CommunityActivity["training"],
    cardio: CommunityActivity["cardio"],
  ): CommunityActivity => ({
    training,
    cardio,
    weights: [],
    steps: null,
    sleepHours: null,
    calories: null,
  })

  it("counts completed workouts and cardio minutes, ignoring planned sessions", () => {
    expect(
      trainingTotals([
        day(
          [
            { name: "Push", minutes: 50, planned: false },
            { name: "Pull", minutes: null, planned: true },
          ],
          [{ name: "Run", minutes: 22.5, miles: 2.5, avgHeartRate: null }],
        ),
      ]),
    ).toEqual({ workouts: 1, cardioMinutes: 22.5 })
  })

  it("combines several members and skips missing entries", () => {
    expect(
      trainingTotals([
        undefined,
        day([{ name: "Legs", minutes: 60, planned: false }], []),
        day([], [{ name: "Bike", minutes: 30, miles: null, avgHeartRate: 131 }]),
      ]),
    ).toEqual({ workouts: 1, cardioMinutes: 30 })
  })

  it("is empty for a day with only a planned workout", () => {
    expect(trainingTotals([day([{ name: "Push", minutes: null, planned: true }], [])])).toEqual({
      workouts: 0,
      cardioMinutes: 0,
    })
  })
})

describe("rankCrewDay", () => {
  const members = [
    { id: "a", name: "Ana" },
    { id: "b", name: "Ben" },
    { id: "c", name: "Cy" },
    { id: "d", name: "Dee" },
  ]

  it("is empty when nobody has scored activity", () => {
    expect(rankCrewDay(members, new Map())).toEqual([])
    expect(rankCrewDay(members, new Map([["a", { score: 0, grade: "F" as const }]]))).toEqual([])
  })

  it("orders by score, shares ranks on ties, and skips unscored members", () => {
    const scores = new Map([
      ["a", { score: 40, grade: "C" as const }],
      ["b", { score: 95, grade: "S" as const }],
      ["d", { score: 40, grade: "C" as const }],
    ])
    expect(rankCrewDay(members, scores)).toEqual([
      { id: "b", name: "Ben", grade: "S", rank: 1 },
      { id: "a", name: "Ana", grade: "C", rank: 2 },
      { id: "d", name: "Dee", grade: "C", rank: 2 },
    ])
  })
})
