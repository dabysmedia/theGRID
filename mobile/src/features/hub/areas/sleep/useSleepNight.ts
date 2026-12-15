/**
 * The viewed night for the Sleep area's full view: its entry, the 30 nights
 * before it (for personal ranges) and the heart-rate samples around it. Port
 * of the data loading in the web app's HubSleepFocus.tsx.
 */
import { useMemo, useState } from "react"

import { resolveSleepNightEntry } from "@/lib/sleepDuration"

import { useApi } from "~/data/query"
import type { SleepHeartRateSample } from "~/features/hub/areas/sleep/stages"
import { dayKeyOf, useActiveDate } from "~/state/ActiveDate"

export type SleepEntryRow = {
  id: string
  date: string
  bedtime: string
  wakeTime: string
  quality: number
  score: number | null
  remMinutes: number | null
  lightMinutes: number | null
  deepMinutes: number | null
  awakeMinutes: number | null
  minutesAsleep: number | null
  minutesInSleepPeriod: number | null
  minutesToFallAsleep: number | null
  minutesAfterWakeUp: number | null
  restlessMinutes: number | null
  interruptionCount: number | null
  efficiency: number | null
  stagesJson: string | null
  source: string | null
}

type VitalsResponse = {
  restingHeartRate: number | null
  samples: SleepHeartRateSample[]
}

export type SleepNight = {
  /** The night being shown, or null when nothing is logged. */
  entry: SleepEntryRow | null
  /** One resolved entry per earlier night in the 30-day window. */
  history: SleepEntryRow[]
  heartSamples: SleepHeartRateSample[]
  restingHeartRate: number | null
}

const EMPTY_NIGHT: SleepNight = { entry: null, history: [], heartSamples: [], restingHeartRate: null }
const NO_VITALS: VitalsResponse = { restingHeartRate: null, samples: [] }

function resolveRows(rows: SleepEntryRow[], activeDate: string): Pick<SleepNight, "entry" | "history"> {
  const sameDay = rows.filter((row) => row.date.slice(0, 10) === activeDate)
  const entry = resolveSleepNightEntry(sameDay) ?? rows[0] ?? null
  const historyByDay = new Map<string, SleepEntryRow[]>()
  for (const row of rows) {
    const day = row.date.slice(0, 10)
    if (day === activeDate) continue
    const bucket = historyByDay.get(day)
    if (bucket) bucket.push(row)
    else historyByDay.set(day, [row])
  }
  const history = Array.from(historyByDay.values())
    .map((dayRows) => resolveSleepNightEntry(dayRows))
    .filter((row): row is SleepEntryRow => row != null)
  return { entry, history }
}

export function useSleepNight(): { status: "loading" | "ready" | "error"; night: SleepNight; retry: () => void } {
  const { activeDate } = useActiveDate()

  const sleep = useApi<SleepEntryRow[]>(`/api/sleep?date=${activeDate}&days=30`)
  // A kept-over payload from another day must not be read as this day's.
  const rows = sleep.data != null && !sleep.isPlaceholderData ? sleep.data : null
  const resolved = useMemo(
    () => (rows ? resolveRows(Array.isArray(rows) ? rows : [], activeDate) : null),
    [rows, activeDate],
  )

  // Heart rate is filed by calendar day, so a night can straddle two of them.
  const bedtimeDay = resolved?.entry ? dayKeyOf(new Date(resolved.entry.bedtime)) : null
  const wakeVitals = useApi<VitalsResponse>(resolved?.entry ? `/api/vitals?date=${activeDate}` : null)
  const bedVitals = useApi<VitalsResponse>(
    bedtimeDay && bedtimeDay !== activeDate ? `/api/vitals?date=${bedtimeDay}` : null,
  )
  const wakePayload = wakeVitals.data != null && !wakeVitals.isPlaceholderData ? wakeVitals.data : null
  const bedPayload = bedVitals.data != null && !bedVitals.isPlaceholderData ? bedVitals.data : null
  const wakeSettled = wakePayload != null || wakeVitals.isError
  const bedSettled = bedtimeDay == null || bedtimeDay === activeDate || bedPayload != null || bedVitals.isError

  const fresh = useMemo<SleepNight | null>(() => {
    if (!resolved) return null
    if (!resolved.entry) return { ...EMPTY_NIGHT, history: resolved.history }
    if (!wakeSettled || !bedSettled) return null
    const wake = wakePayload ?? NO_VITALS
    // Bedtime day first, then the wake-up day, as the web app orders them.
    const payloads = bedtimeDay && bedtimeDay !== activeDate ? [bedPayload ?? NO_VITALS, wake] : [wake]
    const heartSamples = payloads
      .flatMap((payload) => payload.samples ?? [])
      .filter((sample, index, list) => list.findIndex((item) => item.time === sample.time) === index)
    // Daily resting HR is filed on the wake-up day (Google, Garmin and Whoop alike),
    // so prefer the active day's value over the bedtime day's.
    const restingHeartRate =
      wake.restingHeartRate ?? payloads.find((payload) => payload.restingHeartRate != null)?.restingHeartRate ?? null
    return { entry: resolved.entry, history: resolved.history, heartSamples, restingHeartRate }
  }, [resolved, wakeSettled, bedSettled, wakePayload, bedPayload, bedtimeDay, activeDate])

  // The last settled night stays on screen while another day loads, so the
  // view never collapses back to its placeholders.
  // Keyed on when each payload arrived, so a rebuilt but identical night is not stored again.
  const freshKey = [activeDate, sleep.dataUpdatedAt, wakeVitals.dataUpdatedAt, bedVitals.dataUpdatedAt].join("|")
  const [shown, setShown] = useState<{ key: string; night: SleepNight } | null>(null)
  if (fresh && shown?.key !== freshKey) setShown({ key: freshKey, night: fresh })

  const failed = sleep.isError && rows == null
  return {
    status: failed ? "error" : shown ? "ready" : "loading",
    night: shown?.night ?? EMPTY_NIGHT,
    retry: () => void sleep.refetch(),
  }
}
