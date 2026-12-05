import { describe, expect, it } from "vitest"
import { communityRecords, type CommunityRecord } from "@/lib/community"
import { matchPrLift, PR_LIFTS, prLiftNameKey, rankPrLifts } from "@/lib/community-prs"

function record(
  userId: string,
  exercise: string,
  weight: number,
  reps = 5,
  day = "2026-11-01",
  basis: CommunityRecord["basis"] = "total",
): CommunityRecord {
  return { userId, day, exercise, machine: null, basis, best: { weight, reps }, previous: null }
}

function session(userId: string, day: string, name: string, weight: number, reps: number) {
  return {
    userId,
    date: new Date(day + "T12:00:00Z"),
    exercises: JSON.stringify([{ name, sets: [{ weight, reps, completed: true }] }]),
  }
}

describe("matchPrLift", () => {
  it("matches each curated lift by its canonical name", () => {
    expect(PR_LIFTS.map((lift) => matchPrLift(lift.label))).toEqual(PR_LIFTS.map((l) => l.id))
  })

  it("matches the library's standard variant of the same movement", () => {
    expect(matchPrLift("Barbell Bench Press")).toBe("bench")
    expect(matchPrLift("Barbell Bench Press - Medium Grip")).toBe("bench")
    expect(matchPrLift("Back Squat")).toBe("squat")
    expect(matchPrLift("Barbell Full Squat")).toBe("squat")
    expect(matchPrLift("Barbell Deadlift")).toBe("deadlift")
    expect(matchPrLift("Standing Military Press")).toBe("ohp")
    expect(matchPrLift("OHP")).toBe("ohp")
    expect(matchPrLift("Triceps Extension")).toBe("tricepExtension")
    expect(matchPrLift("Lat Pull-Down")).toBe("latPulldown")
    expect(matchPrLift("  lat   pulldown ")).toBe("latPulldown")
  })

  it("does not fold in specialty variations", () => {
    for (const name of [
      "Incline Bench Press",
      "Decline Bench Press",
      "Barbell Incline Bench Press - Medium Grip",
      "Close-Grip Barbell Bench Press",
      "Barbell Guillotine Bench Press",
      "Bench Press - With Bands",
      "Dumbbell Bench Press",
      "Smith Machine Bench Press",
      "Romanian Deadlift",
      "Sumo Deadlift",
      "Trap Bar Deadlift",
      "Stiff-Legged Barbell Deadlift",
      "Front Barbell Squat",
      "Split Squats",
      "Bulgarian Split Squat",
      "Box Squat",
      "Hack Squat",
      "Goblet Squat",
      "Seated Barbell Military Press",
      "Dumbbell Shoulder Press",
      "Machine Shoulder (Military) Press",
      "Lying Dumbbell Tricep Extension",
      "Cable Rope Overhead Triceps Extension",
      "Wide-Grip Lat Pulldown",
      "Close-Grip Front Lat Pulldown",
      "Straight-Arm Pulldown",
      "Leg Press",
    ]) {
      expect(matchPrLift(name), name).toBeNull()
    }
  })

  it("normalizes case, punctuation and spelling", () => {
    expect(prLiftNameKey("Barbell Bench Press - Medium Grip")).toBe(
      "barbell bench press medium grip",
    )
    expect(prLiftNameKey("Lat Pull Down")).toBe("lat pulldown")
    expect(prLiftNameKey("TRICEPS Extension")).toBe("tricep extension")
  })
})

describe("rankPrLifts", () => {
  it("returns all six lifts in display order, empty when nobody has a PR", () => {
    const boards = rankPrLifts([])
    expect(boards.map((b) => b.label)).toEqual([
      "Bench Press",
      "Squat",
      "Deadlift",
      "Overhead Press",
      "Tricep Extension",
      "Lat Pulldown",
    ])
    expect(boards.every((b) => b.podium.length === 0)).toBe(true)
  })

  it("keeps each member's heaviest set and shows only the top three, heaviest first", () => {
    const boards = rankPrLifts([
      record("a", "Bench Press", 185),
      record("a", "Barbell Bench Press", 205, 3, "2026-11-10"),
      record("b", "Bench Press", 225),
      record("c", "Bench Press", 135),
      record("d", "Bench Press", 155),
      record("e", "Incline Bench Press", 400),
    ])
    const bench = boards.find((b) => b.id === "bench")!
    expect(bench.podium.map((e) => [e.rank, e.userId, e.weight, e.day])).toEqual([
      [1, "b", 225, "2026-11-01"],
      [2, "a", 205, "2026-11-10"],
      [3, "d", 155, "2026-11-01"],
    ])
    expect(boards.filter((b) => b.id !== "bench").every((b) => b.podium.length === 0)).toBe(true)
  })

  it("breaks weight ties by reps, then earliest date, and shares rank on identical sets", () => {
    const squat = rankPrLifts([
      record("a", "Squat", 315, 3, "2026-11-05"),
      record("b", "Squat", 315, 5, "2026-11-09"),
      record("c", "Back Squat", 315, 3, "2026-11-02"),
    ]).find((b) => b.id === "squat")!
    expect(squat.podium.map((e) => [e.rank, e.userId])).toEqual([
      [1, "b"],
      [2, "c"],
      [2, "a"],
    ])
  })

  it("ignores per-hand, assisted, added and bodyweight loads", () => {
    const boards = rankPrLifts([
      record("a", "Bench Press", 100, 5, "2026-11-01", "per-hand"),
      record("b", "Lat Pulldown", 40, 5, "2026-11-01", "assisted"),
      record("c", "Squat", 0, 20, "2026-11-01", "bodyweight"),
      record("d", "Deadlift", 45, 5, "2026-11-01", "added"),
    ])
    expect(boards.every((b) => b.podium.length === 0)).toBe(true)
  })

  it("ranks from the same marks communityRecords computes, dated when the best was first set", () => {
    const boards = rankPrLifts(
      communityRecords(
        [
          session("a", "2026-09-01", "Deadlift", 315, 5),
          session("a", "2026-10-01", "Deadlift", 365, 2),
          session("a", "2026-10-15", "Deadlift", 365, 2),
          session("a", "2026-11-01", "Deadlift", 335, 6),
          session("b", "2026-10-20", "Romanian Deadlift", 405, 8),
          session("b", "2026-10-21", "Deadlift", 405, 1),
        ],
        "",
      ),
    )
    const deadlift = boards.find((b) => b.id === "deadlift")!
    expect(deadlift.podium.map((e) => [e.rank, e.userId, e.weight, e.reps, e.day])).toEqual([
      [1, "b", 405, 1, "2026-10-21"],
      [2, "a", 365, 2, "2026-10-01"],
    ])
  })
})
