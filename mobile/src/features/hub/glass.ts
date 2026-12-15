import type { ViewStyle } from "react-native"

import { alpha, white } from "~/theme"

export const LIME_INK = "#e3ed19"

// Keep the smoked base constant as FeedCardLight fades its accent on scroll.
// The border catches more light on top, leaving the chart ink in front.
export const panel = {
  backgroundImage: "linear-gradient(145deg, #1c2127e8 0%, #12161cec 35%, #0e1217e8 74%, #11161be5 100%)",
  borderWidth: 1,
  borderColor: white(0.095),
  borderTopColor: white(0.18),
  borderLeftColor: white(0.14),
  boxShadow: "0 6px 12px rgba(0, 0, 0, 0.42)",
} satisfies ViewStyle

/** Catch light at the top of a bar without replacing its animated fill. */
export const barSheen = {
  backgroundImage: "linear-gradient(180deg, rgba(255, 255, 255, 0.23) 0%, rgba(255, 255, 255, 0.03) 40%, rgba(0, 0, 0, 0.14) 100%)",
} satisfies ViewStyle

/** For inset surfaces with their own light or chart, one step below the surrounding card. */
export const inset = {
  backgroundImage: "linear-gradient(145deg, #191e24d9 0%, #0b0f14d9 58%, #12161bee 100%)",
  boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.055), 0 3px 7px rgba(0, 0, 0, 0.28)",
} satisfies ViewStyle

/** A raised edge and a short reflection, independent of the control's shape and hit area. */
export function glassControl(color: string, active = false): ViewStyle {
  return {
    backgroundColor: "#11161be6",
    backgroundImage: [
      `linear-gradient(170deg, ${white(0.14)} 0%, ${white(0)} 44%)`,
      `linear-gradient(180deg, ${alpha(color, active ? 0.22 : 0.115)} 0%, ${alpha(color, active ? 0.14 : 0.048)} 55%, ${alpha(color, active ? 0.22 : 0.11)} 100%)`,
    ].join(", "),
    borderWidth: 1,
    borderColor: alpha(color, active ? 0.44 : 0.24),
    borderTopColor: alpha(color, active ? 0.8 : 0.58),
    borderBottomColor: alpha(color, active ? 0.57 : 0.34),
    boxShadow: `inset 0 1px 0 ${white(0.09)}, 0 3px 7px rgba(0, 0, 0, 0.38)`,
  }
}
