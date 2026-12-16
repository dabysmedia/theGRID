import type { ViewStyle } from "react-native"

import { alpha, white } from "~/theme"

// SetRows' Log set control, with alpha on the face so the surface underneath shows through.
export const setGlass = {
  borderWidth: 1,
  borderColor: alpha("#bbd14a", 0.76),
  borderTopColor: alpha("#f6ffb4", 0.94),
  borderBottomColor: alpha("#baca51", 0.76),
  backgroundImage: [
    `linear-gradient(174deg, ${white(0.16)} 0%, ${white(0)} 41%)`,
    "linear-gradient(155deg, #758348b8 0%, #3e4921b8 24%, #2a3315a6 62%, #495221bf 100%)",
  ].join(", "),
  boxShadow: "inset 0 1px 2px rgba(246,255,180,0.16), inset 0 -1px 2px rgba(113,129,38,0.32), 0 0 15px rgba(221,247,53,0.13)",
} satisfies ViewStyle

export const setInk = "#ecff54"
