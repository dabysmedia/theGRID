import { describe, expect, it } from "vitest"
import {
  addDaysYmdSafe,
  assembleProgressSnapshot,
  computeStreaks,
  emptyDayValues,
  heatmapIntensity,
  gradeFromPerformance,
  isGoalHit,
  levelFromXp,
  mondayOnOrBefore,
  rankName,
  scoreDay,
  xpThresholdForLevel,
  type DayValues,
  type ProgressGoals,
  type TrackKey,
} from "@/lib/grid-progress"

const goals: ProgressGoals = {
  calories: { target: 2000, direction: "down" },
  steps: { target: 10000, direction: "up" },
  sleep: { target: 8, direction: "up" },
  water: { target: 32, direction: "up" },
}

const allTracks: TrackKey[] = [
  "calories",
  "steps",
  "sleep",
  "training",
  "cardio",
  "weight",
  "water",
  "habits",
  "journal",
]

function day(partial: Partial<DayValues>): DayValues {
  return { ...emptyDayValues(), ...partial }
}

describe("levelFromXp", () => {
  it("starts unranked at level zero with no XP", () => {
    expect(levelFromXp(0)).toMatchObject({ level: 0, name: "Unranked", xpIntoLevel: 0 })
    expect(xpThresholdForLevel(0)).toBe(0)
  })

  it("crosses into Spark at 90 XP", () => {
    expect(levelFromXp(89).level).toBe(0)
    expect(levelFromXp(90)).toMatchObject({ level: 1, name: "Spark", xpIntoLevel: 0 })
  })

  it("uses a quadratic curve so later levels take longer", () => {
    expect(xpThresholdForLevel(5)).toBe(90 * 25)
    expect(levelFromXp(90 * 25).level).toBe(5)
    expect(rankName(12)).toBe("Prime 12")
  })
})

describe("isGoalHit", () => {
  it("requires a log before a down-goal can complete", () => {
    expect(isGoalHit(0, 2000, "down", false)).toBe(false)
    expect(isGoalHit(1800, 2000, "down", true)).toBe(true)
    expect(isGoalHit(2200, 2000, "down", true)).toBe(false)
  })

  it("completes up-goals at or above target", () => {
    expect(isGoalHit(9999, 10000, "up", true)).toBe(false)
    expect(isGoalHit(10000, 10000, "up", true)).toBe(true)
  })
})

describe("scoreDay", () => {
  it("maps the score bands to grades A, B, C and F (no D or E)", () => {
    expect([100, 95, 85, 84, 72, 71, 58, 57, 40, 39, 20, 19, 0].map(gradeFromPerformance)).toEqual([
      "A",
      "A",
      "A",
      "B",
      "B",
      "C",
      "C",
      "F",
      "F",
      "F",
      "F",
      "F",
      "F",
    ])
  })

  it("awards full XP and a check-in when a meal is logged", () => {
    const scored = scoreDay("2026-09-17", day({ calories: 1600, steps: 4000 }), goals, allTracks)
    expect(scored.checkIn).toBe(true)
    expect(scored.perfect).toBe(false)
    expect(scored.xp).toBeGreaterThan(15)
  })

  it("awards an A for the training, cardio, steps and calorie target example", () => {
    const scored = scoreDay(
      "2026-09-17",
      day({ calories: 1900, steps: 12000, workouts: 1, cardioMinutes: 30 }),
      goals,
      allTracks,
    )
    expect(scored.perfect).toBe(true)
    expect(scored.grade).toBe("A")
  })

  it("caps wearable-only credit and rewards a manual check-in", () => {
    const values = { steps: 12000, sleepHrs: 8, workouts: 1, cardioMinutes: 30 }
    const synced = scoreDay("2026-09-17", day(values), goals, allTracks)
    const manual = scoreDay("2026-09-17", day({ ...values, manualCheckIn: true }), goals, allTracks)
    expect(synced.checkIn).toBe(false)
    expect(synced.grade).toBe("F")
    expect(manual.checkIn).toBe(true)
    expect(manual.xp).toBeGreaterThan(synced.xp)
  })

  it("distinguishes close totals without changing their grade", () => {
    const values = { calories: 1950, workouts: 1, cardioMinutes: 30 }
    const first = scoreDay("2026-09-17", day({ ...values, steps: 12000 }), goals, allTracks)
    const second = scoreDay("2026-09-17", day({ ...values, steps: 11900 }), goals, allTracks)
    expect(first.grade).toBe(second.grade)
    expect(first.performance).toBeGreaterThan(second.performance)
  })
})

