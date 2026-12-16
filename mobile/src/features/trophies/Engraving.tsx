import { Circle, G, Path } from "react-native-svg"

import type { TrophySeries } from "@/lib/trophies"

import type { Paint } from "./paint"

// One compound path per set of fine lines keeps the whole cabinet cheap to draw.
function lines(count: number, draw: (index: number) => string) {
  return Array.from({ length: count }, (_, i) => draw(i)).join(" ")
}

const lanes = lines(8, (i) => `M${-50 + 23 * i} 111 Q${-6 + 17 * i} 72 116 ${48 + 3 * i}`)
const contours = lines(10, (i) => `M-8 ${45 + i * 4} C34 ${88 + i * 3} 40 ${48 + i * 6} 68 ${74 + i * 2} S92 54 118 ${42 + 7 * i}`)
const orbit = lines(7, (i) => `M-8 ${24 + i * 5} C-4 ${117 + i * 2} 68 ${24 + i * 4} 112 ${76 + i * 5}`)
const grid = lines(11, (i) => `M${i * 10} 62L${i * 34 - 120} 100`) + " M0 62H100 M0 66H100 M0 72H100 M0 81H100 M0 94H100"
const plates = lines(5, (i) => `M-8 ${56 + i * 6} Q50 ${100 + i * 5} 108 ${56 + i * 6}`)
const ledger = lines(14, (i) => `M${4 + i * 7} 100v-${i % 3 === 0 ? 30 : 19}`)
const constellations = "M15 35h1 M21 27h2 M33 33h1 M37 15h1 M56 11h1 M71 22h2 M87 38h1 M74 36h1 M17 57h1 M82 59h1"

type Props = { series: TrophySeries; p: Paint }

/** A miniature landscape cut into the lower half of the face, clipped by the mount. */
export function Engraving({ series, p }: Props) {
  const { accent, ink, ice } = p
  switch (series) {
    case "run":
      return (
        <G>
          <Path d="M-5 70Q28 78 110 48V110H-5Z" fill={ink} opacity={0.34} />
          <Path d={lanes} stroke={accent} strokeWidth={1.25} fill="none" />
          <Path d="M-4 32L22 18M-4 40L27 23M77 79L110 60" stroke={ice} strokeWidth={1.1} opacity={0.55} />
        </G>
      )
    case "ride":
      return (
        <G fill="none" stroke={accent}>
          <Path d={orbit} strokeWidth={1.25} opacity={0.78} />
          <Path d="M-8 30C-4 120 68 28 112 82" stroke={ice} strokeWidth={1.8} />
        </G>
      )
    case "lift":
      return (
        <G>
          <Path d="M-5 25H5L27 71H-5ZM105 25H95L73 71H105Z" fill={ink} opacity={0.35} />
          <Path d={plates} stroke={accent} strokeWidth={2.2} opacity={0.8} fill="none" />
          <Path d="M-8 56Q50 100 108 56" stroke={ice} strokeWidth={1.5} opacity={0.85} fill="none" />
        </G>
      )
    case "steps":
      return <Path d={contours} fill="none" stroke={accent} strokeWidth={1.35} opacity={0.85} />
    case "streak":
      return (
        <G>
          <Path d="M-8 105L4 36L22 77L24 59L41 81L64 68L62 81L106 22V108Z" fill={ink} opacity={0.54} />
          <Path d="M2 47L31 91L30 72L47 90L69 68L61 88L105 42L85 119H4Z" fill={accent} opacity={0.64} />
          <Path d="M10 82L19 67M69 88L103 33M79 44L87 28M22 34L15 19" stroke={ice} strokeWidth={1.4} />
        </G>
      )
    case "grade":
      return (
        <G>
          <Path d={grid} fill="none" stroke={accent} strokeWidth={1.1} opacity={0.82} />
          <Path d="M0 62H100" stroke={ice} strokeWidth={1} opacity={0.45} />
        </G>
      )
    case "log":
      return (
        <G>
          <Path d={ledger} stroke={accent} strokeWidth={3} opacity={0.7} />
          <Path d="M0 71H100M0 75H100" stroke={ice} strokeWidth={0.9} opacity={0.6} />
        </G>
      )
    case "sleep":
      return (
        <G>
          <Path d={constellations} stroke={ice} strokeWidth={1.5} strokeLinecap="round" />
          <Path d="M-2 74Q12 58 37 70T104 52V110H-2Z" fill={ink} opacity={0.68} />
          <Path d="M-5 51Q17 86 54 74T108 78V105H-5Z" fill={accent} opacity={0.55} />
          <Path d="M-5 51Q17 86 54 74T108 78" stroke={ice} strokeWidth={1.2} fill="none" />
        </G>
      )
    case "level":
      return (
        <G>
          <Path d="M-4 41L50 72L104 41V120H-4Z" fill={ink} />
          <Path d="M-4 49L50 80L104 49M-4 62L50 93L104 62" fill="none" stroke={accent} strokeWidth={4} opacity={0.68} />
        </G>
      )
    case "crew":
      return (
        <G fill="none" stroke={accent} strokeWidth={1.65}>
          <Circle cx={20} cy={98} r={35} />
          <Circle cx={50} cy={98} r={35} />
          <Circle cx={80} cy={98} r={35} />
          <Path d="M0 75Q50 60 100 75" stroke={ice} opacity={0.6} />
        </G>
      )
  }
}
