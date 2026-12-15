/**
 * The materials every trophy is made of: the tier's metal, the series' enamel and ribbon, wood or
 * lacquer for plinths and plaques, glass for crystals. A locked trophy is the same object in
 * gunmetal, greyed enamel and smoked glass. `PaintDefs` puts the gradients in an Svg's <Defs>;
 * the forms (./forms) refer to them by `paint.url(name)`.
 */
import { Defs, LinearGradient, RadialGradient, Stop } from "react-native-svg"

import { SERIES_META, type TrophyDefinition, type TrophyTier } from "@/lib/trophies"

export type Metal = { light: string; mid: string; dark: string; deep: string; glyph: string }

/** Each tier's metal, light to deep, and the colour its raised lettering takes. */
export const METALS: Record<TrophyTier | "locked", Metal> = {
  bronze: { light: "#ffd3a1", mid: "#d08850", dark: "#8f4f24", deep: "#4f2810", glyph: "#ffe2c0" },
  silver: { light: "#ffffff", mid: "#cfd6de", dark: "#8792a0", deep: "#3f4852", glyph: "#ffffff" },
  gold: { light: "#fff6c2", mid: "#f4c430", dark: "#b07d0a", deep: "#5c3d02", glyph: "#fff6c9" },
  platinum: { light: "#f6fdff", mid: "#bfe9ff", dark: "#76a2c4", deep: "#2c4a66", glyph: "#ffffff" },
  locked: { light: "#5d6670", mid: "#363d45", dark: "#1f242a", deep: "#0f1215", glyph: "#59626c" },
}

const LOCKED_RIBBON: [string, string, string] = ["#23282e", "#3a4149", "#4b535c"]
const LOCKED_ENAMEL = "#171b20"

/** Walnut for bronze to gold, black lacquer for platinum, slate while locked: light, mid, dark. */
const WOODS = {
  walnut: ["#8a5531", "#5a3319", "#2c180b"],
  lacquer: ["#3a4049", "#16191e", "#07080a"],
  locked: ["#2d3238", "#1b1e22", "#101215"],
} as const

export type Paint = {
  earned: boolean
  metal: Metal
  enamel: string
  ribbon: [string, string, string]
  wood: readonly [string, string, string]
  /** The tint of crystal glass. */
  glass: string
  platinum: boolean
  /** A gradient's reference, for a fill or stroke. */
  url: (name: GradientName) => string
}

export type GradientName = "metal" | "metalV" | "metalH" | "ball" | "bevel" | "enamel" | "gloss" | "satin" | "iris" | "wood" | "glass"

/** Mix two #rrggbb colours: t = 0 is a, 1 is b. */
export function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")
}

/** The paint for a trophy, earned or locked. `key` keeps gradient ids apart between drawings. */
export function paintFor(trophy: TrophyDefinition, earned: boolean, key: string): Paint {
  const series = SERIES_META[trophy.series]
  return {
    earned,
    metal: METALS[earned ? trophy.tier : "locked"],
    enamel: earned ? series.enamel : LOCKED_ENAMEL,
    ribbon: earned ? series.ribbon : LOCKED_RIBBON,
    wood: earned ? (trophy.tier === "platinum" ? WOODS.lacquer : WOODS.walnut) : WOODS.locked,
    glass: earned ? mix(series.enamel, "#ffffff", 0.35) : "#4a525c",
    platinum: earned && trophy.tier === "platinum",
    url: (name) => `url(#${name}${key})`,
  }
}

