/**
 * Fasting's colours: a dark burnt orange, close to Claude's clay (asked
 * 2026-12-15). One hue for the whole area: the fast in its full colour, the
 * eating window in a pale tint of it, so the dial reads as one plan in two parts.
 */
import type { TrackerTone } from "~/features/hub/areas/water/palette"
import { accents } from "~/theme"

export const FASTING_TONE: TrackerTone = {
  color: accents.fasting,
  s50: "#fdf3ee",
  s100: "#fae3d8",
  s200: "#f2c2ab",
  s300: "#e69a7a",
  s400: "#d97757",
  s950: "#2b120a",
  barFrom: "#8f3b20",
  barTo: "#e08a66",
  deep: "#8f3b20",
}

export const FASTING_COLOR = FASTING_TONE.color
/** The eating window: the same hue, pale. */
export const EAT_COLOR = FASTING_TONE.s200
