import { describe, expect, it } from "vitest"
import {
  addDaysYmdSafe,
  BASE_MAX_POINTS,
  GRADE_POINT_WEIGHTS,
  assembleProgressSnapshot,
  cardioEffortMultiplier,
  computeStreaks,
  effectiveCardioMinutes,
  emptyDayValues,
  heatmapIntensity,
  gradeFromPerformance,
  isGoalHit,
  isFullComboDay,
  INACTIVE_STEPS_MAX,
  isInactiveDay,
  levelFromXp,
  mondayOnOrBefore,
  rankName,
  resolveGradeMaxHeartRate,
  scoreDay,
  xpThresholdForLevel,
  type DayValues,
  type ProgressGoals,
  type TrackKey,
} from "@/lib/grid-progress"
import type { CalorieGoalMode } from "@/lib/calorie-goal-mode"

// Carlos's setup: a cut.
const goals: ProgressGoals = {
  calories: { target: 2000, mode: "cut" },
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
  it("keeps the A and B bands and grades every other active day C (no D or E)", () => {
    const scores = [100, 95, 85, 84, 72, 71, 58, 57, 40, 20, 1]
    expect(scores.map((s) => gradeFromPerformance(s, false))).toEqual([
      "A",
      "A",
      "A",
      "B",
      "B",
      "C",
      "C",
      "C",
      "C",
      "C",
      "C",
    ])
  })

  it("only grades an inactive day below the B band as F", () => {
    expect([85, 72, 71, 57, 1].map((s) => gradeFromPerformance(s, true))).toEqual([
      "A",
      "B",
      "F",
      "F",
      "F",
    ])
  })

  it("defines an inactive day as under 5000 steps, no cardio and no completed workout", () => {
    expect(INACTIVE_STEPS_MAX).toBe(5000)
    expect(isInactiveDay(day({ steps: 4999 }))).toBe(true)
    expect(isInactiveDay(day({ steps: 4999, plannedWorkouts: 1 }))).toBe(true)
    expect(isInactiveDay(day({ steps: 5000 }))).toBe(false)
    expect(isInactiveDay(day({ steps: 500, cardioMinutes: 10 }))).toBe(false)
    expect(isInactiveDay(day({ steps: 500, workouts: 1 }))).toBe(false)
  })

  it("pins the dead-day line: 4,999 steps with no exercise is F, 5,000 is C", () => {
    const below = scoreDay("2026-09-17", day({ steps: 4999, sleepHrs: 8 }), goals, allTracks)
    const at = scoreDay("2026-09-17", day({ steps: 5000, sleepHrs: 8 }), goals, allTracks)
    expect(below.grade).toBe("F")
    // At the line it is no longer dead: under the B line on points and capped below B
    // without the step goal, so it lands on C.
    expect(at.performance).toBeGreaterThan(0)
    expect(at.performance).toBeLessThan(72)
    expect(at.grade).toBe("C")
  })

  it("never treats a workout or cardio day under 5,000 steps as dead", () => {
    const lifted = scoreDay("2026-09-17", day({ steps: 4999, workouts: 1 }), goals, allTracks)
    const ran = scoreDay("2026-09-17", day({ steps: 4999, cardioMinutes: 10 }), goals, allTracks)
    expect(isInactiveDay(day({ steps: 4999, workouts: 1 }))).toBe(false)
    expect(lifted.grade).toBe("B")
    expect(ran.grade).toBe("C")
  })

  it("grades an active low-scoring day C", () => {
    const scored = scoreDay("2026-09-17", day({ steps: 6000, manualCheckIn: true }), goals, allTracks)
    expect(scored.performance).toBeGreaterThan(0)
    expect(scored.performance).toBeLessThan(58)
    expect(scored.grade).toBe("C")
  })

  it("grades a 4,000-step day with no cardio and no lifting F (was C under the old 3,000 line)", () => {
    const scored = scoreDay("2026-09-17", day({ steps: 4000, manualCheckIn: true }), goals, allTracks)
    expect(scored.grade).toBe("F")
  })

  it("grades a sub-5000-step day with no cardio and no lifting F", () => {
    const scored = scoreDay(
      "2026-09-17",
      day({ calories: 1900, steps: 2500, sleepHrs: 8, plannedWorkouts: 1 }),
      goals,
      allTracks,
    )
    expect(scored.performance).toBeGreaterThan(0)
    expect(scored.grade).toBe("F")
  })

  it("grades a lone completed workout B and a short cardio session C despite low steps", () => {
    const lifted = scoreDay("2026-09-17", day({ steps: 1200, workouts: 1 }), goals, allTracks)
    const ran = scoreDay("2026-09-17", day({ steps: 1200, cardioMinutes: 20 }), goals, allTracks)
    expect(lifted.grade).toBe("B")
    expect(ran.grade).toBe("C")
  })

  it("awards full XP and a check-in when a meal is logged", () => {
    const scored = scoreDay("2026-09-17", day({ calories: 1600, steps: 4000 }), goals, allTracks)
    expect(scored.checkIn).toBe(true)
    expect(scored.perfect).toBe(false)
    expect(scored.xp).toBeGreaterThan(15)
  })

  it("awards an S for the training, cardio, steps and calorie target example", () => {
    const scored = scoreDay(
      "2026-09-17",
      day({ calories: 1900, steps: 12000, workouts: 1, cardioMinutes: 30 }),
      goals,
      allTracks,
    )
    expect(scored.perfect).toBe(true)
    expect(scored.grade).toBe("S")
  })

  it("grades a wearable-only day on what was done, while a manual check-in still earns more XP", () => {
    const values = { steps: 12000, sleepHrs: 8, workouts: 1, cardioMinutes: 30 }
    const synced = scoreDay("2026-09-17", day(values), goals, allTracks)
    const manual = scoreDay("2026-09-17", day({ ...values, manualCheckIn: true }), goals, allTracks)
    expect(synced.checkIn).toBe(false)
    // No logging cap on the grade: trained, did cardio, walked and slept — that's an A.
    expect(synced.grade).toBe("A")
    expect(synced.performance).toBe(manual.performance)
    expect(manual.checkIn).toBe(true)
    expect(manual.xp).toBeGreaterThan(synced.xp)
  })

  const perfectActivity = {
    steps: 12000,
    sleepHrs: 8,
    workouts: 1,
    cardioMinutes: 30,
    waterOz: 32,
    habitsDone: 2,
    habitsTotal: 2,
    journal: true,
  }

  it("reaches a 100 base and an A on a perfect activity day with no food logged", () => {
    const scored = scoreDay("2026-09-17", day(perfectActivity), goals, allTracks)
    expect(scored.performance).toBe(100)
    expect(scored.grade).toBe("A")
    expect(scored.tracks.find((t) => t.key === "calories")?.points).toBe(0)
    // Water, habits and journal count as a check-in, so full XP.
    expect(scored.xp).toBe(100)
  })

  it("adds the food bonus on top of a perfect base, and XP follows the total", () => {
    const scored = scoreDay(
      "2026-09-17",
      day({ ...perfectActivity, calories: 2000 }),
      goals,
      allTracks,
    )
    expect(scored.performance).toBe(110)
    expect(scored.xp).toBe(110)
  })

  it("treats water, habits and journal as small bonuses, not gatekeepers", () => {
    const base = { steps: 9000, sleepHrs: 7, workouts: 1 }
    const bare = scoreDay("2026-09-17", day(base), goals, allTracks)
    const logged = scoreDay(
      "2026-09-17",
      day({ ...base, waterOz: 32, habitsDone: 1, habitsTotal: 1, journal: true }),
      goals,
      allTracks,
    )
    expect(logged.performance - bare.performance).toBeGreaterThan(0)
    expect(logged.performance - bare.performance).toBeLessThanOrEqual(7)
  })

  describe("food scoring", () => {
    const food = (calories: number, g: ProgressGoals = goals) =>
      scoreDay("2026-09-17", day({ calories }), g, allTracks).tracks.find((t) => t.key === "calories")!
        .points

    it("is a bonus of up to +10 for landing on the calorie goal, and 0 when not logged", () => {
      expect(food(0)).toBe(0)
      expect(food(2000)).toBe(10)
    })

    it("gives the full bonus at or under target on a deficit goal", () => {
      expect(food(1900)).toBe(10)
      expect(food(1500)).toBe(10)
      expect(food(900)).toBe(10)
    })

    it("decays the bonus for going over, down to 0 at 25% over", () => {
      expect(food(2200)).toBeCloseTo(6, 5) // 10% over
      expect(food(2500)).toBe(0) // 25% over
      expect(food(3500)).toBe(0)
      expect(food(2100)).toBeGreaterThan(food(2300))
    })

    it("tapers instead of cliffing: a little over keeps most points, a lot over keeps none", () => {
      expect(food(2100)).toBeGreaterThanOrEqual(7) // 100 over keeps most of the 10
      expect(food(2300)).toBeLessThanOrEqual(5) // 300 over is about half or less
      expect(food(2300)).toBeGreaterThan(0)
      expect(food(2500)).toBe(0) // 500+ over earns nothing
      expect(food(2050)).toBeGreaterThan(food(2800))
      // And it reaches the day score: same activity, 2,050 vs 2,800 kcal.
      const activity = { workouts: 1, steps: 6000, sleepHrs: 7 }
      const near = scoreDay("2026-09-17", day({ ...activity, calories: 2050 }), goals, allTracks)
      const far = scoreDay("2026-09-17", day({ ...activity, calories: 2800 }), goals, allTracks)
      expect(near.performance).toBeGreaterThan(far.performance)
    })

    it("tapers the bulk goal the same way below target", () => {
      const bulk: ProgressGoals = { ...goals, calories: { target: 2000, mode: "bulk" } }
      expect(food(2000, bulk)).toBe(10)
      expect(food(1900, bulk)).toBeGreaterThanOrEqual(7)
      expect(food(1700, bulk)).toBeLessThanOrEqual(5)
      expect(food(1500, bulk)).toBe(0)
    })

    it("mirrors the rule for a bulk goal mode", () => {
      const bulk: ProgressGoals = { ...goals, calories: { target: 3000, mode: "bulk" } }
      expect(food(3400, bulk)).toBe(10)
      expect(food(2700, bulk)).toBeCloseTo(6, 5) // 10% under
      expect(food(2000, bulk)).toBe(0)
    })

    const hitFor = (mode: CalorieGoalMode, target = 2000) => (calories: number) =>
      scoreDay(
        "2026-09-17",
        day({ calories }),
        { ...goals, calories: { target, mode } },
        allTracks,
      ).tracks.find((t) => t.key === "calories")!.goalHit

    it("keeps the 5% band as the calorie goal hit on maintenance", () => {
      const hit = hitFor("maintain")
      expect(hit(1950)).toBe(true)
      expect(hit(2080)).toBe(true)
      expect(hit(1500)).toBe(false)
      expect(hit(2200)).toBe(false)
    })

    it("counts at or under target as the calorie goal hit on a cut", () => {
      const hit = hitFor("cut")
      expect(hit(0)).toBe(false)
      expect(hit(900)).toBe(true)
      expect(hit(1500)).toBe(true)
      expect(hit(2000)).toBe(true)
      expect(hit(2001)).toBe(false)
      expect(hit(2080)).toBe(false)
    })

    it("counts at or over target as the calorie goal hit on a bulk", () => {
      const hit = hitFor("bulk", 3000)
      expect(hit(2999)).toBe(false)
      expect(hit(2850)).toBe(false)
      expect(hit(3000)).toBe(true)
      expect(hit(4000)).toBe(true)
    })

    it("on maintenance gives full food credit inside the band and decays on either side", () => {
      const maintain: ProgressGoals = { ...goals, calories: { target: 2000, mode: "maintain" } }
      expect(food(1950, maintain)).toBe(10)
      expect(food(2100, maintain)).toBe(10)
      expect(food(2300, maintain)).toBeCloseTo(6, 5) // 15% over = 10% past the band
      expect(food(1700, maintain)).toBeCloseTo(6, 5) // 15% under = 10% past the band
      expect(food(900, maintain)).toBe(0)
      expect(food(3500, maintain)).toBe(0)
    })
  })

  describe("activity still carries the day", () => {
    const grade = (values: Partial<DayValues>) =>
      scoreDay("2026-09-17", day(values), goals, allTracks)

    it("10k steps + workout + 30 min cardio with no food logged grades A", () => {
      expect(grade({ steps: 10000, workouts: 1, cardioMinutes: 30 }).grade).toBe("A")
    })

    it("10k steps + workout with no food logged and no cardio grades A", () => {
      expect(grade({ steps: 10000, workouts: 1 }).grade).toBe("A")
    })

    it("the food bonus lifts a borderline B day into an A", () => {
      // Workout + 10 min cardio (under the 15-min A floor), 9,500 steps (under the 10k
      // workout line), full sleep: a high B on activity alone.
      const values = { steps: 9500, sleepHrs: 8, workouts: 1, cardioMinutes: 10 }
      const bare = grade(values)
      const fed = grade({ ...values, calories: 1900 })
      expect(bare.grade).toBe("B")
      expect(bare.performance).toBeGreaterThanOrEqual(80)
      expect(fed.performance - bare.performance).toBeCloseTo(10, 5)
      expect(fed.grade).toBe("A")
    })

    it("going well over the calorie goal is no bonus and no penalty", () => {
      const bare = grade({ steps: 9000, workouts: 1 })
      const over = grade({ steps: 9000, workouts: 1, calories: 3500 })
      expect(over.performance).toBe(bare.performance)
      expect(over.grade).toBe("B")
    })
  })

  describe("Carlos's hand-scored Community days (Fri 2026-12-04)", () => {
    const defaultGoals: ProgressGoals = {
      ...goals,
      cardio: { target: 30, direction: "up" },
    }
    const grade = (values: Partial<DayValues>) =>
      scoreDay("2026-12-04", day(values), defaultGoals, allTracks)

    it("Joshua: strength workout, 48 min cardio, 7,899 steps, 5.9 hr sleep, no food → A", () => {
      const values = { workouts: 1, cardioMinutes: 48, steps: 7899, sleepHrs: 5.9 }
      expect(grade(values).grade).toBe("A")
      expect(grade({ ...values, manualCheckIn: true }).grade).toBe("A")
    })

    it("Rachel: 13 min rowing (a cardio entry, not a workout), 10,598 steps, 5.6 hr sleep → B", () => {
      // Rowing is stored as a CardioEntry (Google Health ROWING / Garmin / manual cardio),
      // so it lands in cardioMinutes with workouts at 0.
      const values = { cardioMinutes: 13, steps: 10598, sleepHrs: 5.6 }
      expect(grade(values).grade).toBe("B")
      expect(grade({ ...values, manualCheckIn: true }).grade).toBe("B")
    })

    it("Carlos: 8,378 steps, 7.4 hr sleep, 900 of 2,000 kcal, no training → C", () => {
      expect(grade({ steps: 8378, sleepHrs: 7.4, calories: 900 }).grade).toBe("C")
    })

    it("Marcel: 2,366 steps, 5.7 hr sleep, no training → F", () => {
      expect(grade({ steps: 2366, sleepHrs: 5.7 }).grade).toBe("F")
    })
  })

  describe("Carlos's hand-scored Community days (Tue 2026-12-01 and Wed 2026-12-02)", () => {
    const defaultGoals: ProgressGoals = {
      ...goals,
      cardio: { target: 30, direction: "up" },
    }
    const grade = (date: string, values: Partial<DayValues>) =>
      scoreDay(date, day(values), defaultGoals, allTracks).grade

    it("Carlos Dec 2: legs workout, 34 min bike, 3,552 steps, 7.8 hr sleep, 2,040 kcal → A", () => {
      expect(
        grade("2026-12-02", {
          workouts: 1,
          cardioMinutes: 34,
          steps: 3552,
          sleepHrs: 7.8,
          calories: 2040,
        }),
      ).toBe("A")
    })

    it("Marcel Dec 2: 38 min bike, 3,317 steps, 6.7 hr sleep, 1,500 kcal → B", () => {
      expect(
        grade("2026-12-02", { cardioMinutes: 38, steps: 3317, sleepHrs: 6.7, calories: 1500 }),
      ).toBe("B")
    })

    it("Rachel Dec 2: upper body workout, 3,335 steps, no sleep or food → B", () => {
      expect(grade("2026-12-02", { workouts: 1, steps: 3335 })).toBe("B")
    })

    it("Joshua Dec 2: 1,381 steps, 4.7 hr sleep → F", () => {
      expect(grade("2026-12-02", { steps: 1381, sleepHrs: 4.7 })).toBe("F")
    })

    it("Marcel Dec 1: 36 min bike, 2,064 steps, 8.3 hr sleep, 1,309 kcal → B", () => {
      expect(
        grade("2026-12-01", { cardioMinutes: 36, steps: 2064, sleepHrs: 8.3, calories: 1309 }),
      ).toBe("B")
    })

    it("Carlos Dec 1: 8,094 steps, 8.6 hr sleep, 1,985 kcal, no workout or cardio → C", () => {
      expect(grade("2026-12-01", { steps: 8094, sleepHrs: 8.6, calories: 1985 })).toBe("C")
    })

    it("Joshua Dec 1: 1,906 steps, 2.4 hr sleep → F", () => {
      expect(grade("2026-12-01", { steps: 1906, sleepHrs: 2.4 })).toBe("F")
    })
  })

  describe("Carlos's rubric", () => {
    const defaultGoals: ProgressGoals = {
      ...goals,
      cardio: { target: 30, direction: "up" },
    }
    const score = (values: Partial<DayValues>) =>
      scoreDay("2026-12-03", day(values), defaultGoals, allTracks)

    it("steps at goal lifts a no-exercise day to B, but a perfect steps-only day stays B", () => {
      // Case 8: 10,500 steps, 8 hr sleep, food on goal, no workout, no cardio.
      expect(score({ steps: 10500, sleepHrs: 8, calories: 1900 }).grade).toBe("B")
      const maxed = score({
        steps: 30000,
        sleepHrs: 9,
        calories: 1900,
        waterOz: 64,
        habitsDone: 3,
        habitsTotal: 3,
        journal: true,
      })
      expect(maxed.grade).toBe("B")
      expect(maxed.performance).toBeLessThan(85)
    })

    it("keeps a no-exercise day under the steps goal at C however good sleep and food are", () => {
      const scored = score({
        steps: 9999,
        sleepHrs: 9,
        calories: 1900,
        waterOz: 64,
        habitsDone: 3,
        habitsTotal: 3,
        journal: true,
      })
      expect(scored.grade).toBe("C")
      expect(scored.performance).toBeLessThan(72)
    })

    it("a 30+ min cardio session without a workout is a B even with low steps", () => {
      expect(score({ cardioMinutes: 30, steps: 500 }).grade).toBe("B")
      expect(score({ cardioMinutes: 29, steps: 500 }).grade).toBe("C")
    })

    it("a workout plus a real cardio session is an A even with low steps", () => {
      expect(score({ workouts: 1, cardioMinutes: 30, steps: 500 }).grade).toBe("A")
    })

    it("a workout plus 15 min of cardio floors at A; 14 min does not", () => {
      const at15 = score({ workouts: 1, cardioMinutes: 15, steps: 500 })
      const at14 = score({ workouts: 1, cardioMinutes: 14, steps: 500 })
      expect(at15.grade).toBe("A")
      expect(at15.performance).toBeGreaterThanOrEqual(85)
      expect(at14.grade).toBe("B")
      expect(at14.performance).toBeLessThan(85)
    })

    it("60 min of cardio without a workout floors at A; 59 min does not", () => {
      const at60 = score({ cardioMinutes: 60, steps: 500 })
      const at59 = score({ cardioMinutes: 59, steps: 500 })
      expect(at60.grade).toBe("A")
      expect(at60.performance).toBeGreaterThanOrEqual(85)
      expect(at59.grade).toBe("B")
      expect(at59.performance).toBeLessThan(85)
    })

    it("steps at goal plus 30 min of cardio without a workout floors at A", () => {
      const atGoal = score({ cardioMinutes: 30, steps: 10000 })
      expect(atGoal.grade).toBe("A")
      expect(atGoal.performance).toBeGreaterThanOrEqual(85)
      expect(score({ cardioMinutes: 30, steps: 15000 }).grade).toBe("A")
    })

    it("steps at goal plus 29 min of cardio without a workout does not floor at A", () => {
      const at29 = score({ cardioMinutes: 29, steps: 10000 })
      expect(at29.grade).toBe("B")
      expect(at29.performance).toBeLessThan(85)
    })

    it("steps under goal plus 30 min of cardio without a workout does not floor at A", () => {
      const underGoal = score({ cardioMinutes: 30, steps: 9999 })
      expect(underGoal.grade).toBe("B")
      expect(underGoal.performance).toBeLessThan(85)
    })

    it("a workout plus 10,000 steps floors at A with no cardio; 9,999 steps does not", () => {
      const at10k = score({ workouts: 1, steps: 10000 })
      const under = score({ workouts: 1, steps: 9999 })
      expect(at10k.grade).toBe("A")
      expect(at10k.performance).toBeGreaterThanOrEqual(85)
      expect(under.grade).toBe("B")
      expect(under.performance).toBeLessThan(85)
    })

    it("the 10k workout line is absolute steps, not the member's steps goal", () => {
      const withGoal = (target: number): ProgressGoals => ({
        ...defaultGoals,
        steps: { target, direction: "up" },
      })
      const grade = (values: Partial<DayValues>, target: number) =>
        scoreDay("2026-12-03", day(values), withGoal(target), allTracks).grade
      // A low custom goal can't unlock it: 8,000 steps beats a 6k goal but stays a B.
      expect(grade({ workouts: 1, steps: 8000 }, 6000)).toBe("B")
      // A high goal doesn't block it: 10,000 steps under a 15k goal is still an A.
      expect(grade({ workouts: 1, steps: 10000 }, 15000)).toBe("A")
    })

    it("10k steps needs a completed workout: steps alone or a planned workout stays under A", () => {
      expect(score({ steps: 12000 }).grade).toBe("B")
      expect(score({ steps: 12000, plannedWorkouts: 1 }).grade).toBe("B")
    })

    it("workout + 10k steps never makes an S without a real cardio session", () => {
      const noCardio = { workouts: 1, steps: 12000, calories: 1900 }
      expect(score(noCardio).grade).toBe("A")
      expect(isFullComboDay(day(noCardio), defaultGoals)).toBe(false)
      expect(score({ ...noCardio, cardioMinutes: 29 }).grade).toBe("A")
      expect(score({ ...noCardio, cardioMinutes: 30 }).grade).toBe("S")
    })

    it("keeps the S food leg strict: one calorie over a cut target is an A, not an S", () => {
      const combo = { workouts: 1, cardioMinutes: 35, steps: 10500 }
      expect(score({ ...combo, calories: 2000 }).grade).toBe("S")
      expect(score({ ...combo, calories: 2001 }).grade).toBe("A")
    })

    it("the step-goal A floor uses raw cardio minutes, not HR-weighted ones", () => {
      const hrGoals: ProgressGoals = { ...defaultGoals, maxHeartRate: 190 }
      // An easy 30-min session (low HR) still counts as 30 raw minutes for the floor.
      const easy = scoreDay(
        "2026-12-03",
        day({
          cardioMinutes: 30,
          steps: 10000,
          cardioSessions: [{ minutes: 30, avgHeartRate: 95 }],
        }),
        hrGoals,
        allTracks,
      )
      expect(easy.grade).toBe("A")
    })

    it("lifted days still rank by what else they did", () => {
      const bare = score({ workouts: 1, steps: 2000 })
      const fuller = score({ workouts: 1, steps: 6000, sleepHrs: 8 })
      expect(bare.grade).toBe("B")
      expect(fuller.grade).toBe("B")
      expect(fuller.performance).toBeGreaterThan(bare.performance)
    })

    it("grades the full combo S: workout, real cardio, steps goal and food on goal", () => {
      const combo = { workouts: 1, cardioMinutes: 35, steps: 10500, calories: 1900 }
      expect(score(combo).grade).toBe("S")
      expect(isFullComboDay(day(combo), defaultGoals)).toBe(true)
    })

    it("grades the combo minus food A, and minus any other part by points", () => {
      expect(score({ workouts: 1, cardioMinutes: 35, steps: 10500 }).grade).toBe("A")
      // Food logged but over the goal on a cut.
      expect(score({ workouts: 1, cardioMinutes: 35, steps: 10500, calories: 2400 }).grade).toBe(
        "A",
      )
      expect(score({ workouts: 1, cardioMinutes: 35, steps: 9999, calories: 1900 }).grade).toBe(
        "A",
      )
      expect(score({ workouts: 1, cardioMinutes: 29, steps: 10500, calories: 1900 }).grade).toBe(
        "A",
      )
      // Minus the workout: the step goal + 30 min cardio floor still holds it at A.
      expect(score({ cardioMinutes: 35, steps: 10500, calories: 1900 }).grade).toBe("A")
      expect(score({ cardioMinutes: 29, steps: 10500, calories: 1900 }).grade).toBe("B")
    })

    it("judges the S food leg by the calorie goal mode", () => {
      const bulk: ProgressGoals = { ...defaultGoals, calories: { target: 3000, mode: "bulk" } }
      const combo = { workouts: 1, cardioMinutes: 35, steps: 10500 }
      expect(scoreDay("2026-12-03", day({ ...combo, calories: 3200 }), bulk, allTracks).grade).toBe(
        "S",
      )
      expect(scoreDay("2026-12-03", day({ ...combo, calories: 2500 }), bulk, allTracks).grade).toBe(
        "A",
      )
    })
  })

  describe("HR-weighted cardio points", () => {
    // Max HR 200: 180 bpm = 90%, 110 bpm = 55% (zone 1).
    const hrGoals: ProgressGoals = {
      ...goals,
      cardio: { target: 30, direction: "up" },
      maxHeartRate: 200,
    }
    const cardioPoints = (values: Partial<DayValues>, g: ProgressGoals = hrGoals) =>
      scoreDay("2026-12-05", day(values), g, allTracks).tracks.find((t) => t.key === "cardio")!
        .points
    const session = (minutes: number, avgHeartRate: number | null) => ({
      cardioMinutes: minutes,
      cardioSessions: [{ minutes, avgHeartRate }],
    })

    it("maps average HR as a percent of max HR to the effort multiplier", () => {
      expect(cardioEffortMultiplier(119, 200)).toBe(0.5) // 59.5%
      expect(cardioEffortMultiplier(120, 200)).toBe(0.75) // 60%
      expect(cardioEffortMultiplier(140, 200)).toBe(1) // 70%
      expect(cardioEffortMultiplier(160, 200)).toBe(1.25) // 80%
      expect(cardioEffortMultiplier(179, 200)).toBe(1.25) // 89.5%
      expect(cardioEffortMultiplier(180, 200)).toBe(1.5) // 90%
      expect(cardioEffortMultiplier(null, 200)).toBe(1)
      expect(cardioEffortMultiplier(150, null)).toBe(1)
    })

    it("20 min at 90% of max HR earns the same cardio share as 30 raw minutes", () => {
      expect(cardioPoints(session(20, 180))).toBe(cardioPoints({ cardioMinutes: 30 }))
      expect(cardioPoints(session(20, 180))).toBeGreaterThan(cardioPoints({ cardioMinutes: 20 }))
    })

    it("60 min of zone 1 earns the same cardio share as 30 raw minutes", () => {
      // Capped at the 30-min target either way, so compare effective minutes too.
      expect(cardioPoints(session(60, 110))).toBe(cardioPoints({ cardioMinutes: 30 }))
      expect(effectiveCardioMinutes(session(60, 110), 200)).toBe(30)
      expect(cardioPoints(session(40, 110))).toBe(cardioPoints({ cardioMinutes: 20 }))
    })

    it("counts a session with no average HR at its raw value", () => {
      expect(cardioPoints(session(20, null))).toBe(cardioPoints({ cardioMinutes: 20 }))
      expect(effectiveCardioMinutes(session(20, null), 200)).toBe(20)
    })

    it("does no weighting without a known max HR", () => {
      const noMax: ProgressGoals = { ...hrGoals, maxHeartRate: null }
      expect(cardioPoints(session(20, 180), noMax)).toBe(cardioPoints({ cardioMinutes: 20 }, noMax))
    })

    it("sums sessions and counts raw minutes with no session (e.g. runs) at 1.0", () => {
      const values = {
        cardioMinutes: 45,
        cardioSessions: [
          { minutes: 10, avgHeartRate: 180 }, // 15 effective
          { minutes: 20, avgHeartRate: 110 }, // 10 effective
        ],
      }
      // + 15 uncovered run minutes = 40.
      expect(effectiveCardioMinutes(values, 200)).toBe(40)
    })

    it("keeps floors, S, and displayed minutes on raw minutes", () => {
      // 10 raw min at 95% max HR is 15 effective, but the A floor needs 15 raw minutes.
      const hard = scoreDay(
        "2026-12-05",
        day({ workouts: 1, steps: 500, ...session(10, 190) }),
        hrGoals,
        allTracks,
      )
      expect(hard.grade).toBe("B")
      expect(hard.tracks.find((t) => t.key === "cardio")?.value).toBe(10)
      // 20 raw min at 90% max HR is 30 effective, but S needs 30 raw minutes.
      const combo = { workouts: 1, steps: 10500, calories: 1900, ...session(20, 180) }
      expect(isFullComboDay(day(combo), hrGoals)).toBe(false)
      expect(scoreDay("2026-12-05", day(combo), hrGoals, allTracks).grade).toBe("A")
      // 40 raw min of zone 1 is 20 effective, but still the 30-min cardio-only B floor.
      expect(scoreDay("2026-12-05", day({ steps: 500, ...session(40, 110) }), hrGoals, allTracks).grade).toBe("B")
    })

    it("resolves max HR from a stored value, else 220 minus age, else none", () => {
      expect(resolveGradeMaxHeartRate({ storedMaxHeartRate: 191, birthDate: "1990-01-01", date: "2026-12-05" })).toBe(191)
      expect(resolveGradeMaxHeartRate({ birthDate: "1990-06-15", date: "2026-12-05" })).toBe(184)
      expect(resolveGradeMaxHeartRate({ birthDate: "1990-12-06", date: "2026-12-05" })).toBe(185)
      expect(resolveGradeMaxHeartRate({ birthDate: null, date: "2026-12-05" })).toBeNull()
    })
  })

  it("distinguishes close totals without changing their grade", () => {
    // Kept under the 100 cap so the extra 100 steps still register.
    const values = { calories: 1950, workouts: 1, sleepHrs: 6 }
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
  it("keeps the current goal streak while browsing history; a leftover planned workout does not break it", () => {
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
    expect(snap.goalStreak).toEqual({ current: 3, best: 3, atRisk: false })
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

  function snapshotFor(
    values: (i: number) => Partial<DayValues>,
    workCycle?: { goal: number },
    calorieMode: CalorieGoalMode = "cut",
  ) {
    const days = new Map<string, DayValues>()
    for (let i = 0; i < 10; i++) days.set(addDaysYmdSafe(start, i), day(values(i)))
    return assembleProgressSnapshot({
      asOf,
      isCurrent: true,
      rangeStart: start,
      days,
      goals: {
        ...goals,
        calories: { ...goals.calories, mode: calorieMode },
        cardio: { target: 30, direction: "up" },
      },
      enabledTracks: allTracks,
      workCycle,
    })
  }
  const rate = (snap: ReturnType<typeof snapshotFor>, key: TrackKey) =>
    snap.tracks.find((t) => t.key === key)?.rate30

  it("rates calories on maintenance by landing within 5% of target, not by logging", () => {
    // Logged every day; on target (±5%) on 4 of 10 days.
    const snap = snapshotFor((i) => ({ calories: i < 4 ? 2080 : 2500 }), undefined, "maintain")
    expect(rate(snap, "calories")).toBe(40)
  })

  it("rates calories on a cut by days at or under target", () => {
    // 1500 and 2000 are hits on a cut; 2080 (4% over) and 2500 are misses.
    const snap = snapshotFor((i) => ({ calories: [1500, 2000, 1800, 2080, 2500][i % 5] }))
    expect(rate(snap, "calories")).toBe(60)
  })

  it("rates calories on a bulk by days at or over target", () => {
    const snap = snapshotFor((i) => ({ calories: i < 7 ? 2100 : 1950 }), undefined, "bulk")
    expect(rate(snap, "calories")).toBe(70)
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

describe("GRADE_POINT_WEIGHTS (community grade explainer)", () => {
  it("shows the v3 split and sums to the base max", () => {
    expect(GRADE_POINT_WEIGHTS).toEqual({
      workout: 40,
      cardio: 25,
      steps: 22,
      sleep: 8,
      water: 2,
      habits: 2,
      journal: 1,
    })
    const total = Object.values(GRADE_POINT_WEIGHTS).reduce((sum, n) => sum + n, 0)
    expect(total).toBe(BASE_MAX_POINTS)
  })
})

describe("planned-but-unstarted workouts (audit E4)", () => {
  const base = { calories: 2000, steps: 10000, sleepHrs: 8, workouts: 1 }

  it("does not dilute training points: the target counts completed workouts only", () => {
    const done = scoreDay("2026-12-08", day(base), goals, allTracks)
    const leftover = scoreDay("2026-12-08", day({ ...base, plannedWorkouts: 1 }), goals, allTracks)
    const training = (s: typeof done) => s.tracks.find((t) => t.key === "training")
    expect(training(leftover)?.points).toBe(training(done)?.points)
    expect(training(leftover)?.goalHit).toBe(true)
    expect(leftover.performance).toBe(done.performance)
    expect(leftover.grade).toBe(done.grade)
  })

  it("does not block metDailyGoals", () => {
    const hit = { calories: 2000, steps: 10000, sleepHrs: 8 }
    expect(scoreDay("2026-12-08", day({ ...hit, plannedWorkouts: 2 }), goals, allTracks).metDailyGoals).toBe(true)
    expect(scoreDay("2026-12-08", day({ ...hit, steps: 4000, plannedWorkouts: 1 }), goals, allTracks).metDailyGoals).toBe(false)
  })
})

describe("30-day consistency denominator (audit W5)", () => {
  const checkIn = day({ manualCheckIn: true, steps: 10000 })

  function daysFrom(from: string, to: string, value: DayValues = checkIn) {
    const days = new Map<string, DayValues>()
    for (let d = from; d <= to; d = addDaysYmdSafe(d, 1)) days.set(d, value)
    return days
  }

  function snap(input: { asOf: string; rangeStart: string; memberStart?: string; days: Map<string, DayValues> }) {
    return assembleProgressSnapshot({ ...input, isCurrent: true, goals, enabledTracks: allTracks })
  }

  const milestone = (s: ReturnType<typeof snap>) => s.milestones.find((m) => m.id === "consistency_80")
  const stepsRate = (s: ReturnType<typeof snap>) => s.tracks.find((t) => t.key === "steps")?.rate30

  it("does not count days before the member joined as misses", () => {
    // Community starts Nov 30; the member joins Dec 5 and checks in every day through Dec 9.
    const s = snap({
      asOf: "2026-12-09",
      rangeStart: "2026-11-30",
      memberStart: "2026-12-05",
      days: daysFrom("2026-12-05", "2026-12-09"),
    })
    expect(s.consistency30).toBe(100)
    expect(stepsRate(s)).toBe(100)
  })

  it("uses the full 30-day window for a member who joined before it", () => {
    const s = snap({
      asOf: "2026-12-30",
      rangeStart: "2026-11-30",
      memberStart: "2026-11-01",
      days: daysFrom("2026-12-16", "2026-12-30"),
    })
    // 15 check-ins over the 30 days Dec 1–Dec 30.
    expect(s.consistency30).toBe(50)
    expect(stepsRate(s)).toBe(50)
  })

  it("falls back to the community start when no member start is given", () => {
    const s = snap({ asOf: "2026-12-09", rangeStart: "2026-11-30", days: daysFrom("2026-12-05", "2026-12-09") })
    expect(s.consistency30).toBe(50)
  })

  it("does not unlock the 80% milestone on day one", () => {
    const s = snap({ asOf: "2026-11-30", rangeStart: "2026-11-30", days: daysFrom("2026-11-30", "2026-11-30") })
    expect(s.consistency30).toBe(100)
    expect(milestone(s)?.earned).toBe(false)
    expect(milestone(s)?.progress).toBeLessThan(1)
  })

  it("needs at least 7 days in the denominator before the 80% milestone unlocks", () => {
    const six = snap({
      asOf: "2026-12-10",
      rangeStart: "2026-11-30",
      memberStart: "2026-12-05",
      days: daysFrom("2026-12-05", "2026-12-10"),
    })
    expect(six.consistency30).toBe(100)
    expect(milestone(six)?.earned).toBe(false)

    const seven = snap({
      asOf: "2026-12-11",
      rangeStart: "2026-11-30",
      memberStart: "2026-12-05",
      days: daysFrom("2026-12-05", "2026-12-11"),
    })
    expect(seven.consistency30).toBe(100)
    expect(milestone(seven)?.earned).toBe(true)
    expect(milestone(seven)?.progress).toBe(1)
  })
})
