/**
 * Number and date wording shared by the Weight area: the small formatters of
 * the web's HubBodyDetails.tsx, WeightTrendPanel.tsx and WeightTrajectoryPanel.tsx.
 */
import { format } from "date-fns"

import { parseDayKey } from "~/state/ActiveDate"

/** "−2.9", "+1.2" or "0": a change with a real minus sign. */
export function signed(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits))
  if (rounded === 0) return "0"
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(digits).replace(/\.0+$/, "")}`
}

/** One decimal at most: 197.4, 216. */
export function trim(value: number): string {
  return String(Math.round(value * 10) / 10)
}

/** A rate to two decimals with a real minus sign: "−0.79", "+0.5", "0". */
export function formatSignedLb(lb: number): string {
  const abs = Math.abs(lb).toFixed(2).replace(/0$/, "").replace(/\.$/, "")
  if (lb < 0) return `−${abs}`
  if (lb > 0) return `+${abs}`
  return "0"
}

/** The trend chart's change readout: "+1.2", "-3.9" (as the web's `signedLb`). */
export function signedLb(n: number): string {
  const rounded = Math.round(n * 10) / 10
  if (rounded > 0) return `+${rounded}`
  return `${rounded}`
}

/** A yyyy-MM-dd day in a date-fns pattern; the raw string if it does not parse. */
export function formatYmd(ymd: string | null | undefined, pattern: string): string {
  if (!ymd) return ""
  try {
    return format(parseDayKey(ymd), pattern)
  } catch {
    return ymd
  }
}

/** "Dec 12". */
export function dayLabel(ymd: string): string {
  return formatYmd(ymd, "MMM d")
}

/** What a typed weight means as a number: a decimal comma counts as a point. */
export function parseWeightInput(text: string): number {
  return Number.parseFloat(text.replace(",", ".").trim())
}
