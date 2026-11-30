import { describe, expect, it } from "vitest"
import { communityRecords } from "@/lib/community"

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
