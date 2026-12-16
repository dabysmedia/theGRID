/** The mount carries the tier. The glass and the engraving carry the activity. */
import { Defs, LinearGradient, Stop } from "react-native-svg"

import { SERIES_META, type TrophyDefinition, type TrophyTier } from "@/lib/trophies"

type Metal = { light: string; mid: string; dark: string; deep: string }

export const METALS: Record<TrophyTier | "locked", Metal> = {
  bronze: { light: "#ffdab7", mid: "#c28a69", dark: "#6b4133", deep: "#2a1a19" },
  silver: { light: "#f5f8ff", mid: "#b5c1ce", dark: "#536071", deep: "#232b37" },
  gold: { light: "#fff2bd", mid: "#eabe66", dark: "#7f5b31", deep: "#362514" },
  platinum: { light: "#fcffff", mid: "#b3e2ff", dark: "#566a8c", deep: "#1d2a41" },
  locked: { light: "#8996a6", mid: "#495561", dark: "#27303a", deep: "#10151b" },
}

type Finish = "rim" | "side" | "glass" | "edge" | "satin"

/** Mix two six-digit hex colours. */
export function mix(a: string, b: string, t: number) {
  return "#" + [1, 3, 5].map((i) => {
    const x = parseInt(a.slice(i, i + 2), 16)
    const y = parseInt(b.slice(i, i + 2), 16)
    return Math.round(x + (y - x) * t).toString(16).padStart(2, "0")
  }).join("")
}

export function paintFor(trophy: TrophyDefinition, earned: boolean, id: string) {
  const series = SERIES_META[trophy.series]
  const accent = earned ? series.ribbon[1] : "#768392"
  const ink = earned ? series.enamel : "#586574"
  return {
    earned,
    metal: METALS[earned ? trophy.tier : "locked"],
    accent,
    ink,
    ice: mix(accent, "#ffffff", 0.62),
    url: (finish: Finish) => `url(#${finish}${id})`,
  }
}

export type Paint = ReturnType<typeof paintFor>

export function PaintDefs({ paint, id }: { paint: Paint; id: string }) {
  const { metal, accent, ink, ice, earned } = paint
  return (
    <Defs>
      <LinearGradient id={`rim${id}`} x1="0" y1="0" x2="0.75" y2="1">
        <Stop offset="0" stopColor={metal.dark} />
        <Stop offset="0.18" stopColor={metal.light} />
        <Stop offset="0.31" stopColor={metal.mid} />
        <Stop offset="0.52" stopColor={metal.deep} />
        <Stop offset="0.72" stopColor={metal.dark} />
        <Stop offset="0.87" stopColor={metal.light} />
        <Stop offset="1" stopColor={metal.mid} />
      </LinearGradient>
      <LinearGradient id={`side${id}`} x1="0" x2="1" y1="0" y2="0">
        <Stop offset="0" stopColor={metal.deep} />
        <Stop offset="0.14" stopColor={metal.mid} />
        <Stop offset="0.29" stopColor={metal.dark} />
        <Stop offset="0.67" stopColor={metal.deep} />
        <Stop offset="0.93" stopColor={metal.mid} />
        <Stop offset="1" stopColor={metal.deep} />
      </LinearGradient>
      <LinearGradient id={`glass${id}`} x1="0.22" y1="0" x2="0.72" y2="1">
        <Stop offset="0" stopColor={mix("#111920", ink, earned ? 0.53 : 0.32)} />
        <Stop offset="0.32" stopColor={mix("#0b1019", ink, 0.21)} />
        <Stop offset="0.62" stopColor="#0b1018" />
        <Stop offset="1" stopColor={mix("#0b1018", ink, earned ? 0.68 : 0.26)} />
      </LinearGradient>
      <LinearGradient id={`edge${id}`} x1="0" y1="0" x2="0.92" y2="1">
        <Stop offset="0" stopColor={ice} />
        <Stop offset="0.22" stopColor={accent} />
        <Stop offset="0.56" stopColor={mix("#0a1018", ink, 0.35)} />
        <Stop offset="0.81" stopColor={ink} />
        <Stop offset="1" stopColor={ice} />
      </LinearGradient>
      <LinearGradient id={`satin${id}`} x1="0.1" y1="0" x2="0.8" y2="1">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={0.24} />
        <Stop offset="0.34" stopColor="#ffffff" stopOpacity={0.04} />
        <Stop offset="0.345" stopColor="#ffffff" stopOpacity={0} />
        <Stop offset="0.85" stopColor="#ffffff" stopOpacity={0} />
        <Stop offset="1" stopColor={ice} stopOpacity={0.18} />
      </LinearGradient>
    </Defs>
  )
}
