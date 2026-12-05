import { describe, expect, it } from "vitest"
import { mergeVitalRowsByDay, mergedVitalsForDay, vitalRowDayKey } from "@/lib/vitals-merge"
import { mapWhoopRecoveries, mergeWhoopVitals } from "@/lib/whoop/records"
import { parseYyyyMmDdToStoredDate } from "@/lib/dateStorage"

const day = (ymd: string) => parseYyyyMmDdToStoredDate(ymd)

function row(over: Partial<{
  date: Date
  restingHeartRate: number | null
  hrvMs: number | null
  hrAvg: number | null
  hrMin: number | null
  hrMax: number | null
  zonesJson: string
  thresholdsJson: string
  source: string | null
  updatedAt: Date
}>) {
  return {
    date: day("2026-12-04"),
    restingHeartRate: null,
    hrvMs: null,
    hrAvg: null,
    hrMin: null,
    hrMax: null,
    zonesJson: "[]",
    thresholdsJson: "[]",
    source: null,
    updatedAt: new Date("2026-12-04T12:00:00Z"),
    ...over,
  }
}

describe("mergeVitalRowsByDay", () => {
  // The reported case: a Whoop member who synced Google Health before keeps a GH row
  // for the day with only HR rollups/thresholds (resting HR not computed yet). The
  // vitals screen took findFirst and showed that row — resting HR "missing".
  const staleGoogle = row({
    source: "google-health",
    hrAvg: 71,
    hrMin: 48,
    hrMax: 150,
    thresholdsJson: '[{"zone":"FAT_BURN","minBpm":110,"maxBpm":130}]',
    updatedAt: new Date("2026-12-04T09:00:00Z"),
  })
  const whoop = row({
    source: "whoop",
    restingHeartRate: 52,
    hrvMs: 64.3,
    hrAvg: 68,
    hrMax: 162,
    updatedAt: new Date("2026-12-05T10:00:00Z"),
  })

  it("shows the Whoop resting HR and HRV even when an older row for the day lacks them", () => {
    for (const order of [[staleGoogle, whoop], [whoop, staleGoogle]]) {
      const merged = mergedVitalsForDay(order, "2026-12-04")
      expect(merged).toMatchObject({
        source: "whoop",
        restingHeartRate: 52,
        hrvMs: 64.3,
        // Actively syncing source wins where both have a value…
        hrAvg: 68,
        hrMax: 162,
        // …older rows only fill what it lacks.
        hrMin: 48,
        thresholdsJson: staleGoogle.thresholdsJson,
        zonesJson: "[]",
      })
    }
  })

  it("keeps one row per day in input order and leaves single-source days untouched", () => {
    const other = row({ date: day("2026-12-03"), source: "whoop", restingHeartRate: 55 })
    const merged = mergeVitalRowsByDay([other, staleGoogle, whoop])
    expect(merged.map(vitalRowDayKey)).toEqual(["2026-12-03", "2026-12-04"])
    expect(merged[0]).toBe(other)
    expect(merged[1].restingHeartRate).toBe(52)
  })

  it("works on partial selects (dashboard baseline) without inventing fields", () => {
    const merged = mergeVitalRowsByDay([
      { date: day("2026-12-04"), hrvMs: null, restingHeartRate: null, updatedAt: new Date(1) },
      { date: day("2026-12-04"), hrvMs: 60, restingHeartRate: 51, updatedAt: new Date(2) },
    ])
    expect(merged).toEqual([
      { date: day("2026-12-04"), hrvMs: 60, restingHeartRate: 51, updatedAt: new Date(2) },
    ])
  })

  it("returns null for a day with no rows", () => {
    expect(mergedVitalsForDay([whoop], "2026-12-05")).toBeNull()
  })
})

describe("Whoop vitals land where Google Health's do", () => {
  it("stores a recovery on the same UTC-noon day row a Google Health daily resting HR uses", () => {
    // Google Health files daily resting HR on its civil date, stored as UTC noon.
    const googleDate = day("2026-11-11")
    // Whoop: woke 04:30 New York on the 11th (sleep missing → created_at).
    const [mapped] = mergeWhoopVitals(
      mapWhoopRecoveries(
        [
          {
            cycle_id: 1,
            sleep_id: "missing",
            created_at: "2026-11-11T09:31:00Z",
            score_state: "SCORED",
            score: { resting_heart_rate: 57, hrv_rmssd_milli: 45 },
          },
        ],
        new Map(),
        "America/New_York",
      ),
      [],
    )
    expect(parseYyyyMmDdToStoredDate(mapped.dateYmd)).toEqual(googleDate)
    const fromDb = { date: parseYyyyMmDdToStoredDate(mapped.dateYmd), ...mapped.data, source: "whoop" }
    expect(mergedVitalsForDay([fromDb], "2026-11-11")).toMatchObject({ restingHeartRate: 57, hrvMs: 45 })
  })
})
