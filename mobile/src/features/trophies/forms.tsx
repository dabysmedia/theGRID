/**
 * The trophy forms, each drawn in the same 100 × 120 box, standing on (or hanging to) its foot:
 * a race medal on its ribbon, a cup on a plinth, a challenge coin, a heraldic crest, a prize
 * rosette, a plaque, a faceted star, a crystal on a base, a kettlebell, a chainring, an enamel
 * pin. Each leaves a face (`FORM_GEOMETRY[form].face`) where Trophy strikes the lettering or icon.
 */
import { Fragment, type ReactNode } from "react"
import { Circle, ClipPath, Defs, Ellipse, G, Path, Polygon, Rect, Text as SvgText, TextPath } from "react-native-svg"

import { SERIES_META, TIER_ORDER, type TrophyDefinition, type TrophyForm } from "@/lib/trophies"

import { arcPath, mix, polar, starPoints, ticks, type Paint } from "~/features/trophies/paint"
import { kellySlab } from "~/ui/Text"

export const BOX_W = 100
export const BOX_H = 120

/**
 * Where each form puts its lettering (`face`: a circle in the box, and what it's struck into:
 * raised metal on enamel, engraved into metal, or etched in glass), how far it reaches up and
 * down (a locked one fills with metal over that span as it gets closer), and where it turns in
 * the hand.
 */
export type FaceKind = "enamel" | "metal" | "glass"
export const FORM_GEOMETRY: Record<
  TrophyForm,
  { face: { cx: number; cy: number; r: number; kind: FaceKind }; top: number; bottom: number; pivot: number }
> = {
  medal: { face: { cx: 50, cy: 74, r: 32, kind: "enamel" }, top: 32, bottom: 116, pivot: 74 },
  cup: { face: { cx: 50, cy: 34, r: 12.5, kind: "enamel" }, top: 7, bottom: 117, pivot: 62 },
  coin: { face: { cx: 50, cy: 60, r: 25, kind: "metal" }, top: 15, bottom: 111, pivot: 62 },
  crest: { face: { cx: 50, cy: 52, r: 21, kind: "enamel" }, top: 6, bottom: 112, pivot: 58 },
  rosette: { face: { cx: 50, cy: 46, r: 15.5, kind: "enamel" }, top: 1, bottom: 118, pivot: 52 },
  plaque: { face: { cx: 50, cy: 37, r: 16.5, kind: "enamel" }, top: 6, bottom: 116, pivot: 61 },
  star: { face: { cx: 50, cy: 64, r: 13, kind: "enamel" }, top: 16, bottom: 103, pivot: 62 },
  crystal: { face: { cx: 50, cy: 60, r: 13, kind: "glass" }, top: 3, bottom: 117, pivot: 60 },
  kettlebell: { face: { cx: 50, cy: 80, r: 15.5, kind: "enamel" }, top: 20, bottom: 112, pivot: 72 },
  chainring: { face: { cx: 50, cy: 62, r: 15.5, kind: "enamel" }, top: 18, bottom: 106, pivot: 62 },
  pin: { face: { cx: 50, cy: 60, r: 22, kind: "enamel" }, top: 14, bottom: 106, pivot: 60 },
}

type FormProps = { p: Paint; trophy: TrophyDefinition; uid: string }

/** The tier's stars (one for bronze to four for platinum) along a line or an arc. */
function TierStars({ p, trophy, at }: { p: Paint; trophy: TrophyDefinition; at: (i: number, count: number) => [number, number, number] }) {
  const count = TIER_ORDER[trophy.tier]
  return (
    <G opacity={p.earned ? 0.95 : 0.5}>
      {Array.from({ length: count }, (_, i) => {
        const [x, y, r] = at(i, count)
        return <Polygon key={i} points={starPoints(x, y, r)} fill={p.metal.light} />
      })}
    </G>
  )
}

/** A soft shadow under whatever stands or hangs here. */
function Shadow({ cx, cy, rx, ry }: { cx: number; cy: number; rx: number; ry: number }) {
  return <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#000" opacity={0.28} />
}

// ─── Race medal ──────────────────────────────────────────────────────────────────────────────

function Strap({ top, bottom, height, p, shade }: { top: [number, number]; bottom: [number, number]; height: number; p: Paint; shade: number }) {
  const stops = [0, 0.16, 0.38, 0.62, 0.84, 1]
  const fills = [p.ribbon[0], p.ribbon[1], p.ribbon[2], p.ribbon[1], p.ribbon[0]]
  const at = (edge: [number, number], f: number) => edge[0] + (edge[1] - edge[0]) * f
  const outline = `${top[0]},-2 ${top[1]},-2 ${bottom[1]},${height} ${bottom[0]},${height}`
  return (
    <G>
      {fills.map((fill, i) => (
        <Polygon
          key={i}
          points={`${at(top, stops[i])},-2 ${at(top, stops[i + 1])},-2 ${at(bottom, stops[i + 1])},${height} ${at(bottom, stops[i])},${height}`}
          fill={fill}
        />
      ))}
      <Polygon points={outline} fill={p.url("satin")} />
      {shade > 0 ? <Polygon points={outline} fill="#000" opacity={shade} /> : null}
    </G>
  )
}

