import { Circle, ClipPath, Defs, G, Path, Rect } from "react-native-svg"

import { TIER_ORDER, type TrophyDefinition, type TrophyForm } from "@/lib/trophies"

import { Engraving } from "./Engraving"
import type { Paint } from "./paint"

export const BOX_W = 100
export const BOX_H = 120

// Coordinates in the common 100 × 120 box. The mount and lettering share this
// centre and diameter. Top and bottom also define the locked progress fill.
type Geometry = { top: number; bottom: number; pivot: number; diameter: number; outline: string }

function circle(y: number, r: number) {
  return `M50 ${y - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}Z`
}

export const FORM_GEOMETRY: Record<TrophyForm, Geometry> = {
  medal: { top: 5, bottom: 115, pivot: 73, diameter: 69, outline: circle(73, 36) },
  coin: { top: 21, bottom: 112, pivot: 65, diameter: 74, outline: circle(65, 38) },
  cup: { top: 12, bottom: 114, pivot: 46, diameter: 56, outline: "M17 17H83L77 49Q75 65 50 76Q25 65 23 49Z" },
  crest: { top: 13, bottom: 114, pivot: 59, diameter: 75, outline: "M50 19L87 29V63Q87 84 50 107Q13 84 13 63V29Z" },
  rosette: { top: 9, bottom: 115, pivot: 51, diameter: 64, outline: circle(51, 33) },
  plaque: { top: 14, bottom: 113, pivot: 56, diameter: 66, outline: "M29 20H82V83L72 93H18V31Z" },
  star: { top: 18, bottom: 114, pivot: 65, diameter: 57, outline: circle(65, 29) },
  crystal: { top: 6, bottom: 115, pivot: 57, diameter: 65, outline: "M65 15L81 40L70 94H30L19 34Z" },
  kettlebell: { top: 11, bottom: 114, pivot: 77, diameter: 59, outline: "M50 47C86 47 94 84 75 106H25C6 84 14 47 50 47Z" },
  chainring: { top: 17, bottom: 112, pivot: 64, diameter: 62, outline: circle(64, 32) },
  pin: { top: 19, bottom: 110, pivot: 60, diameter: 68, outline: "M50 24L85 43V80L50 103L15 80V43Z" },
}

function polar(y: number, r: number, turn: number) {
  const a = Math.PI * 2 * turn
  return `${(50 + r * Math.sin(a)).toFixed(2)} ${(y - r * Math.cos(a)).toFixed(2)}`
}

function repeat(count: number, draw: (i: number) => string) {
  return Array.from({ length: count }, (_, i) => draw(i)).join(" ")
}

const teeth = "M" + repeat(22, (i) =>
  [43, 47, 47, 43].map((r, k) => polar(64, r, (i + [0, 0.13, 0.55, 0.68][k]) / 22)).join(" ")
) + "Z"
const vents = repeat(11, (i) => `M${polar(64, 39.5, i / 11)}L${polar(64, 39.5, (i + 0.51) / 11)}`)
const compass = "M" + repeat(8, (i) => polar(65, i % 2 ? 41 : 48, i / 8) + " " + polar(65, 32, (i + 0.5) / 8)) + "Z"
const facets = repeat(8, (i) => `M50 65L${polar(65, i % 2 ? 41 : 48, i / 8)}L${polar(65, 32, (i + 0.5) / 8)}Z`)
const flutes = repeat(16, (i) => `M${polar(51, 34, i / 16)}L${polar(51, 42, (i + 0.24) / 16)}L${polar(51, 41, (i + 0.86) / 16)}L50 51Z`)
const knurl = repeat(64, (i) => `M${polar(65, 41.2, i / 64)}L${polar(65, 44.4, (i + 0.22) / 64)}`)

function Base({ p }: { p: Paint }) {
  return (
    <G>
      <Path d="M24 99H76L85 108V115H15V108Z" fill={p.url("side")} />
      <Path d="M24 99H76L82 105H18Z" fill={p.url("rim")} />
      <Path d="M16 108H84V114H16Z" fill="#0c111a" />
      <Path d="M24 108H76" stroke={p.accent} strokeWidth={1.4} />
    </G>
  )
}

