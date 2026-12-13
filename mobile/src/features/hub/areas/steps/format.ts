/** Number formats the Steps area shares (from the web's StepsActivityBars.tsx). */

/** A whole step count with thousands separators: 13,326. */
export function count(value: number): string {
  return Math.round(value).toLocaleString("en-US")
}

/** Compact step count for under a day's bar (8.2k, 450); a dash for none. */
export function formatBarSteps(value: number): string {
  const n = Math.round(value)
  if (n <= 0) return "—"
  if (n >= 10_000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`
  if (n >= 1000) {
    const k = n / 1000
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`
  }
  return String(n)
}

/** The web's body line height (1.625) for a text size, so rows keep the web's rhythm. */
export function lineHeightFor(size: number): number {
  return Math.round(size * 1.625 * 100) / 100
}