export function PaintDefs({ paint, id }: { paint: Paint; id: string }) {
  const { metal, enamel, wood, glass, earned } = paint
  const g = (name: GradientName) => `${name}${id}`
  return (
    <Defs>
      {/* Struck metal: lit from the top left, a second highlight round the far side. */}
      <LinearGradient id={g("metal")} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor={metal.light} />
        <Stop offset="0.24" stopColor={metal.mid} />
        <Stop offset="0.46" stopColor={metal.dark} />
        <Stop offset="0.64" stopColor={mix(metal.light, metal.mid, 0.35)} />
        <Stop offset="0.82" stopColor={metal.mid} />
        <Stop offset="1" stopColor={metal.deep} />
      </LinearGradient>
      <LinearGradient id={g("metalV")} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={metal.light} />
        <Stop offset="0.45" stopColor={metal.mid} />
        <Stop offset="1" stopColor={metal.deep} />
      </LinearGradient>
      {/* Turned metal (a cup's bowl, a stem): a cylinder's bands of light. */}
      <LinearGradient id={g("metalH")} x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor={metal.deep} />
        <Stop offset="0.16" stopColor={metal.dark} />
        <Stop offset="0.32" stopColor={metal.light} />
        <Stop offset="0.5" stopColor={metal.mid} />
        <Stop offset="0.78" stopColor={metal.dark} />
        <Stop offset="0.92" stopColor={mix(metal.mid, metal.light, 0.4)} />
        <Stop offset="1" stopColor={metal.deep} />
      </LinearGradient>
      <RadialGradient id={g("ball")} cx="0.36" cy="0.3" r="0.75">
        <Stop offset="0" stopColor={metal.light} />
        <Stop offset="0.35" stopColor={metal.mid} />
        <Stop offset="0.75" stopColor={metal.dark} />
        <Stop offset="1" stopColor={metal.deep} />
      </RadialGradient>
      <LinearGradient id={g("bevel")} x1="1" y1="1" x2="0" y2="0">
        <Stop offset="0" stopColor={metal.light} />
        <Stop offset="0.3" stopColor={metal.mid} />
        <Stop offset="0.7" stopColor={metal.dark} />
        <Stop offset="1" stopColor={metal.deep} />
      </LinearGradient>
      <RadialGradient id={g("enamel")} cx="0.42" cy="0.36" r="0.7">
        <Stop offset="0" stopColor={mix(enamel, "#ffffff", earned ? 0.32 : 0.06)} />
        <Stop offset="0.6" stopColor={enamel} />
        <Stop offset="1" stopColor={mix(enamel, "#000000", 0.45)} />
      </RadialGradient>
      <RadialGradient id={g("gloss")} cx="0.5" cy="0.5" r="0.5">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={earned ? 0.55 : 0.14} />
        <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
      </RadialGradient>
      <LinearGradient id={g("satin")} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={0.14} />
        <Stop offset="0.55" stopColor="#000000" stopOpacity={0} />
        <Stop offset="1" stopColor="#000000" stopOpacity={0.42} />
      </LinearGradient>
      <LinearGradient id={g("iris")} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#ff8ad8" stopOpacity={0.3} />
        <Stop offset="0.5" stopColor="#7cf2ff" stopOpacity={0.12} />
        <Stop offset="1" stopColor="#d9ff7a" stopOpacity={0.3} />
      </LinearGradient>
      <LinearGradient id={g("wood")} x1="0" y1="0" x2="0.35" y2="1">
        <Stop offset="0" stopColor={wood[0]} />
        <Stop offset="0.5" stopColor={wood[1]} />
        <Stop offset="1" stopColor={wood[2]} />
      </LinearGradient>
      <LinearGradient id={g("glass")} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={earned ? 0.75 : 0.25} />
        <Stop offset="0.4" stopColor={glass} stopOpacity={earned ? 0.5 : 0.35} />
        <Stop offset="1" stopColor={mix(glass, "#000000", 0.5)} stopOpacity={earned ? 0.75 : 0.6} />
      </LinearGradient>
    </Defs>
  )
}

/** A five-point star centred on (x, y), as polygon points. */
export function starPoints(x: number, y: number, r: number, inner = 0.45) {
  const points: string[] = []
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * inner
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    points.push(`${(x + radius * Math.cos(angle)).toFixed(2)},${(y + radius * Math.sin(angle)).toFixed(2)}`)
  }
  return points.join(" ")
}

/** Point on a circle, angle in degrees (0 is three o'clock, clockwise). */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}

/** An arc along a circle between two angles, in degrees, as path data. */
export function arcPath(cx: number, cy: number, r: number, from: number, to: number) {
  const [x0, y0] = polar(cx, cy, r, from)
  const [x1, y1] = polar(cx, cy, r, to)
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

/** Short ticks round a circle (a reeded or roped edge), as one path. */
export function ticks(cx: number, cy: number, outer: number, inner: number, count: number, slant = 0) {
  let d = ""
  for (let i = 0; i < count; i++) {
    const deg = (i / count) * 360
    const [x0, y0] = polar(cx, cy, outer, deg)
    const [x1, y1] = polar(cx, cy, inner, deg + slant)
    d += `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`
  }
  return d
}