function MedalForm({ p, trophy }: FormProps) {
  const R = 42
  const cy = 74
  const ribbonH = 24
  const faceR = R - 8.5
  return (
    <G>
      <Strap top={[60, 92]} bottom={[42, 62]} height={ribbonH + 2} p={p} shade={0.32} />
      <Strap top={[8, 40]} bottom={[38, 58]} height={ribbonH + 2} p={p} shade={0} />
      <Circle cx={50} cy={ribbonH + 7} r={4.6} stroke={p.metal.dark} strokeWidth={2.6} fill="none" />
      <Circle cx={50} cy={ribbonH + 7} r={4.6} stroke={p.metal.light} strokeWidth={0.9} fill="none" opacity={0.7} />
      <Rect x={33} y={ribbonH - 2} width={34} height={7} rx={3.2} fill={p.url("metalV")} />
      <Rect x={35} y={ribbonH - 1.2} width={30} height={1.4} rx={0.7} fill="#ffffff" opacity={p.earned ? 0.5 : 0.12} />

      <Circle cx={51} cy={cy + 3.2} r={R + 1.2} fill="#000" opacity={0.16} />
      <Circle cx={50.5} cy={cy + 1.8} r={R + 0.4} fill="#000" opacity={0.24} />
      <Circle cx={50} cy={cy} r={R} fill={p.url("metal")} />
      <Path d={ticks(50, cy, R - 0.6, R - 3.4, 72)} stroke={p.metal.deep} strokeWidth={0.8} opacity={p.earned ? 0.32 : 0.4} />
      <Circle cx={50} cy={cy} r={R - 4.6} fill={p.url("bevel")} />
      <Circle cx={50} cy={cy} r={faceR} fill={p.url("enamel")} />
      <G opacity={p.earned ? 0.07 : 0.04}>
        {Array.from({ length: 10 }, (_, i) => (
          <Circle key={i} cx={50} cy={cy} r={4 + i * 3} stroke="#ffffff" strokeWidth={0.6} fill="none" />
        ))}
      </G>
      <Circle cx={50} cy={cy} r={faceR} stroke={p.metal.light} strokeWidth={1.3} fill="none" opacity={0.9} />
      <TierStars
        p={p}
        trophy={trophy}
        at={(i, count) => {
          const [x, y] = polar(50, cy, faceR - 6.2, 90 + (i - (count - 1) / 2) * 10)
          return [x, y, 2.5]
        }}
      />
      {p.platinum ? <Circle cx={50} cy={cy} r={R} fill={p.url("iris")} /> : null}
      <Ellipse cx={36} cy={cy - 17} rx={28} ry={17} fill={p.url("gloss")} transform={`rotate(-32 36 ${cy - 17})`} />
      <Path d={arcPath(50, cy, R - 1.1, 196, 286)} stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" fill="none" opacity={p.earned ? 0.75 : 0.18} />
    </G>
  )
}

// ─── Cup on a plinth ─────────────────────────────────────────────────────────────────────────

