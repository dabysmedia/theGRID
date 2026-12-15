/**
 * The viewed day's heart data (`/api/vitals?date=`): resting / average / peak
 * heart rate, HRV, the day's samples, zone minutes and the last two weeks.
 * Port of `useVitalsDay` in useHubFeedData.ts and of the fetch in
 * `HubVitalsExpand`; both read the same cached request here.
 */
import type { HeartRateZoneMinutes, HeartRateZoneThreshold } from "@/lib/heart-rate-zones"

import { useApi } from "~/data/query"
import { useActiveDate } from "~/state/ActiveDate"

export type VitalsTrendDay = {
  /** yyyy-MM-dd */
  date: string
  restingHeartRate: number | null
  hrvMs: number | null
}

export type VitalsDay = {
  restingHeartRate: number | null
  hrvMs: number | null
  hrAvg: number | null
  hrMin: number | null
  hrMax: number | null
  zones?: HeartRateZoneMinutes[]
  thresholds?: HeartRateZoneThreshold[]
  /** Heart-rate samples across the 5am→5am tracking day. */
  samples: Array<{ time: string; bpm: number }>
  trend14: VitalsTrendDay[]
  lastSyncAt: string | null
  hasConnection: boolean
}

export type LoadStatus = "loading" | "ready" | "error"

export function useVitalsDay() {
  const { activeDate } = useActiveDate()
  const query = useApi<VitalsDay>(`/api/vitals?date=${activeDate}`)
  const data = query.data ?? null
  const status: LoadStatus = data ? "ready" : query.isError ? "error" : "loading"
  return {
    data,
    /** False only while the first answer for this profile is still on its way. */
    ready: status !== "loading",
    status,
  }
}
