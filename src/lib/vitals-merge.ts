import { utcCalendarDayKeyFromIso } from "@/lib/dateStorage"

/**
 * One VitalDailyEntry per day, whatever wrote it.
 *
 * Each wearable sync upserts its own `<source>:vitals:<day>` row, so a day can
 * hold more than one row: a profile that synced Google Health (or Garmin) before
 * switching to Whoop keeps those rows, and a Google Health "today" row often has
 * only HR thresholds / averages because resting HR isn't computed yet. Readers
 * that took `findFirst` (or the last row of a day) could pick the row without
 * resting HR and show it as missing while the Whoop row right beside it had it.
 *
 * Every vitals reader goes through here: rows are grouped by stored calendar day
 * and merged field by field, the most recently updated row first (the source
 * that is actively syncing), with older rows only filling fields it lacks.
 */
export type VitalRowLike = {
  date: Date
  restingHeartRate?: number | null
  hrvMs?: number | null
  hrAvg?: number | null
  hrMin?: number | null
  hrMax?: number | null
  zonesJson?: string | null
  thresholdsJson?: string | null
  source?: string | null
  updatedAt?: Date | null
}

const NUMERIC_FIELDS = ["restingHeartRate", "hrvMs", "hrAvg", "hrMin", "hrMax"] as const
const JSON_ARRAY_FIELDS = ["zonesJson", "thresholdsJson"] as const

function hasJsonArrayData(v: unknown): boolean {
  if (typeof v !== "string") return false
  const t = v.trim()
  return t !== "" && t !== "[]" && t !== "null"
}

/** Day key of a vitals row (rows are stored at UTC noon of their day). */
export function vitalRowDayKey(row: { date: Date }): string {
  return utcCalendarDayKeyFromIso(row.date)
}

/**
 * Merges rows sharing a day into one. Output keeps the input's day order (first
 * appearance of each day), so callers' `orderBy: date` still holds.
 */
export function mergeVitalRowsByDay<T extends VitalRowLike>(rows: T[]): T[] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = vitalRowDayKey(row)
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  const out: T[] = []
  for (const group of groups.values()) {
    if (group.length === 1) {
      out.push(group[0])
      continue
    }
    // Stable sort: newest update first; rows without updatedAt keep input order.
    const ranked = group
      .map((row, i) => ({ row, i }))
      .sort((a, b) => {
        const ta = a.row.updatedAt ? +a.row.updatedAt : -Infinity
        const tb = b.row.updatedAt ? +b.row.updatedAt : -Infinity
        return tb - ta || a.i - b.i
      })
      .map(({ row }) => row)
    const merged = { ...ranked[0] } as T & Record<string, unknown>
    for (const field of NUMERIC_FIELDS) {
      if (!(field in merged)) continue
      if (merged[field] != null) continue
      const donor = ranked.find((r) => r[field] != null)
      if (donor) merged[field] = donor[field]
    }
    for (const field of JSON_ARRAY_FIELDS) {
      if (!(field in merged)) continue
      if (hasJsonArrayData(merged[field])) continue
      const donor = ranked.find((r) => hasJsonArrayData(r[field]))
      if (donor) merged[field] = donor[field]
    }
    out.push(merged)
  }
  return out
}

/** The merged vitals for one day key, or null when nothing is stored for it. */
export function mergedVitalsForDay<T extends VitalRowLike>(rows: T[], dayKey: string): T | null {
  return mergeVitalRowsByDay(rows.filter((r) => vitalRowDayKey(r) === dayKey))[0] ?? null
}