function CupForm({ p, trophy }: FormProps) {
  return (
    <G>
      <Shadow cx={50} cy={117} rx={40} ry={3} />
      {/* The plinth: two steps of wood (or lacquer), a brass plate on the front. */}
      <Rect x={13} y={99} width={74} height={18} rx={2} fill={p.url("wood")} />
      <Rect x={13} y={99} width={74} height={1.6} fill="#ffffff" opacity={0.14} />
      <Rect x={22} y={88} width={56} height={12} rx={1.6} fill={p.url("wood")} />
      <Rect x={22} y={88} width={56} height={1.4} fill="#ffffff" opacity={0.16} />
      <Rect x={33} y={103} width={34} height={10} rx={1} fill={p.url("metalV")} />
      <Rect x={33} y={103} width={34} height={10} rx={1} fill="none" stroke={p.metal.deep} strokeWidth={0.6} opacity={0.6} />
      <TierStars p={p} trophy={trophy} at={(i, count) => [50 + (i - (count - 1) / 2) * 6.5, 108, 2.2]} />
      {/* Foot, stem and knot, turned on a lathe. */}
      <Path d="M30 89 L70 89 L63 80 L37 80 Z" fill={p.url("metalH")} />
      <Rect x={36} y={78} width={28} height={3} rx={1.4} fill={p.url("metalV")} />
      <Rect x={45.5} y={62} width={9} height={17} fill={p.url("metalH")} />
      <Ellipse cx={50} cy={70} rx={7.5} ry={3.6} fill={p.url("metalH")} />
      {/* Handles, then the bowl over their ends. */}
      <Path d="M22 20 C 4 18, 4 46, 29 50" stroke={p.url("metal")} strokeWidth={5.2} fill="none" strokeLinecap="round" />
      <Path d="M78 20 C 96 18, 96 46, 71 50" stroke={p.url("metal")} strokeWidth={5.2} fill="none" strokeLinecap="round" />
      <Path d="M22 20 C 8 19, 8 44, 29 48.5" stroke="#ffffff" strokeWidth={1} fill="none" opacity={p.earned ? 0.45 : 0.12} />
      <Path d="M17 11 C 17 44, 33 63, 50 64 C 67 63, 83 44, 83 11 Z" fill={p.url("metalH")} />
      <Ellipse cx={50} cy={11} rx={33} ry={5} fill={p.url("metalV")} />
      <Ellipse cx={50} cy={11.4} rx={29.5} ry={3.4} fill={p.metal.deep} />
      <Ellipse cx={50} cy={12.6} rx={26} ry={2} fill="#000" opacity={0.35} />
      {/* The series' badge on the bowl. */}
      <Ellipse cx={50} cy={34} rx={15} ry={16} fill={p.url("metal")} />
      <Ellipse cx={50} cy={34} rx={12.6} ry={13.6} fill={p.url("enamel")} />
      <Ellipse cx={50} cy={34} rx={12.6} ry={13.6} fill="none" stroke={p.metal.light} strokeWidth={0.8} opacity={0.8} />
      {p.platinum ? <Path d="M17 11 C 17 44, 33 63, 50 64 C 67 63, 83 44, 83 11 Z" fill={p.url("iris")} /> : null}
      <Path d="M25 17 C 25 36, 31 49, 40 57" stroke="#ffffff" strokeWidth={2.6} strokeLinecap="round" fill="none" opacity={p.earned ? 0.5 : 0.12} />
    </G>
  )
}

// ─── Challenge coin ──────────────────────────────────────────────────────────────────────────

function CoinForm({ p, trophy, uid }: FormProps) {
  const cx = 50
  const cy = 60
  const R = 45
  const band = R - 11.5
  const ring = `coinring${uid}`
  const label = `${SERIES_META[trophy.series].label.toUpperCase()} · THEGRID ·`
  return (
    <G>
      <Shadow cx={50} cy={110} rx={38} ry={3} />
      {/* Its thickness, showing under the face. */}
      <Circle cx={cx} cy={cy + 5} r={R} fill={p.metal.deep} />
      <Path d={ticks(cx, cy + 5, R, R - 1.6, 90)} stroke={p.metal.dark} strokeWidth={0.9} />
      <Circle cx={cx} cy={cy} r={R} fill={p.url("metal")} />
      {/* A roped edge. */}
      <Path d={ticks(cx, cy, R - 0.8, R - 4.6, 64, 5)} stroke={p.metal.deep} strokeWidth={1.1} opacity={p.earned ? 0.45 : 0.5} />
      <Circle cx={cx} cy={cy} r={R - 5.6} fill={p.url("enamel")} />
      <Circle cx={cx} cy={cy} r={R - 5.6} fill="none" stroke={p.metal.light} strokeWidth={0.9} opacity={0.8} />
      <Defs>
        <Path id={ring} d={`M ${cx - band} ${cy} A ${band} ${band} 0 1 1 ${cx + band} ${cy} A ${band} ${band} 0 1 1 ${cx - band} ${cy}`} />
      </Defs>
      <SvgText fill={p.metal.light} fontSize={6.2} fontFamily={kellySlab} letterSpacing={0.9} opacity={p.earned ? 0.95 : 0.55}>
        <TextPath href={`#${ring}`} startOffset="25%" textAnchor="middle">
          {label}
        </TextPath>
      </SvgText>
      <TierStars
        p={p}
        trophy={trophy}
        at={(i, count) => {
          const [x, y] = polar(cx, cy, band, 90 + (i - (count - 1) / 2) * 11)
          return [x, y, 2.6]
        }}
      />
      {/* The raised centre, the number cut into it. */}
      <Circle cx={cx} cy={cy + 1} r={R - 17} fill="#000" opacity={0.3} />
      <Circle cx={cx} cy={cy} r={R - 17} fill={p.url("ball")} />
      <Circle cx={cx} cy={cy} r={R - 20} fill="none" stroke={p.metal.deep} strokeWidth={0.7} opacity={0.5} />
      {p.platinum ? <Circle cx={cx} cy={cy} r={R} fill={p.url("iris")} /> : null}
      <Path d={arcPath(cx, cy, R - 1.2, 200, 280)} stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" fill="none" opacity={p.earned ? 0.7 : 0.15} />
    </G>
  )
}