describe("computeStreaks", () => {
  it("keeps today's streak alive until the day is missed", () => {
    const scores = [
      scoreDay("2026-09-15", day({ calories: 1800, steps: 11000 }), goals, allTracks),
      scoreDay("2026-09-16", day({ calories: 1700, sleepHrs: 8 }), goals, allTracks),
      scoreDay("2026-09-17", emptyDayValues(), goals, allTracks),
    ]
    const streak = computeStreaks(scores, "2026-09-17", true)
    expect(streak.current).toBe(2)
    expect(streak.atRisk).toBe(true)
    expect(streak.best).toBe(2)
  })

  it("breaks the streak on a historical miss", () => {
    const scores = [
      scoreDay("2026-09-15", day({ calories: 1800, steps: 11000 }), goals, allTracks),
      scoreDay("2026-09-16", emptyDayValues(), goals, allTracks),
      scoreDay("2026-09-17", day({ calories: 1800, steps: 11000 }), goals, allTracks),
    ]
    const streak = computeStreaks(scores, "2026-09-17", false)
    expect(streak.current).toBe(1)
    expect(streak.atRisk).toBe(false)
    expect(streak.best).toBe(1)
  })
})

describe("heatmap + snapshot", () => {
  it("keeps the current goal streak while browsing history and excludes days with unfinished plans", () => {
    const hit = day({ calories: 2000, steps: 10000, sleepHrs: 8 })
    const days = new Map([
      ["2026-11-30", hit],
      ["2026-12-01", hit],
      ["2026-12-02", { ...hit, plannedWorkouts: 1 }],
    ])
    const snap = assembleProgressSnapshot({
      asOf: "2026-11-30",
      currentDay: "2026-12-02",
      isCurrent: false,
      rangeStart: "2026-11-30",
      days,
      goals,
      enabledTracks: allTracks,
    })
    expect(snap.goalStreak).toEqual({ current: 2, best: 2, atRisk: true })
    expect(snap.streak.current).toBe(1)
  })

  it("aligns heatmap weeks to Monday", () => {
    expect(mondayOnOrBefore("2026-09-17")).toBe("2026-09-14")
    expect(addDaysYmdSafe("2026-09-14", 7)).toBe("2026-09-21")
  })

  it("maps XP bands onto 0–4 intensity", () => {
    expect(heatmapIntensity(0, false, false)).toBe(0)
    expect(heatmapIntensity(20, false, false)).toBe(1)
    expect(heatmapIntensity(30, true, false)).toBe(2)
    expect(heatmapIntensity(80, true, false)).toBe(3)
    expect(heatmapIntensity(90, true, true)).toBe(4)
  })

  it("builds a snapshot with milestones and 30-day consistency", () => {
    const days = new Map<string, DayValues>()
    for (let i = 0; i < 10; i++) {
      const date = addDaysYmdSafe("2026-09-08", i)
      days.set(date, day({ calories: 1800, steps: 11000, sleepHrs: 8 }))
    }
    const snap = assembleProgressSnapshot({
      asOf: "2026-09-17",
      isCurrent: true,
      rangeStart: "2026-08-19",
      days,
      goals,
      enabledTracks: allTracks,
    })
    expect(snap.streak.current).toBe(10)
    expect(snap.consistency30).toBeGreaterThan(0)
    expect(snap.today.perfect).toBe(false)
    expect(snap.milestones.find((m) => m.id === "first_spark")?.earned).toBe(true)
    expect(snap.milestones.find((m) => m.id === "streak_7")?.earned).toBe(true)
    expect(snap.heatmap).toHaveLength(16)
    expect(snap.heatmap[0].days).toHaveLength(7)
  })

  it("excludes prior logs from the reset and leaves dates before it ungraded", () => {
    const days = new Map([
      ["2026-11-29", day({ workouts: 1, calories: 2000, steps: 12000, cardioMinutes: 30 })],
    ])
    const snap = assembleProgressSnapshot({
      asOf: "2026-11-29",
      isCurrent: false,
      rangeStart: "2026-11-30",
      days,
      goals,
      enabledTracks: allTracks,
    })
    expect(snap.level.level).toBe(0)
    expect(snap.today.grade).toBeNull()
    expect(snap.streak.current).toBe(0)
  })
})

