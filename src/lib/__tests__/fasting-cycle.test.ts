import { describe, expect, it } from "vitest"

import {
  advanceSchedule,
  CATCH_UP_LIMIT_MS,
  clampFastHours,
  fastingDays,
  fastingStreak,
  fastingSummary,
  fastingView,
  fastTimesProblem,
  formatCountdown,
  formatSpan,
  HOUR_MS,
  lastDays,
  latestClockTime,
  localDayKey,
  nearestClockTime,
  nextTurnAt,
  ratioLabel,
  withSchedule,
  type FastRecord,
} from "@/lib/fasting-cycle"

/** Local time, so the day helpers line up wherever the tests run. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const fast = (startedAt: number, endedAt: number | null, extra: Partial<FastRecord> = {}): FastRecord => ({
  id: `f-${startedAt}`,
  startedAt,
  endedAt,
  goalHours: 16,
  extended: false,
  ...extra,
})
const running = { fastHours: 16, running: true }

describe("the plan", () => {
  it("keeps fast hours whole and between 10 and 23", () => {
    expect(clampFastHours(16)).toBe(16)
    expect(clampFastHours(18.4)).toBe(18)
    expect(clampFastHours(4)).toBe(10)
    expect(clampFastHours(30)).toBe(23)
    expect(clampFastHours("20")).toBe(20)
    expect(clampFastHours("nope")).toBe(16)
    expect(ratioLabel(16)).toBe("16:8")
    expect(ratioLabel(23)).toBe("23:1")
  })
})

describe("the schedule", () => {
  it("leaves a fast short of its goal alone", () => {
    const latest = fast(at(14, 20), null)
    expect(advanceSchedule(running, latest, at(15, 11))).toEqual({ closeLatestAt: null, created: [], lapsed: false })
  })

  it("closes a fast at its goal, then starts the next as the eating window closes", () => {
    const latest = fast(at(14, 20), null)
    // Noon: the goal. 16:8 → the window runs to 8pm.
    expect(advanceSchedule(running, latest, at(15, 13))).toEqual({ closeLatestAt: at(15, 12), created: [], lapsed: false })
    expect(advanceSchedule(running, latest, at(15, 21))).toEqual({
      closeLatestAt: at(15, 12),
      created: [{ startedAt: at(15, 20), endedAt: null, goalHours: 16 }],
      lapsed: false,
    })
  })

  it("catches up over days away, closing each fast it starts", () => {
    const latest = fast(at(14, 20), null)
    const advance = advanceSchedule(running, latest, at(17, 13))
    expect(advance.closeLatestAt).toBe(at(15, 12))
    expect(advance.created).toEqual([
      { startedAt: at(15, 20), endedAt: at(16, 12), goalHours: 16 },
      { startedAt: at(16, 20), endedAt: at(17, 12), goalHours: 16 },
    ])
  })

  it("starts nothing once stopped, and lets a kept-going fast run", () => {
    const stopped = { fastHours: 16, running: false }
    expect(advanceSchedule(stopped, fast(at(14, 20), at(15, 12)), at(16, 9)).created).toEqual([])
    const kept = fast(at(14, 20), null, { extended: true })
    expect(advanceSchedule(running, kept, at(15, 22))).toEqual({ closeLatestAt: null, created: [], lapsed: false })
  })

  it("uses the plan's ratio for the window and the next goal", () => {
    const lean = { fastHours: 18, running: true }
    // Ended at noon by hand; 18:6 → the window closes at 6pm.
    const advance = advanceSchedule(lean, fast(at(14, 20), at(15, 12)), at(15, 19))
    expect(advance.created).toEqual([{ startedAt: at(15, 18), endedAt: null, goalHours: 18 }])
  })

  it("stops after a week nobody followed", () => {
    const advance = advanceSchedule(running, fast(at(1, 20), at(2, 12)), at(2, 20) + CATCH_UP_LIMIT_MS + HOUR_MS)
    expect(advance.lapsed).toBe(true)
    expect(advance.created).toEqual([])
    const view = fastingView(running, [fast(at(1, 20), at(2, 12))], at(2, 20) + CATCH_UP_LIMIT_MS + HOUR_MS)
    expect(view.phase).toBe("idle")
    expect(view.plan.running).toBe(false)
  })

  it("adds the schedule's fasts for the app between loads", () => {
    const state = withSchedule(running, [fast(at(14, 20), null)], at(15, 21))
    expect(state.advanced).toBe(true)
    expect(state.fasts).toEqual([
      fast(at(14, 20), at(15, 12)),
      { id: `auto-${at(15, 20)}`, startedAt: at(15, 20), endedAt: null, goalHours: 16, extended: false },
    ])
  })
})

describe("the view", () => {
  it("counts down a fast to its goal", () => {
    const view = fastingView(running, [fast(at(14, 20), null)], at(15, 8))
    expect(view.phase).toBe("fasting")
    if (view.phase !== "fasting") return
    expect(view.goalAt).toBe(at(15, 12))
    expect(view.remainingMs).toBe(4 * HOUR_MS)
    expect(view.progress).toBe(0.75)
    expect(view.pastGoal).toBe(false)
    expect(nextTurnAt(view)).toBe(at(15, 12))
  })

  it("opens the eating window at the goal and counts it down", () => {
    const view = fastingView(running, [fast(at(14, 20), null)], at(15, 14))
    expect(view.phase).toBe("eating")
    if (view.phase !== "eating") return
    expect(view.openedAt).toBe(at(15, 12))
    expect(view.closesAt).toBe(at(15, 20))
    expect(view.remainingMs).toBe(6 * HOUR_MS)
    expect(view.progress).toBe(0.25)
    expect(view.atGoal).toBe(true)
    expect(nextTurnAt(view)).toBe(at(15, 20))
  })

  it("knows a fast broken early from one that ran its course", () => {
    const view = fastingView(running, [fast(at(14, 20), at(15, 9))], at(15, 10))
    expect(view.phase === "eating" && view.atGoal).toBe(false)
    expect(view.phase === "eating" && view.closesAt).toBe(at(15, 17))
  })

  it("keeps counting a kept-going fast past its goal", () => {
    const view = fastingView(running, [fast(at(14, 20), null, { extended: true })], at(15, 14))
    expect(view.phase).toBe("fasting")
    if (view.phase !== "fasting") return
    expect(view.pastGoal).toBe(true)
    expect(view.remainingMs).toBe(-2 * HOUR_MS)
    expect(nextTurnAt(view)).toBeNull()
  })

  it("is idle with no fasts, or once stopped", () => {
    expect(fastingView(running, [], at(15, 8)).phase).toBe("idle")
    const stopped = fastingView({ fastHours: 16, running: false }, [fast(at(14, 20), at(15, 12))], at(15, 13))
    expect(stopped.phase).toBe("idle")
    expect(stopped.phase === "idle" && stopped.last?.endedAt).toBe(at(15, 12))
  })
})

describe("times a person sets", () => {
  const now = at(15, 8)
  it("accepts a start after the last fast ended", () => {
    expect(fastTimesProblem({ startedAt: at(14, 21), endedAt: null, previousEnd: at(14, 12), nextStart: null, now })).toBeNull()
  })
  it("refuses the future, overlaps, backwards fasts and starts too far back", () => {
    expect(fastTimesProblem({ startedAt: at(15, 9), endedAt: null, previousEnd: null, nextStart: null, now })).toMatch(/future/)
    expect(fastTimesProblem({ startedAt: at(14, 10), endedAt: null, previousEnd: at(14, 12), nextStart: null, now })).toMatch(
      /last fast/,
    )
    expect(fastTimesProblem({ startedAt: at(14, 10), endedAt: at(14, 9), previousEnd: null, nextStart: null, now })).toMatch(
      /after it starts/,
    )
    expect(fastTimesProblem({ startedAt: at(12, 10), endedAt: null, previousEnd: null, nextStart: null, now })).toMatch(
      /two days/,
    )
    expect(
      fastTimesProblem({ startedAt: at(13, 20), endedAt: at(14, 13), previousEnd: null, nextStart: at(14, 12), now }),
    ).toMatch(/runs into/)
    // A finished fast can sit further back than two days.
    expect(fastTimesProblem({ startedAt: at(10, 20), endedAt: at(11, 12), previousEnd: null, nextStart: null, now })).toBeNull()
  })

  it("reads a clock time as the nearest moment, or the latest one not ahead", () => {
    expect(nearestClockTime(at(15, 1), 23 * 60)).toBe(at(14, 23))
    expect(nearestClockTime(at(15, 11), 13 * 60)).toBe(at(15, 13))
    expect(latestClockTime(at(15, 8), 20 * 60)).toBe(at(14, 20))
    expect(latestClockTime(at(15, 8), 7 * 60 + 30)).toBe(at(15, 7, 30))
  })
})

describe("the record", () => {
  const fasts = [
    fast(at(11, 20), at(12, 12)),
    fast(at(12, 20), at(13, 9)), // short
    fast(at(13, 20), at(14, 12)),
    fast(at(14, 20), at(15, 13)), // 17h
    fast(at(15, 20), null),
  ]
  const now = at(16, 6)

  it("gives each day its longest fast, today the one under way", () => {
    const days = lastDays(now, 7)
    expect(days[6]).toBe(localDayKey(now))
    expect(days).toHaveLength(7)
    const byDay = fastingDays(fasts, days, now)
    expect(byDay.map((day) => day.hours)).toEqual([0, 0, 16, 13, 16, 17, 10])
    expect(byDay.map((day) => day.atGoal)).toEqual([false, false, true, false, true, true, false])
  })

  it("counts the days in a row at goal, from yesterday while today's fast is under way", () => {
    expect(fastingStreak(fasts, now)).toBe(2)
    expect(fastingStreak(fasts, at(15, 14))).toBe(2)
    expect(fastingStreak([], now)).toBe(0)
  })

  it("sums up the week", () => {
    const summary = fastingSummary(fasts, now)
    expect(summary.finished7).toBe(4)
    expect(summary.atGoal7).toBe(3)
    expect(summary.averageHours7).toBeCloseTo((16 + 13 + 16 + 17) / 4)
    expect(summary.longestHours).toBe(17)
  })

  it("writes spans and countdowns", () => {
    expect(formatSpan(16 * HOUR_MS + 5 * 60_000)).toBe("16h 05m")
    expect(formatSpan(45 * 60_000)).toBe("45m")
    expect(formatCountdown(3 * HOUR_MS + 46 * 60_000 + 59_000)).toBe("3:46:59")
    expect(formatCountdown(59_000)).toBe("0:59")
    expect(formatCountdown(-5)).toBe("0:00")
  })
})