// ─── Heraldic crest ──────────────────────────────────────────────────────────────────────────

const SHIELD = "M16 14 L84 14 L84 48 C84 78 66 96 50 106 C34 96 16 78 16 48 Z"
const SHIELD_IN = "M22 20 L78 20 L78 48 C78 73 63 88 50 97 C37 88 22 73 22 48 Z"

/** One branch of the laurel, up one side of the shield from its foot: a stem and its leaves. */
function Leaves({ p, side }: { p: Paint; side: 1 | -1 }) {
  const cx = 50
  const cy = 56
  const r = 44
  // Angles round the shield's middle: 90° is straight down; the left branch climbs from 104° to 206°.
  const at = (t: number) => (side === -1 ? 104 + t * 102 : 76 - t * 102)
  const leaves = Array.from({ length: 7 }, (_, i) => {
    const deg = at(0.04 + (i / 6) * 0.92)
    const [x, y] = polar(cx, cy, r, deg)
    // Along the stem, leaning out from it.
    const rot = deg + (side === -1 ? 28 : -28)
    const size = 1 - i * 0.05
    return { x, y, rot, size }
  })
  const [sx, sy] = polar(cx, cy, r, at(0))
  const [ex, ey] = polar(cx, cy, r, at(1))
  return (
    <G>
      <Path d={`M${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 0 ${side === -1 ? 1 : 0} ${ex.toFixed(2)} ${ey.toFixed(2)}`} stroke={p.metal.dark} strokeWidth={1.2} fill="none" />
      {leaves.map(({ x, y, rot, size }, i) => (
        <Ellipse key={i} cx={x} cy={y} rx={2.7 * size} ry={6.4 * size} fill={p.url("metal")} stroke={p.metal.deep} strokeWidth={0.4} transform={`rotate(${rot} ${x} ${y})`} />
      ))}
    </G>
  )
}

function CrestForm({ p, trophy }: FormProps) {
  return (
    <G>
      <Shadow cx={50} cy={112} rx={30} ry={2.6} />
      <Leaves p={p} side={-1} />
      <Leaves p={p} side={1} />
      <Path d={SHIELD} fill="#000" opacity={0.3} transform="translate(1 2)" />
      <Path d={SHIELD} fill={p.url("metal")} />
      <Path d={SHIELD_IN} fill={p.url("enamel")} />
      {/* Party per pale: the right half catches the light. */}
      <Path d="M50 20 L78 20 L78 48 C78 73 63 88 50 97 Z" fill="#ffffff" opacity={p.earned ? 0.1 : 0.03} />
      <Path d={SHIELD_IN} fill="none" stroke={p.metal.light} strokeWidth={1} opacity={0.75} />
      <TierStars p={p} trophy={trophy} at={(i, count) => [50 + (i - (count - 1) / 2) * 7, 7, 2.6]} />
      {/* The banner across its foot. */}
      <Path d="M24 88 L10 90 L15 95.5 L10 101 L24 99 Z" fill={mix(p.ribbon[0], "#000000", 0.25)} />
      <Path d="M76 88 L90 90 L85 95.5 L90 101 L76 99 Z" fill={mix(p.ribbon[0], "#000000", 0.25)} />
      <Path d="M20 85 L80 85 L80 97 C66 94 34 94 20 97 Z" fill={p.ribbon[1]} />
      <Path d="M20 85 L80 85 L80 87 L20 87 Z" fill={p.ribbon[2]} opacity={0.7} />
      <Path d="M20 85 L80 85 L80 97 C66 94 34 94 20 97 Z" fill={p.url("satin")} />
      {p.platinum ? <Path d={SHIELD} fill={p.url("iris")} /> : null}
      <Path d="M19 17 L46 17" stroke="#ffffff" strokeWidth={1.2} strokeLinecap="round" opacity={p.earned ? 0.6 : 0.15} />
      <Path d="M19 17 L19 48 C19 60 23 70 28 77" stroke="#ffffff" strokeWidth={1.2} strokeLinecap="round" fill="none" opacity={p.earned ? 0.45 : 0.1} />
    </G>
  )
}

// ─── Prize rosette ───────────────────────────────────────────────────────────────────────────

/** Pleats round a ring, alternate ones in shade: two paths. */
function pleats(cx: number, cy: number, outer: number, inner: number, count: number) {
  let lit = ""
  let shade = ""
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * 360
    const a1 = ((i + 1) / count) * 360
    const [x0, y0] = polar(cx, cy, inner, a0)
    const [x1, y1] = polar(cx, cy, outer, a0 + (a1 - a0) * 0.15)
    const [x2, y2] = polar(cx, cy, outer + 1.6, (a0 + a1) / 2)
    const [x3, y3] = polar(cx, cy, outer, a1 - (a1 - a0) * 0.15)
    const [x4, y4] = polar(cx, cy, inner, a1)
    const d = `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}Q${x2.toFixed(2)} ${y2.toFixed(2)} ${x3.toFixed(2)} ${y3.toFixed(2)}L${x4.toFixed(2)} ${y4.toFixed(2)}Z`
    if (i % 2 === 0) lit += d
    else shade += d
  }
  return { lit, shade }
}