describe("summarizeTracks goal-based consistency", () => {
  // 2026-11-30 is a Monday; 10 scored days through Wed 2026-12-09.
  const start = "2026-11-30"
  const asOf = "2026-12-09"

  function snapshotFor(values: (i: number) => Partial<DayValues>, workCycle?: { goal: number }) {
    const days = new Map<string, DayValues>()
    for (let i = 0; i < 10; i++) days.set(addDaysYmdSafe(start, i), day(values(i)))
    return assembleProgressSnapshot({
      asOf,
      isCurrent: true,
      rangeStart: start,
      days,
      goals: { ...goals, cardio: { target: 30, direction: "up" } },
      enabledTracks: allTracks,
      workCycle,
    })
  }
  const rate = (snap: ReturnType<typeof snapshotFor>, key: TrackKey) =>
    snap.tracks.find((t) => t.key === key)?.rate30

  it("rates calories by landing within 5% of target, not by logging", () => {
    // Logged every day; on target (±5%) on 4 of 10 days.
    const snap = snapshotFor((i) => ({ calories: i < 4 ? 2080 : 2500 }))
    expect(rate(snap, "calories")).toBe(40)
  })

  it("rates steps, sleep, water and cardio by hitting their targets", () => {
    const snap = snapshotFor((i) => ({
      steps: i < 3 ? 10000 : 6000,
      sleepHrs: i < 5 ? 8 : 6.5,
      waterOz: i < 7 ? 40 : 10,
      cardioMinutes: i < 2 ? 30 : 15,
    }))
    expect(rate(snap, "steps")).toBe(30)
    expect(rate(snap, "sleep")).toBe(50)
    expect(rate(snap, "water")).toBe(70)
    expect(rate(snap, "cardio")).toBe(20)
  })

  it("rates habits by completing every active habit", () => {
    const snap = snapshotFor((i) => ({ habitsTotal: 2, habitsDone: i < 6 ? 2 : 1 }))
    expect(rate(snap, "habits")).toBe(60)
  })

  it("keeps weight and journal tracking-based (no stored goal)", () => {
    const snap = snapshotFor((i) => ({ weight: i < 8 ? 180 : null, journal: i < 1 }))
    expect(rate(snap, "weight")).toBe(80)
    expect(rate(snap, "journal")).toBe(10)
  })

  it("rates training by weeks that met the workout goal per cycle", () => {
    // Week 1 (Nov 30–Dec 6): 2 workouts, goal 3 → miss. Week 2 in progress: 3 already → hit.
    const workoutDays = new Set([0, 2, 7, 8, 9])
    const snap = snapshotFor((i) => ({ workouts: workoutDays.has(i) ? 1 : 0 }), { goal: 3 })
    expect(rate(snap, "training")).toBe(50)
  })

  it("does not count an unfinished, not-yet-met training week as a miss", () => {
    const workoutDays = new Set([0, 1, 2, 7])
    const snap = snapshotFor((i) => ({ workouts: workoutDays.has(i) ? 1 : 0 }), { goal: 3 })
    expect(rate(snap, "training")).toBe(100)
  })
})