/** Hardware behind the glass. Hollow sections stay open to the light behind the object. */
function Mount({ form, p }: { form: TrophyForm; p: Paint }) {
  const rim = p.url("rim")
  const edge = p.url("edge")
  const side = p.url("side")
  switch (form) {
    case "medal":
      return (
        <G>
          <Path d="M11 5H36L58 37H35Z" fill={p.url("glass")} />
          <Path d="M20 5L43 37" stroke={p.accent} strokeWidth={3} />
          <Path d="M89 5H64L42 37H65Z" fill={edge} />
          <Path d="M80 5L57 37M73 5L50 37" stroke="#111823" strokeWidth={3} />
          <Rect x={34} y={29} width={32} height={9} rx={2.5} fill={side} stroke={rim} strokeWidth={1.5} />
          <Circle cx={50} cy={73} r={42} fill={rim} />
          <Circle cx={50} cy={73} r={39.4} fill="#0c121a" />
        </G>
      )
    case "coin":
      return (
        <G>
          <Circle cx={50} cy={66} r={45} fill={rim} />
          <Path d={knurl} stroke={p.metal.deep} strokeWidth={1.25} opacity={0.72} />
          <Circle cx={50} cy={65} r={40} fill="#141920" />
        </G>
      )
    case "cup":
      return (
        <G>
          <Path d="M30 24H5Q7 58 37 62M70 24H95Q93 58 63 62" stroke={rim} strokeWidth={7} fill="none" />
          <Path d="M30 22H5Q7 56 37 60M70 22H95Q93 56 63 60" stroke={p.metal.light} strokeWidth={0.9} fill="none" />
          <Path d="M33 65H67L56 79L61 97L71 102H29L39 97L44 79Z" fill={side} />
          <Path d="M47 78H53L52 98H48Z" fill={edge} />
          <Base p={p} />
          <Path d="M11 12H89L82 51Q78 70 50 81Q22 70 18 51Z" fill={rim} />
          <Path d="M11 13H89" stroke={p.metal.light} strokeWidth={1.5} />
        </G>
      )
    case "crest":
      return (
        <G>
          <Path d="M50 13L93 25V62Q93 88 50 114Q7 88 7 62V25Z" fill={rim} />
          <Path d="M7 25L50 13L93 25L50 28Z" fill={p.metal.light} opacity={0.6} />
          <Path d="M7 25L17 32V83L7 62ZM93 25L83 32V83L93 62Z" fill={side} />
        </G>
      )
    case "rosette":
      return (
        <G>
          <Path d="M28 62H72L81 107L54 115L50 86L46 115L19 107Z" fill={p.url("glass")} />
          <Path d="M33 80L26 109M67 80L74 109" stroke={p.accent} strokeWidth={3} />
          <Path d={flutes} fill={rim} stroke={p.metal.deep} strokeWidth={1} />
        </G>
      )
    case "plaque":
      return (
        <G>
          <Path d="M26 14H88V97L73 112H12V28Z" fill={rim} />
          <Path d="M16 91H83L70 107H16Z" fill="#111820" />
          <Path d="M22 101H64" stroke={p.accent} strokeWidth={1.5} />
          <Path d="M69 103L73 99M74 103L78 99" stroke={p.metal.mid} strokeWidth={1.5} />
        </G>
      )
    case "star":
      return (
        <G>
          <Path d={compass} fill={side} stroke={rim} strokeWidth={1} />
          <Path d={facets} fill={rim} />
          <Circle cx={50} cy={65} r={32} fill="none" stroke={edge} strokeWidth={1.1} />
        </G>
      )
    case "crystal":
      return (
        <G>
          <Path d="M67 5L91 38L75 101H25L9 29Z" fill={edge} stroke={rim} strokeWidth={1.2} />
          <Path d="M9 29L67 5L19 34L29 98ZM91 38L81 40L71 98Z" fill={p.ice} opacity={0.65} />
          <Path d="M67 5L91 38L81 40Z" fill={p.metal.light} opacity={0.47} />
          <Path d="M25 101L30 94H70L75 101Z" fill={p.ice} />
          <Path d="M67 5L65 15L81 40L91 38Z" fill={side} opacity={0.58} />
          <Base p={p} />
        </G>
      )
    case "kettlebell":
      return (
        <G>
          <Path d="M29 58L21 37Q13 17 35 17H65Q87 17 79 37L71 58" stroke={side} strokeWidth={13} fill="none" />
          <Path d="M23 53L16 35Q9 12 35 12H65Q91 12 84 35L77 53" stroke={rim} strokeWidth={2} fill="none" />
          <Path d="M32 17H68" stroke="#131920" strokeWidth={10} />
          <Path d="M35 17H65" stroke={p.accent} strokeDasharray="1 2" strokeWidth={7} opacity={0.75} />
          <Path d="M50 40C92 40 103 88 79 113H21C-3 88 8 40 50 40Z" fill={rim} />
          <Path d="M50 42C90 42 99 87 77 111H23C1 87 10 42 50 42Z" fill="#171c22" />
        </G>
      )
    case "chainring":
      return (
        <G>
          <Path d={teeth} fill={rim} />
          <Path d={vents} stroke="#090e15" strokeWidth={4.5} strokeLinecap="round" />
          <Circle cx={50} cy={64} r={35.5} fill={side} />
          <Circle cx={50} cy={64} r={36} stroke={p.metal.deep} strokeWidth={1.1} fill="none" />
        </G>
      )
    case "pin":
      return <Path d="M50 18L91 39V83L50 110L9 83V39Z" fill={rim} />
  }
}

export function TrophyFormArt({ trophy, p, uid }: { trophy: TrophyDefinition; p: Paint; uid: string }) {
  const { outline, pivot, diameter } = FORM_GEOMETRY[trophy.form]
  const rank = TIER_ORDER[trophy.tier]
  const marks = repeat(rank, (i) => `M${49 + (i - (rank - 1) / 2) * 6} 86l2 -6`)
  const horizon = trophy.series === "grade" || trophy.series === "crew" ? 9 : 3
  const clip = `face${uid}`
  return (
    <G>
      <Defs>
        <ClipPath id={clip}>
          <Path d={outline} />
        </ClipPath>
      </Defs>
      <Mount form={trophy.form} p={p} />
      <Path d={outline} stroke="#090c11" strokeWidth={4} fill={p.url("glass")} />
      <G clipPath={`url(#${clip})`}>
        <G transform={`translate(50 ${pivot}) scale(${diameter / 100}) translate(-50 -50)`}>
          <G transform={`translate(0 ${horizon})`}>
            <Engraving series={trophy.series} p={p} />
          </G>
          <Path d="M31 77H69L65 89H35Z" fill="#080d14" opacity={0.78} />
          <Path d={marks} stroke={p.metal.light} strokeWidth={3.3} />
        </G>
        <Path d={outline} fill={p.url("satin")} />
        <Path d={outline} stroke="#030810" strokeWidth={7} strokeOpacity={0.24} fill="none" />
      </G>
      <Path d={outline} fill="none" stroke={p.url("edge")} strokeWidth={1.3} />
    </G>
  )
}