function RosetteForm({ p, trophy }: FormProps) {
  const cx = 50
  const cy = 46
  const outer = pleats(cx, cy, 43, 26, 30)
  const inner = pleats(cx, cy, 30, 18, 24)
  return (
    <G>
      {/* Two tails, V-cut. */}
      <Polygon points="38,52 52,56 45,118 38.5,111 31,116" fill={mix(p.ribbon[1], "#000000", 0.18)} />
      <Polygon points="48,56 62,52 69,116 61.5,111 55,118" fill={p.ribbon[1]} />
      <Polygon points="41,52 44,53 37,113 35,114" fill={p.ribbon[2]} opacity={0.75} />
      <Polygon points="56,53 59,52 66,113 64,112" fill={p.ribbon[2]} opacity={0.75} />
      <Polygon points="38,52 52,56 45,118 38.5,111 31,116" fill={p.url("satin")} />
      <Polygon points="48,56 62,52 69,116 61.5,111 55,118" fill={p.url("satin")} />
      <Circle cx={cx + 1} cy={cy + 2} r={44} fill="#000" opacity={0.25} />
      <Path d={outer.lit} fill={p.ribbon[1]} />
      <Path d={outer.shade} fill={mix(p.ribbon[1], "#000000", 0.28)} />
      <Path d={inner.lit} fill={p.ribbon[2]} />
      <Path d={inner.shade} fill={mix(p.ribbon[2], "#000000", 0.25)} />
      <Circle cx={cx} cy={cy} r={43} fill={p.url("satin")} opacity={0.6} />
      {/* The button. */}
      <Circle cx={cx} cy={cy + 1} r={21} fill="#000" opacity={0.3} />
      <Circle cx={cx} cy={cy} r={20.5} fill={p.url("metal")} />
      <Circle cx={cx} cy={cy} r={16.5} fill={p.url("enamel")} />
      <Circle cx={cx} cy={cy} r={16.5} fill="none" stroke={p.metal.light} strokeWidth={0.9} opacity={0.8} />
      <TierStars
        p={p}
        trophy={trophy}
        at={(i, count) => {
          const [x, y] = polar(cx, cy, 18.6, 90 + (i - (count - 1) / 2) * 16)
          return [x, y, 1.6]
        }}
      />
      {p.platinum ? <Circle cx={cx} cy={cy} r={20.5} fill={p.url("iris")} /> : null}
      <Path d={arcPath(cx, cy, 19.6, 200, 280)} stroke="#ffffff" strokeWidth={1.1} strokeLinecap="round" fill="none" opacity={p.earned ? 0.7 : 0.15} />
    </G>
  )
}

// ─── Plaque ──────────────────────────────────────────────────────────────────────────────────

function PlaqueForm({ p, trophy }: FormProps) {
  return (
    <G>
      <Rect x={13} y={8} width={76} height={110} rx={6} fill="#000" opacity={0.3} />
      <Rect x={12} y={6} width={76} height={110} rx={6} fill={p.url("wood")} />
      {/* The routed edge: lit along the top and left, dark along the bottom and right. */}
      <Rect x={16} y={10} width={68} height={102} rx={3.5} fill="none" stroke="#000" strokeWidth={1.2} opacity={0.35} />
      <Rect x={16.8} y={10.8} width={66.4} height={100.4} rx={3} fill="none" stroke="#ffffff" strokeWidth={0.6} opacity={0.12} />
      <Path d="M18 6.6 L82 6.6" stroke="#ffffff" strokeWidth={0.9} opacity={0.22} strokeLinecap="round" />
      {/* Grain. */}
      <Path d="M20 30 C 40 27, 60 33, 80 29 M20 62 C 38 65, 62 59, 80 63 M20 104 C 42 101, 58 106, 80 103" stroke="#000" strokeWidth={0.5} opacity={0.18} fill="none" />
      {/* The medallion. */}
      <Circle cx={50.5} cy={38.5} r={21} fill="#000" opacity={0.35} />
      <Circle cx={50} cy={37} r={21} fill={p.url("metal")} />
      <Path d={ticks(50, 37, 20.4, 18.4, 48)} stroke={p.metal.deep} strokeWidth={0.6} opacity={0.4} />
      <Circle cx={50} cy={37} r={17} fill={p.url("enamel")} />
      <Circle cx={50} cy={37} r={17} fill="none" stroke={p.metal.light} strokeWidth={0.8} opacity={0.8} />
      {/* The engraved plate, screwed on. */}
      <Rect x={22} y={70} width={56} height={28} rx={1.6} fill={p.url("metalV")} />
      <Rect x={22} y={70} width={56} height={28} rx={1.6} fill="none" stroke={p.metal.deep} strokeWidth={0.6} opacity={0.6} />
      <Rect x={23} y={70.8} width={54} height={1} fill="#ffffff" opacity={p.earned ? 0.6 : 0.15} />
      {[
        [25.5, 73.5],
        [74.5, 73.5],
        [25.5, 94.5],
        [74.5, 94.5],
      ].map(([x, y]) => (
        <Fragment key={`${x}${y}`}>
          <Circle cx={x} cy={y} r={1.4} fill={p.metal.deep} />
          <Path d={`M${x - 0.9} ${y - 0.9}L${x + 0.9} ${y + 0.9}`} stroke={p.metal.light} strokeWidth={0.4} />
        </Fragment>
      ))}
      <TierStars p={p} trophy={trophy} at={(i, count) => [50 + (i - (count - 1) / 2) * 6.5, 106, 2.2]} />
      {p.platinum ? <Circle cx={50} cy={37} r={21} fill={p.url("iris")} /> : null}
      <Ellipse cx={42} cy={29} rx={10} ry={6} fill={p.url("gloss")} transform="rotate(-30 42 29)" />
    </G>
  )
}

