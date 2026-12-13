/**
 * Colours of the Water and Cardio trackers: the Tailwind cyan / sky and amber /
 * yellow steps the web components name in their classes (WaterTracker.tsx,
 * CardioTracker.tsx, HubWaterCardioDetails.tsx).
 */

/** What a tracker's header, sheet and controls are tinted with. */
export type TrackerTone = {
  /** The area's own colour (`WATER_COLOR` / `CARDIO_COLOR` on the web). */
  color: string
  /** Tailwind 50 / 100 / 200 / 300 / 400 / 950 of the tracker's hue. */
  s50: string
  s100: string
  s200: string
  s300: string
  s400: string
  s950: string
  /** Progress bar gradient, left to right. */
  barFrom: string
  barTo: string
  /** Darker stop of the week chart's bars. */
  deep: string
}

export const WATER_TONE: TrackerTone = {
  color: "#22d3ee",
  s50: "#ecfeff",
  s100: "#cffafe",
  s200: "#a5f3fc",
  s300: "#67e8f9",
  s400: "#22d3ee",
  s950: "#083344",
  barFrom: "#0ea5e9",
  barTo: "#67e8f9",
  deep: "#0284c7",
}

export const CARDIO_TONE: TrackerTone = {
  // The web's CARDIO_COLOR (yellow-400), a shade off the theme's amber accent.
  color: "#facc15",
  s50: "#fffbeb",
  s100: "#fef3c7",
  s200: "#fde68a",
  s300: "#fcd34d",
  s400: "#fbbf24",
  s950: "#451a03",
  barFrom: "#f59e0b",
  barTo: "#fde047",
  deep: "#ea580c",
}

export const TEAL = { s200: "#99f6e4", s300: "#5eead4", s950: "#042f2e" } as const
export const ROSE = { s200: "#fecdd3", s300: "#fda4af", s400: "#fb7185" } as const
export const EMERALD_200 = "#a7f3d0"
export const AMBER_200 = "#fde68a"
export const AMBER_300 = "#fcd34d"
export const SLATE_400 = "#94a3b8"
