import { describe, expect, it } from "vitest"
import { coveredMs, SLEEP_VALUE as V, sleepNights, type SleepSlice } from "@/lib/apple-health/sleep-nights"

const H = 60 * 60_000
const M = 60_000
/** Hours from 2026-12-01T00:00Z, so the test doesn't depend on the machine's time zone. */
const t = (hours: number) => Date.UTC(2026, 11, 1) + hours * H
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const opts = { firstDay: "2026-11-25", lastDay: "2026-12-10", dayOf }

const slice = (source: string, value: number, from: number, to: number): SleepSlice => ({
  source,
  value,
  start: t(from),
  end: t(to),
})

describe("coveredMs", () => {
  it("counts overlapping time once", () => {
    expect(coveredMs([{ start: 0, end: 10 }, { start: 5, end: 15 }, { start: 20, end: 25 }])).toBe(20)
  })
  it("is zero for nothing", () => {
    expect(coveredMs([])).toBe(0)
  })
})

describe("sleepNights", () => {
  it("builds a staged Watch night with its wake-up day, asleep and in-bed time", () => {
    const watch = "com.apple.health.watch"
    const nights = sleepNights(
      [
        slice(watch, V.inBed, -1.5, 6.5), // 22:30 → 06:30
        slice(watch, V.asleepCore, -1, 1),
        slice(watch, V.asleepDeep, 1, 2),
        slice(watch, V.awake, 2, 2.25),
        slice(watch, V.asleepREM, 2.25, 6),
      ],
      opts,
    )
    expect(nights).toHaveLength(1)
    const [n] = nights
    expect(n.day).toBe("2026-12-01")
    expect(n.bedtime).toBe(new Date(t(-1.5)).toISOString())
    expect(n.wakeTime).toBe(new Date(t(6.5)).toISOString())
    expect(n.asleepMinutes).toBe(6.75 * 60)
    expect(n.inBedMinutes).toBe(8 * 60)
    expect(n.stages?.map((s) => s.type)).toEqual(["LIGHT", "DEEP", "AWAKE", "REM"])
  })

  it("keeps the fuller record when two apps recorded the same night", () => {
    const nights = sleepNights(
      [
        // The phone's schedule: asleep, no stages, shorter.
        slice("com.apple.health.phone", V.asleepUnspecified, -1, 5),
        // The Watch: staged and longer.
        slice("com.apple.health.watch", V.asleepCore, -1.5, 3),
        slice("com.apple.health.watch", V.asleepDeep, 3, 6.5),
      ],
      opts,
    )
    expect(nights).toHaveLength(1)
    expect(nights[0].asleepMinutes).toBe(8 * 60)
    expect(nights[0].stages).toBeDefined()
  })

  it("prefers stages when both records have the same sleep", () => {
    const nights = sleepNights(
      [
        slice("sleep.app", V.asleepUnspecified, 0, 7),
        slice("watch", V.asleepCore, 0, 4),
        slice("watch", V.asleepREM, 4, 7),
      ],
      opts,
    )
    expect(nights).toHaveLength(1)
    expect(nights[0].stages?.length).toBe(2)
  })

  it("splits a source's samples on a gap over two hours, and keeps one sleep per wake-up day", () => {
    const nights = sleepNights(
      [
        slice("watch", V.asleepCore, -1, 7), // the night, woke 07:00 on Dec 1
        slice("watch", V.asleepCore, 14, 15), // an afternoon nap the same day
        slice("watch", V.asleepCore, 23, 30), // the next night, woke 06:00 on Dec 2
      ],
      opts,
    )
    expect(nights.map((n) => [n.day, n.asleepMinutes])).toEqual([
      ["2026-12-01", 8 * 60],
      ["2026-12-02", 7 * 60],
    ])
  })

  it("holds a night together across a short wake-up in the middle", () => {
    const nights = sleepNights(
      [slice("watch", V.asleepCore, -1, 2), slice("watch", V.asleepCore, 3.5, 7)],
      opts,
    )
    expect(nights).toHaveLength(1)
    expect(nights[0].asleepMinutes).toBe(6.5 * 60)
    expect(nights[0].inBedMinutes).toBe(8 * 60)
  })

  it("ignores in-bed-only records and a few minutes of dozing", () => {
    const nights = sleepNights(
      [
        slice("phone", V.inBed, -1, 7),
        slice("watch", V.asleepCore, 13, 13 + 10 / 60), // 10 minutes
      ],
      opts,
    )
    expect(nights).toEqual([])
  })

  it("leaves out nights that woke outside the window", () => {
    const nights = sleepNights([slice("watch", V.asleepCore, -1, 7)], { ...opts, firstDay: "2026-12-02" })
    expect(nights).toEqual([])
  })

  it("skips empty and backwards samples", () => {
    const nights = sleepNights(
      [
        { source: "watch", value: V.asleepCore, start: t(1), end: t(1) },
        { source: "watch", value: V.asleepCore, start: t(2), end: t(1) },
        slice("watch", V.asleepCore, 0, 30 * (M / H)),
      ],
      opts,
    )
    expect(nights).toHaveLength(1)
    expect(nights[0].asleepMinutes).toBe(30)
  })
})