// ─── Faceted star ────────────────────────────────────────────────────────────────────────────

function StarForm({ p, trophy }: FormProps) {
  const cx = 50
  const cy = 64
  const R = 47
  const r = 21
  const points = Array.from({ length: 10 }, (_, i) => polar(cx, cy, i % 2 === 0 ? R : r, -90 + i * 36))
  // Each spike has two facets; light falls from the top left.
  const light = (-135 * Math.PI) / 180
  const facets = points.map((point, i) => {
    const next = points[(i + 1) % 10]
    const mid = Math.atan2((point[1] + next[1]) / 2 - cy, (point[0] + next[0]) / 2 - cx)
    const lit = (Math.cos(mid - light) + 1) / 2
    // The facet's slope: the side leaning into the light gets more of it.
    const bias = i % 2 === 0 ? 0.12 : -0.12
    const t = Math.max(0, Math.min(1, lit * 0.85 + bias + 0.05))
    const fill = t > 0.5 ? mix(p.metal.mid, p.metal.light, (t - 0.5) * 2) : mix(p.metal.deep, p.metal.mid, t * 2)
    return { d: `${cx},${cy} ${point[0].toFixed(2)},${point[1].toFixed(2)} ${next[0].toFixed(2)},${next[1].toFixed(2)}`, fill }
  })
  const outline = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ")
  return (
    <G>
      <Shadow cx={50} cy={104} rx={30} ry={2.6} />
      <Polygon points={outline} fill="#000" opacity={0.3} transform="translate(1 2)" />
      {facets.map((facet, i) => (
        <Polygon key={i} points={facet.d} fill={facet.fill} />
      ))}
      <Polygon points={outline} fill="none" stroke={p.metal.deep} strokeWidth={0.8} strokeLinejoin="round" opacity={0.7} />
      {p.platinum ? <Polygon points={outline} fill={p.url("iris")} /> : null}
      <Circle cx={cx} cy={cy + 1} r={17.5} fill="#000" opacity={0.3} />
      <Circle cx={cx} cy={cy} r={17} fill={p.url("metal")} />
      <Circle cx={cx} cy={cy} r={13.5} fill={p.url("enamel")} />
      <Circle cx={cx} cy={cy} r={13.5} fill="none" stroke={p.metal.light} strokeWidth={0.8} opacity={0.8} />
      <TierStars
        p={p}
        trophy={trophy}
        at={(i, count) => {
          const [x, y] = polar(cx, cy, 15.3, 90 + (i - (count - 1) / 2) * 17)
          return [x, y, 1.4]
        }}
      />
    </G>
  )
}

// ─── Crystal on a base ───────────────────────────────────────────────────────────────────────

