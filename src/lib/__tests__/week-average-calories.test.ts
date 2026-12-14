import { describe, expect, it } from "vitest"
import { weekAverageCalories } from "@/lib/calories/week-average"

// 2026-12-10 is a Thursday: Mon 7, Tue 8, Wed 9 are this week; Fri 4 – Sun 6 are last week.
const THURSDAY = "2026-12-10"

describe("weekAverageCalories", () => {
  it("averages Monday through yesterday and leaves today (still open) out", () => {
    //          Fri   Sat   Sun   Mon   Tue   Wed   Thu (today)
    const last7 = [3000, 3000, 3000, 2100, 1900, 2300, 800]
    expect(weekAverageCalories(last7, THURSDAY)).toEqual({ average: 2100, days: 3 })
  })

  it("skips days with no food logged instead of counting them as 0", () => {
    const last7 = [3000, 3000, 3000, 2100, 0, 2300, 800]
    expect(weekAverageCalories(last7, THURSDAY)).toEqual({ average: 2200, days: 2 })
  })

  it("is null on a Monday, when no earlier day this week exists", () => {
    const last7 = [2000, 2000, 2000, 2000, 2000, 2000, 1200]
    expect(weekAverageCalories(last7, "2026-12-07")).toBeNull()
  })

  it("is null when nothing was logged earlier this week", () => {
    const last7 = [2500, 2500, 2500, 0, 0, 0, 1500]
    expect(weekAverageCalories(last7, THURSDAY)).toBeNull()
  })

  it("on a Sunday uses the six days Monday through Saturday", () => {
    //          Mon   Tue   Wed   Thu   Fri   Sat   Sun (today)
    const last7 = [2000, 2000, 2000, 2000, 2000, 2600, 500]
    expect(weekAverageCalories(last7, "2026-12-13")).toEqual({ average: 2100, days: 6 })
  })
})
