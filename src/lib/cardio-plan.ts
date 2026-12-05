/**
 * Planned cardio: a cardio session scheduled for a calendar day, shared by the Workout
 * planner modal and the Community calendar. Stored in its own `PlannedCardio` table
 * (via `/api/cardio-plans`), never as a CardioEntry, so it earns nothing in grades, XP
 * or cardio minutes until it is completed — completing it creates a real CardioEntry.
 *
 * Independent of the workout plan: setting or clearing planned cardio never touches
 * `/api/workout-plans`, and `replacePlannedDay` never touches `/api/cardio-plans`.
 */

export interface PlannedCardioRow {
  id: string
  /** Stored UTC-noon ISO date of the calendar day. */
  date: string
  minutes: number
}

/** Quick picks, matching the Cardio tracker's quick-log buttons. */
export const PLANNED_CARDIO_PRESETS = [15, 30, 45] as const
export const DEFAULT_PLANNED_CARDIO_MINUTES = 30
export const MAX_PLANNED_CARDIO_MINUTES = 600

/**
 * Whole minutes in 1…600, or `null` when invalid. A missing value (`undefined`, `null`,
 * empty string) means "no duration picked" and falls back to the 30-minute default.
 */
export function normalizePlannedCardioMinutes(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return DEFAULT_PLANNED_CARDIO_MINUTES
  const minutes = Math.round(Number(value))
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_PLANNED_CARDIO_MINUTES) return null
  return minutes
}

/** Short cell label, e.g. "30m cardio" for screen readers / titles. */
export function plannedCardioText(minutes: number): string {
  return `${minutes} min cardio`
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>

/**
 * Set the day's planned cardio to `minutes`, or clear it with `null`. Picking the
 * duration that is already planned toggles it off (same as re-picking a planned focus).
 * Only ever calls `/api/cardio-plans`. Returns the planned row, or `null` if cleared.
 */
export async function setPlannedCardio({
  date,
  existing,
  minutes,
  fetcher,
}: {
  date: string
  existing: PlannedCardioRow | null
  minutes: number | null
  fetcher: Fetcher
}): Promise<PlannedCardioRow | null> {
  const togglingOff = minutes != null && existing != null && existing.minutes === minutes
  if (minutes == null || togglingOff) {
    if (!existing) return null
    const response = await fetcher(`/api/cardio-plans?id=${encodeURIComponent(existing.id)}`, {
      method: "DELETE",
    })
    const data = (await response.json().catch(() => ({}))) as { error?: string }
    // Already gone (another tab) is fine: the day is clear either way.
    if (!response.ok && response.status !== 404) {
      throw new Error(data.error ?? "Could not remove planned cardio.")
    }
    return null
  }

  const normalized = normalizePlannedCardioMinutes(minutes)
  if (normalized == null) {
    throw new Error(`Pick between 1 and ${MAX_PLANNED_CARDIO_MINUTES} minutes.`)
  }
  // The API upserts on (user, day), so changing the duration replaces the plan in place.
  const response = await fetcher("/api/cardio-plans", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date, minutes: normalized }),
  })
  const data = (await response.json().catch(() => ({}))) as PlannedCardioRow & { error?: string }
  if (!response.ok) throw new Error(data.error ?? "Could not plan cardio.")
  return data
}