function CrystalForm({ p, trophy }: FormProps) {
  const left = "50,3 28,26 31,97 43,97 45,31"
  const front = "50,3 45,31 43,97 57,97 55,31"
  const right = "50,3 55,31 57,97 69,97 72,26"
  const all = "50,3 28,26 31,97 69,97 72,26"
  return (
    <G>
      <Shadow cx={50} cy={117} rx={32} ry={2.6} />
      {/* The base. */}
      <Rect x={22} y={99} width={56} height={18} rx={2} fill={p.url("metalV")} />
      <Rect x={22} y={99} width={56} height={1.4} fill="#ffffff" opacity={p.earned ? 0.6 : 0.15} />
      <Rect x={26} y={95} width={48} height={5} rx={1} fill={p.url("metalH")} />
      <TierStars p={p} trophy={trophy} at={(i, count) => [50 + (i - (count - 1) / 2) * 6.5, 108.5, 2.2]} />
      {/* The glass: three facets, lit from the left, its edges catching the light. */}
      <Polygon points={all} fill={p.url("glass")} />
      <Polygon points={left} fill="#000" opacity={0.18} />
      <Polygon points={front} fill="#ffffff" opacity={p.earned ? 0.1 : 0.04} />
      <Polygon points={right} fill="#ffffff" opacity={p.earned ? 0.22 : 0.06} />
      {p.platinum ? <Polygon points={all} fill={p.url("iris")} /> : null}
      <Path d="M50 3 L45 31 L43 97 M50 3 L55 31 L57 97 M28 26 L45 31 L55 31 L72 26" stroke="#ffffff" strokeWidth={0.7} fill="none" opacity={p.earned ? 0.55 : 0.18} />
      <Polygon points={all} fill="none" stroke="#ffffff" strokeWidth={0.9} strokeLinejoin="round" opacity={p.earned ? 0.7 : 0.25} />
      <Path d="M34 30 L36 88" stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" opacity={p.earned ? 0.4 : 0.1} />
      {p.earned ? <Polygon points={starPoints(62, 18, 3.4, 0.25)} fill="#ffffff" opacity={0.9} /> : null}
    </G>
  )
}

// ─── Kettlebell ──────────────────────────────────────────────────────────────────────────────

function KettlebellForm({ p, trophy }: FormProps) {
  const body = "M28.1 104 A34 34 0 1 1 71.9 104 Z"
  return (
    <G>
      <Shadow cx={50} cy={112} rx={30} ry={2.8} />
      <Path d="M31 62 C 25 20, 75 20, 69 62" stroke={p.metal.deep} strokeWidth={10} fill="none" strokeLinecap="round" />
      <Path d="M31 62 C 25 20, 75 20, 69 62" stroke={p.url("metal")} strokeWidth={8} fill="none" strokeLinecap="round" />
      <Path d="M30.5 52 C 28 28, 50 22, 62 27" stroke="#ffffff" strokeWidth={1.4} fill="none" strokeLinecap="round" opacity={p.earned ? 0.55 : 0.12} />
      <Path d={body} fill={p.url("ball")} />
      <Rect x={29} y={103} width={42} height={7} rx={2.4} fill={p.metal.dark} />
      <Rect x={29} y={103} width={42} height={1.2} fill={p.metal.light} opacity={0.4} />
      {/* The plate on its front. */}
      <Circle cx={50} cy={81} r={19} fill="#000" opacity={0.25} />
      <Circle cx={50} cy={80} r={19} fill={p.url("metal")} />
      <Circle cx={50} cy={80} r={15.8} fill={p.url("enamel")} />
      <Circle cx={50} cy={80} r={15.8} fill="none" stroke={p.metal.light} strokeWidth={0.8} opacity={0.8} />
      <TierStars
        p={p}
        trophy={trophy}
        at={(i, count) => {
          const [x, y] = polar(50, 80, 17.4, 90 + (i - (count - 1) / 2) * 17)
          return [x, y, 1.5]
        }}
      />
      {p.platinum ? <Path d={body} fill={p.url("iris")} /> : null}
      <Ellipse cx={36} cy={60} rx={9} ry={5} fill={p.url("gloss")} transform="rotate(-38 36 60)" />
    </G>
  )
}

// ─── Chainring ───────────────────────────────────────────────────────────────────────────────

function teeth(cx: number, cy: number, root: number, tip: number, count: number) {
  let d = ""
  for (let i = 0; i < count; i++) {
    const a = (i / count) * 360
    const step = 360 / count
    const pts = [
      polar(cx, cy, root, a),
      polar(cx, cy, tip, a + step * 0.28),
      polar(cx, cy, tip, a + step * 0.62),
      polar(cx, cy, root, a + step * 0.9),
    ]
    d += (i === 0 ? "M" : "L") + pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")
  }
  return d + "Z"
}

