import { describe, expect, it } from "vitest"
import {
  communityRecords,
  gradeFromPoints,
  summarizeGrades,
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
  it("averages graded days and counts A grades in the given month only", () => {
    const summary = summarizeGrades(
      [
        { day: "2026-11-30", grade: "A" },
        { day: "2026-12-01", grade: "A" },
        { day: "2026-12-02", grade: "C" },
        { day: "2026-12-03", grade: "B" },
      ],
      "2026-12",
    )
    expect(summary).toEqual({
      gradedDays: 4,
      averagePoints: 2.25,
      monthGradedDays: 3,
      monthAGrades: 1,
    })
    expect(gradeFromPoints(summary.averagePoints!)).toBe("B")
  })

  it("returns a null average and zero counts when there are no graded days", () => {
    expect(summarizeGrades([], "2026-12")).toEqual({
      gradedDays: 0,
      averagePoints: null,
      monthGradedDays: 0,
      monthAGrades: 0,
    })
  })

  it("scores S above A and counts S days toward the monthly A count", () => {
    const summary = summarizeGrades(
      [
        { day: "2026-12-01", grade: "S" },
        { day: "2026-12-02", grade: "A" },
        { day: "2026-12-03", grade: "B" },
        { day: "2026-12-04", grade: "S" },
      ],
      "2026-12",
    )
    expect(summary.averagePoints).toBe(3.25)
    expect(summary.monthAGrades).toBe(3)
    expect(gradeFromPoints(summary.averagePoints!)).toBe("A")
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
          [{ name: "Run", minutes: 22.5, miles: 2.5 }],
        ),
      ]),
    ).toEqual({ workouts: 1, cardioMinutes: 22.5 })
  })

  it("combines several members and skips missing entries", () => {
    expect(
      trainingTotals([
        undefined,
        day([{ name: "Legs", minutes: 60, planned: false }], []),
        day([], [{ name: "Bike", minutes: 30, miles: null }]),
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
