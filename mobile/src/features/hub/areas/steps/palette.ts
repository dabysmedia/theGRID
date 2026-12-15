/**
 * Colours the Steps area uses that the theme has no token for: Tailwind's
 * emerald / green steps as the web's StepsActivityBars.tsx and StepsDetail
 * spell them.
 */
import { accents } from "~/theme"

export const STEPS_COLOR = accents.steps

/** `text-emerald-200` / `text-emerald-300`: today's count and day letter. */
export const EMERALD_200 = "#a7f3d0"
export const EMERALD_300 = "#6ee7b7"

/** A day bar's face, top to bottom, and where each colour sits. */
export const BAR_TODAY = ["#86efac", "#22c55e", "#15803d"] as const
export const BAR_TODAY_STOPS = [0, 0.38, 1] as const
export const BAR_PAST = ["#4ade80aa", "#16a34a88", "#14532d77"] as const
export const BAR_PAST_STOPS = [0, 0.52, 1] as const
/** `border-emerald-200/10` around a day bar. */
export const BAR_BORDER = "rgba(167, 243, 208, 0.1)"
/** The lit top edge of a day bar (the web's inset highlight). */
export const BAR_EDGE_TODAY = "#dcfce7aa"
export const BAR_EDGE_PAST = "#bbf7d044"
export const BAR_GLOW_TODAY = "0 0 14px #22c55e55"
export const BAR_GLOW_PAST = "0 0 7px #22c55e22"

/** The running-total line: `oklch(0.97 0.01 150)`. */
export const RUNNING_LINE = "#f0f7f1"
