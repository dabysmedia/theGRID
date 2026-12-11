/** Quick-log sizes for hydration, including common drinks that aren't plain water. */
export const WATER_LOG_PRESETS = [
  { id: "glass", label: "Glass", amountOz: 8 },
  { id: "can-zero-cal", label: "Can / Zero Cal", amountOz: 12 },
  { id: "bottle", label: "Bottle", amountOz: 16 },
  { id: "tumbler", label: "Tumbler", amountOz: 20 },
  { id: "large", label: "Large", amountOz: 32 },
] as const

export type WaterLogPreset = (typeof WATER_LOG_PRESETS)[number]
export type WaterLogPresetId = WaterLogPreset["id"]

export const WATER_LOG_MAX_OZ = 128

export function waterPresetForAmount(amountOz: number): WaterLogPreset | undefined {
  return WATER_LOG_PRESETS.find((preset) => preset.amountOz === amountOz)
}

/** Days of history the hub's water area charts. */
export const WATER_HISTORY_DAYS = 7

/** Ounces per day for the given yyyy-MM-dd keys (rows are stored UTC-noon on their day). */
export function waterDayTotals(
  entries: ReadonlyArray<{ date: Date | string; amountOz: number }>,
  dayKeys: readonly string[],
): Array<{ date: string; totalOz: number }> {
  const totals = new Map<string, number>(dayKeys.map((key) => [key, 0]))
  for (const entry of entries) {
    const stored = entry.date instanceof Date ? entry.date : new Date(entry.date)
    if (Number.isNaN(stored.getTime()) || !Number.isFinite(entry.amountOz)) continue
    const key = stored.toISOString().slice(0, 10)
    if (totals.has(key)) totals.set(key, (totals.get(key) ?? 0) + entry.amountOz)
  }
  return dayKeys.map((date) => ({ date, totalOz: Math.round((totals.get(date) ?? 0) * 10) / 10 }))
}
