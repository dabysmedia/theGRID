import { describe, expect, it } from "vitest"
import {
  calculatePlatesPerSide,
  closestLoadableTotal,
  formatPlateSummary,
  groupPlatesPerSide,
  plateCalcPrefillWeight,
} from "@/lib/plate-calculator"

describe("calculatePlatesPerSide", () => {
  it("loads an exact target largest plate first", () => {
    const r = calculatePlatesPerSide(225, 45)
    expect(r).toEqual({ ok: true, perSide: [45, 45], totalWeight: 225, barWeight: 45 })
  })

  it("fills greedily with mixed plates", () => {
    // (360 - 45) / 2 = 157.5 = 45×3 + 10×2 + 2.5
    const r = calculatePlatesPerSide(360, 45)
    expect(r.ok && r.perSide).toEqual([45, 45, 45, 10, 10, 2.5])
    // (247.5 - 45) / 2 = 101.25 is not a 2.5 multiple → not loadable; 245 → 100 per side
    const r2 = calculatePlatesPerSide(245, 45)
    expect(r2.ok && r2.perSide).toEqual([45, 45, 10])
    // (115 - 45) / 2 = 35; (195 - 45) / 2 = 75 = 45 + 25 + 5
    const r35 = calculatePlatesPerSide(115, 45)
    expect(r35.ok && r35.perSide).toEqual([35])
    const r3 = calculatePlatesPerSide(195, 45)
    expect(r3.ok && r3.perSide).toEqual([45, 25, 5])
  })

  it("returns bar only when target equals the bar", () => {
    const r = calculatePlatesPerSide(45, 45)
    expect(r.ok && r.perSide).toEqual([])
    expect(r.ok && formatPlateSummary(r.perSide)).toBe("Bar only")
  })

  it("respects different bar weights", () => {
    const r35 = calculatePlatesPerSide(135, 35)
    expect(r35.ok && r35.perSide).toEqual([45, 5])
    const r25 = calculatePlatesPerSide(95, 25)
    expect(r25.ok && r25.perSide).toEqual([35])
  })

  it("rejects targets below the bar and invalid input", () => {
    expect(calculatePlatesPerSide(30, 45)).toEqual({ ok: false, reason: "too_light" })
    expect(calculatePlatesPerSide(0, 45)).toEqual({ ok: false, reason: "invalid" })
    expect(calculatePlatesPerSide(Number.NaN, 45)).toEqual({ ok: false, reason: "invalid" })
  })

  it("flags targets that cannot be loaded exactly", () => {
    const r = calculatePlatesPerSide(137, 45)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.reason).toBe("not_loadable")
  })
})

describe("closestLoadableTotal", () => {
  it("keeps exactly loadable targets", () => {
    expect(closestLoadableTotal(225, 45)).toBe(225)
    expect(closestLoadableTotal(140, 45)).toBe(140)
  })

  it("rounds to the nearest 5 lb step from the bar", () => {
    expect(closestLoadableTotal(137, 45)).toBe(135)
    expect(closestLoadableTotal(138, 45)).toBe(140)
    expect(closestLoadableTotal(137.5, 45)).toBe(140)
  })

  it("steps relative to the chosen bar", () => {
    expect(closestLoadableTotal(137, 35)).toBe(135)
    expect(closestLoadableTotal(101, 25)).toBe(100)
  })

  it("never goes below the empty bar", () => {
    expect(closestLoadableTotal(20, 45)).toBe(45)
    expect(closestLoadableTotal(Number.NaN, 35)).toBe(35)
  })

  it("always produces a total the plate math can load", () => {
    for (const bar of [45, 35, 25]) {
      for (let t = bar; t <= 500; t += 1.5) {
        const r = calculatePlatesPerSide(closestLoadableTotal(t, bar), bar)
        expect(r.ok).toBe(true)
      }
    }
  })
})

describe("groupPlatesPerSide", () => {
  it("groups counts largest first", () => {
    expect(groupPlatesPerSide([45, 45, 10, 2.5])).toEqual([
      { weight: 45, count: 2 },
      { weight: 10, count: 1 },
      { weight: 2.5, count: 1 },
    ])
    expect(formatPlateSummary([45, 45, 10])).toBe("45×2 + 10")
  })
})

describe("plateCalcPrefillWeight", () => {
  const sets = [
    { id: "a", weight: 185, completed: true },
    { id: "b", weight: 205, completed: true },
    { id: "c", weight: null, completed: false },
    { id: "d", weight: 225, completed: false },
  ]

  it("uses the active set's weight when it has one", () => {
    expect(plateCalcPrefillWeight(sets, "d")).toBe(225)
  })

  it("falls back to the last logged set when the active set is empty", () => {
    expect(plateCalcPrefillWeight(sets, "c")).toBe(205)
  })

  it("falls back to any planned weight when nothing is logged", () => {
    expect(
      plateCalcPrefillWeight(
        [
          { id: "x", weight: null, completed: false },
          { id: "y", weight: 95, completed: false },
        ],
        "x",
      ),
    ).toBe(95)
  })

  it("returns null with no usable weight", () => {
    expect(plateCalcPrefillWeight([], null)).toBeNull()
    expect(plateCalcPrefillWeight([{ id: "x", weight: 0, completed: true }], "x")).toBeNull()
  })
})
