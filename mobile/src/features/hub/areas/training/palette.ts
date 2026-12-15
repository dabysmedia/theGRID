/**
 * The Training area's lime ladder and the two button recipes its full view
 * uses. The web app writes these as literal Tailwind colours (`#dce95c`,
 * `#eff78c`, …) in HubExpandPanels.tsx and HubRoutinesSection.tsx.
 */
import type { TextStyle, ViewStyle } from "react-native"

import { glassControl } from "~/features/hub/glass"
import { accents } from "~/theme"

/** `#c4d632`: the area's accent. */
export const LIME = accents.training
/** Lighter steps of the same lime, as the web source names them by hex. */
export const LIME_300 = "#dce95c"
export const LIME_200 = "#e8f07a"
export const LIME_150 = "#eff78c"
export const LIME_100 = "#f1f7a3"
/** Top of the gradient on a done day's dot. */
export const LIME_DOT_TOP = "#e3f06b"

/** The same finishes in the routines list and its full preview. */
export const accentButton: { surface: ViewStyle; text: string } = {
  surface: glassControl(LIME, true),
  text: LIME_150,
}
export const quietButton: { surface: ViewStyle; text: string } = {
  surface: glassControl("#a3b0bd"),
  text: "#bbc6ce",
}

/** Uppercase, tracked button label (`text-[10px] font-semibold uppercase tracking-[0.13em]`). */
export function capsLabel(size: number, tracking = 0.13): TextStyle {
  return { textTransform: "uppercase", letterSpacing: size * tracking }
}