function ChainringForm({ p, trophy }: FormProps) {
  const cx = 50
  const cy = 62
  return (
    <G>
      <Shadow cx={50} cy={107} rx={34} ry={2.6} />
      <Path d={teeth(cx + 1, cy + 2, 39, 44, 32)} fill="#000" opacity={0.3} />
      <Path d={teeth(cx, cy, 39, 44, 32)} fill={p.url("metal")} />
      <Circle cx={cx} cy={cy} r={39} fill={p.url("bevel")} />
      {/* The cut-outs between the spider's arms show the enamel behind. */}
      <Circle cx={cx} cy={cy} r={31} fill={p.url("enamel")} />
      <Circle cx={cx} cy={cy} r={31} fill="none" stroke={p.metal.deep} strokeWidth={1.2} opacity={0.6} />
      {Array.from({ length: 5 }, (_, i) => {
        const deg = -90 + i * 72
        const [x, y] = polar(cx, cy, 33, deg)
        const [bx, by] = polar(cx, cy, 26.5, deg)
        return (
          <G key={i}>
            <Path d={`M${cx} ${cy}L${x.toFixed(2)} ${y.toFixed(2)}`} stroke={p.metal.deep} strokeWidth={10.5} strokeLinecap="round" />
            <Path d={`M${cx} ${cy}L${x.toFixed(2)} ${y.toFixed(2)}`} stroke={p.url("metal")} strokeWidth={9} strokeLinecap="round" />
            <Circle cx={bx} cy={by} r={2.6} fill={p.metal.deep} />
            <Circle cx={bx - 0.5} cy={by - 0.5} r={1.4} fill={p.metal.light} opacity={0.8} />
          </G>
        )
      })}
      <Circle cx={cx} cy={cy} r={20.5} fill={p.url("metal")} />
      <Circle cx={cx} cy={cy} r={16.5} fill={p.url("enamel")} />
      <Circle cx={cx} cy={cy} r={16.5} fill="none" stroke={p.metal.light} strokeWidth={0.8} opacity={0.8} />
      <TierStars
        p={p}
        trophy={trophy}
        at={(i, count) => {
          const [x, y] = polar(cx, cy, 18.5, 90 + (i - (count - 1) / 2) * 16)
          return [x, y, 1.5]
        }}
      />
      {p.platinum ? <Circle cx={cx} cy={cy} r={44} fill={p.url("iris")} /> : null}
      <Path d={arcPath(cx, cy, 37.6, 200, 280)} stroke="#ffffff" strokeWidth={1.1} strokeLinecap="round" fill="none" opacity={p.earned ? 0.6 : 0.15} />
    </G>
  )
}

// ─── Enamel pin ──────────────────────────────────────────────────────────────────────────────

function hexPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => polar(cx, cy, r, -90 + i * 60))
    .map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ")
}

function PinForm({ p, trophy, uid }: FormProps) {
  const cx = 50
  const cy = 60
  const clip = `pinclip${uid}`
  return (
    <G>
      <Shadow cx={50} cy={106} rx={30} ry={2.6} />
      <Polygon points={hexPoints(cx + 1, cy + 2, 46)} fill="#000" opacity={0.3} strokeLinejoin="round" />
      <Polygon points={hexPoints(cx, cy, 45)} fill={p.url("metal")} stroke={p.url("metal")} strokeWidth={3} strokeLinejoin="round" />
      <Defs>
        <ClipPath id={clip}>
          <Polygon points={hexPoints(cx, cy, 38.5)} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clip})`}>
        <Rect x={0} y={0} width={100} height={120} fill={p.url("enamel")} />
        {/* Diagonal bands in the series' ribbon, separated by raised metal lines. */}
        <Path d="M10 108 L96 22 L110 36 L24 122 Z" fill={p.ribbon[1]} opacity={p.earned ? 0.85 : 0.4} />
        <Path d="M30 122 L110 42 L116 48 L36 128 Z" fill={p.ribbon[2]} opacity={p.earned ? 0.7 : 0.3} />
        <Path d="M10 108 L96 22 M24 122 L110 36" stroke={p.metal.mid} strokeWidth={1.4} />
        <Path d="M0 30 C 30 10, 60 8, 100 18" stroke="#ffffff" strokeWidth={10} opacity={p.earned ? 0.08 : 0.03} fill="none" />
      </G>
      <Polygon points={hexPoints(cx, cy, 38.5)} fill="none" stroke={p.metal.light} strokeWidth={1} opacity={0.8} />
      <Circle cx={cx} cy={cy} r={22} fill="#000" opacity={0.18} />
      <TierStars p={p} trophy={trophy} at={(i, count) => [50 + (i - (count - 1) / 2) * 6.5, 89, 2.2]} />
      {p.platinum ? <Polygon points={hexPoints(cx, cy, 45)} fill={p.url("iris")} /> : null}
      <Path d={`M${polar(cx, cy, 44, 210).map((v) => v.toFixed(2)).join(" ")} L${polar(cx, cy, 44, 270).map((v) => v.toFixed(2)).join(" ")}`} stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" opacity={p.earned ? 0.7 : 0.15} />
    </G>
  )
}

export const FORMS: Record<TrophyForm, (props: FormProps) => ReactNode> = {
  medal: MedalForm,
  cup: CupForm,
  coin: CoinForm,
  crest: CrestForm,
  rosette: RosetteForm,
  plaque: PlaqueForm,
  star: StarForm,
  crystal: CrystalForm,
  kettlebell: KettlebellForm,
  chainring: ChainringForm,
  pin: PinForm,
}
