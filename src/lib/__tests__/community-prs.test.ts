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
  return {
    userId,
    day,
    exercise,
    machine: null,
    basis,
    best: { weight, reps },
    previous: null,
  }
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

  it("matches the names members actually log for each lift", () => {
    const logged: Record<string, string[]> = {
      bench: [
        "Bench Press",
        "Barbell Bench Press",
        "Barbell Bench Press - Medium Grip",
        "Bench Press - Powerlifting",
        "Wide-Grip Barbell Bench Press",
        "Smith Machine Bench Press",
        "Machine Bench Press",
      ],
      squat: ["Squat", "Back Squat", "Barbell Squat", "Barbell Full Squat", "Smith Machine Squat"],
      deadlift: ["Deadlift", "Barbell Deadlift", "Conventional Deadlift", "Sumo Deadlift"],
      ohp: [
        "OHP",
        "Overhead Press",
        "Standing Military Press",
        "Seated Barbell Military Press",
        "Barbell Shoulder Press",
        "Machine Shoulder (Military) Press",
        "Smith Machine Overhead Shoulder Press",
        "Leverage Shoulder Press",
      ],
      tricepExtension: [
        "Triceps Extension",
        "Machine Triceps Extension",
        "Cable Rope Overhead Triceps Extension",
        "Triceps Overhead Extension with Rope",
        "Standing Overhead Barbell Triceps Extension",
        "Cable Lying Triceps Extension",
      ],
      latPulldown: [
        "Pull-Down",
        "Pull Down",
        "Pulldown",
        "Lat Pull-Down",
        "  lat   pulldown ",
        "Wide-Grip Lat Pulldown",
        "Close-Grip Lat Pulldown",
        "Close-Grip Front Lat Pulldown",
        "V-Bar Pulldown",
        "Underhand Cable Pulldowns",
        "Full Range-Of-Motion Lat Pulldown",
      ],
    }
    for (const [lift, names] of Object.entries(logged)) {
      for (const name of names) expect(matchPrLift(name), name).toBe(lift)
    }
  })

  it("leaves out movements that aren't the lift itself", () => {
    for (const name of [
      "Incline Bench Press",
      "Decline Bench Press",
      "Barbell Incline Bench Press - Medium Grip",
      "Close-Grip Barbell Bench Press",
      "Barbell Guillotine Bench Press",
      "Bench Press - With Bands",
      "Dumbbell Bench Press",
      "Reverse Triceps Bench Press",
      "Romanian Deadlift",
      "Trap Bar Deadlift",
      "Stiff-Legged Barbell Deadlift",
      "Deficit Deadlift",
      "Front Barbell Squat",
      "Split Squats",
      "Bulgarian Split Squat",
      "Box Squat",
      "Hack Squat",
      "Goblet Squat",
      "Overhead Squat",
      "Dumbbell Shoulder Press",
      "Arnold Dumbbell Press",
      "Push Press",
      "Lying Dumbbell Tricep Extension",
      "Cable Incline Triceps Extension",
      "Cable One Arm Tricep Extension",
      "Triceps Pushdown",
      "EZ-Bar Skullcrusher",
      "Straight-Arm Pulldown",
      "Rope Straight-Arm Pulldown",
      "Kneeling Unilateral Lat Pulldown",
      "Single-Arm Lat Pulldown",
      "One Arm Lat Pulldown",
      "Wide-Grip Pulldown Behind The Neck",
      "Machine Pullover",
      "Rhomboid Cable Row",
      "Leg Press",
      "Lat",
      "",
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
    expect(prLiftNameKey("Pull-Down")).toBe("pulldown")
    expect(prLiftNameKey("Underhand Cable Pulldowns")).toBe("underhand cable pulldown")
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

  it("puts Carlos's library-named Pull-Down on the board (regression)", () => {
    // The live Back workout as saved: the canonical pulldown logged as the library's
    // "Pull-Down" on a custom machine, plus a close-grip variant swapped in for it.
    const exercises = [
      {
        name: "Close-Grip Lat Pulldown",
        category: "Machine",
        machineId: null,
        machineName: null,
        originalName: "Pull-Down",
        sets: [{ weight: 120, reps: 9, type: "working", completed: true, rir: 1 }],
      },
      {
        name: "Pull-Down",
        category: "Machine",
        machineId: "custom:Cimerian",
        machineName: "Cimerian",
        originalName: "Rhomboid Cable Row",
        sets: [
          { weight: 155, reps: 9, type: "working", completed: true, rir: 1 },
          { weight: 155, reps: 9, type: "working", completed: true, rir: 1 },
          { weight: 175, reps: 5, type: "warmup", completed: true },
        ],
      },
    ]
    const boards = rankPrLifts(
      communityRecords(
        [
          session("carlos", "2026-08-04", "Pull-Down", 125, 10),
          {
            userId: "carlos",
            date: new Date("2026-12-05T12:00:00Z"),
            exercises: JSON.stringify(exercises),
          },
        ],
        "",
      ),
    )
    const pulldown = boards.find((b) => b.id === "latPulldown")!
    expect(
      pulldown.podium.map((e) => [
        e.rank,
        e.userId,
        e.weight,
        e.reps,
        e.day,
        e.exercise,
        e.machine,
      ]),
    ).toEqual([[1, "carlos", 155, 9, "2026-12-05", "Pull-Down", "Cimerian"]])
  })

  it("fills all six boards, top three each, from realistic logged history", () => {
    const sessions = [
      session("carlos", "2026-10-01", "Barbell Bench Press - Medium Grip", 205, 5),
      session("carlos", "2026-10-01", "Smith Machine Squat", 255, 6),
      session("carlos", "2026-10-02", "Barbell Deadlift", 335, 3),
      session("carlos", "2026-10-02", "Seated Barbell Military Press", 115, 6),
      session("carlos", "2026-10-03", "Machine Triceps Extension", 90, 10),
      session("carlos", "2026-10-03", "Pull-Down", 150, 8),
      session("maria", "2026-10-04", "Bench Press", 135, 8),
      session("maria", "2026-10-04", "Barbell Full Squat", 185, 5),
      session("maria", "2026-10-05", "Sumo Deadlift", 275, 4),
      session("maria", "2026-10-05", "Standing Military Press", 85, 5),
      session("maria", "2026-10-06", "Cable Rope Overhead Triceps Extension", 50, 12),
      session("maria", "2026-10-06", "Wide-Grip Lat Pulldown", 110, 10),
      session("jay", "2026-10-07", "Smith Machine Bench Press", 225, 3),
      session("jay", "2026-10-07", "Back Squat", 315, 2),
      session("jay", "2026-10-08", "Deadlift", 405, 1),
      session("jay", "2026-10-08", "OHP", 135, 3),
      session("jay", "2026-10-09", "Triceps Overhead Extension with Rope", 70, 10),
      session("jay", "2026-10-09", "Lat Pull-Down", 170, 6),
      session("sam", "2026-10-10", "Barbell Bench Press", 155, 5),
      session("sam", "2026-10-10", "Barbell Squat", 205, 5),
      session("sam", "2026-10-11", "Conventional Deadlift", 225, 5),
      session("sam", "2026-10-11", "Overhead Press", 95, 5),
      session("sam", "2026-10-12", "Triceps Extension", 40, 12),
      session("sam", "2026-10-12", "Close-Grip Lat Pulldown", 100, 10),
      // Never on the board: different movements and per-hand loads.
      session("sam", "2026-10-13", "Incline Bench Press", 500, 1),
      session("sam", "2026-10-13", "Romanian Deadlift", 600, 1),
      session("sam", "2026-10-13", "Dumbbell Shoulder Press", 300, 1),
      session("sam", "2026-10-13", "Straight-Arm Pulldown", 400, 1),
    ]
    const boards = rankPrLifts(communityRecords(sessions, ""))
    expect(
      Object.fromEntries(boards.map((b) => [b.id, b.podium.map((e) => [e.userId, e.weight])])),
    ).toEqual({
      bench: [
        ["jay", 225],
        ["carlos", 205],
        ["sam", 155],
      ],
      squat: [
        ["jay", 315],
        ["carlos", 255],
        ["sam", 205],
      ],
      deadlift: [
        ["jay", 405],
        ["carlos", 335],
        ["maria", 275],
      ],
      ohp: [
        ["jay", 135],
        ["carlos", 115],
        ["sam", 95],
      ],
      tricepExtension: [
        ["carlos", 90],
        ["jay", 70],
        ["maria", 50],
      ],
      latPulldown: [
        ["jay", 170],
        ["carlos", 150],
        ["maria", 110],
      ],
    })
  })
})
