/**
 * A trophy, drawn as the object it is (./forms): a race medal, a cup, a challenge coin, a crest, a
 * rosette, a plaque, a star, a crystal, a kettlebell, a chainring or an enamel pin, in its tier's
 * metal and its series' colours, with its lettering or icon struck on its face.
 *
 * Locked, it is the same object in gunmetal and smoke, and how close it is shows on it: a race
 * medal draws it round its rim, everything else fills with its metal from the foot up.
 *
 * Everything is drawn in a 100 × 120 box; `size` is the drawn width.
 */
import {
  Bike,
  BookOpen,
  Check,
  Crown,
  Droplet,
  Dumbbell,
  Flame,
  Footprints,
  LayoutGrid,
  Medal as MedalIcon,
  Moon,
  Radio,
  Scale,
  Shield,
  Sparkles,
  Star,
  Target,
  Trophy as TrophyIcon,
  Utensils,
  Zap,
  type LucideIcon,
} from "lucide-react-native"
import { memo, useId } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Svg, { Circle, ClipPath, Defs, G, Rect } from "react-native-svg"

import { SERIES_META, type TrophyDefinition, type TrophyIcon as IconName } from "@/lib/trophies"

import { BOX_H, BOX_W, FORM_GEOMETRY, FORMS } from "~/features/trophies/forms"
import { METALS, paintFor, PaintDefs } from "~/features/trophies/paint"
import { kellySlab, T } from "~/ui/Text"

export { METALS } from "~/features/trophies/paint"

export const ICONS: Record<IconName, LucideIcon> = {
  sparkles: Sparkles,
  flame: Flame,
  target: Target,
  star: Star,
  grid: LayoutGrid,
  radio: Radio,
  footprints: Footprints,
  dumbbell: Dumbbell,
  moon: Moon,
  crown: Crown,
  trophy: TrophyIcon,
  medal: MedalIcon,
  shield: Shield,
  bike: Bike,
  book: BookOpen,
  scale: Scale,
  utensils: Utensils,
  check: Check,
  droplet: Droplet,
  zap: Zap,
}

/** A trophy's drawn height for a drawn width. */
export function trophyHeight(size: number) {
  return (size * BOX_H) / BOX_W
}

export type TrophyProps = {
  trophy: TrophyDefinition
  size: number
  /** False draws it locked, with `progress` (0–1) shown on it. */
  earned: boolean
  progress?: number
  style?: StyleProp<ViewStyle>
}

export const Trophy = memo(function Trophy({ trophy, size, earned, progress = 0, style }: TrophyProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const paint = paintFor(trophy, earned, uid)
  const Form = FORMS[trophy.form]
  const geometry = FORM_GEOMETRY[trophy.form]
  const scale = size / BOX_W
  const height = trophyHeight(size)
  const shown = Math.max(0, Math.min(1, progress))

  // A locked one fills with its metal as it gets closer; the medal shows it round its rim instead.
  const rising = !earned && shown > 0 && trophy.form !== "medal"
  const filled = rising ? paintFor(trophy, true, `${uid}f`) : null
  const level = geometry.bottom - (geometry.bottom - geometry.top) * shown

  return (
    <View style={[{ width: size, height }, style]} pointerEvents="none">
      <Svg width={size} height={height} viewBox={`0 0 ${BOX_W} ${BOX_H}`}>
        <PaintDefs paint={paint} id={uid} />
        <Form p={paint} trophy={trophy} uid={uid} />
        {filled ? (
          <>
            <PaintDefs paint={filled} id={`${uid}f`} />
            <Defs>
              <ClipPath id={`rise${uid}`}>
                <Rect x={0} y={level} width={BOX_W} height={BOX_H - level} />
              </ClipPath>
            </Defs>
            <G clipPath={`url(#rise${uid})`} opacity={0.62}>
              <Form p={filled} trophy={trophy} uid={`${uid}f`} />
            </G>
          </>
        ) : null}
        {!earned && trophy.form === "medal" && shown > 0 ? <MedalProgress trophy={trophy} progress={shown} /> : null}
      </Svg>
      <Face trophy={trophy} earned={earned} scale={scale} />
      {trophy.form === "plaque" && size >= 84 ? <PlateName trophy={trophy} earned={earned} scale={scale} /> : null}
    </View>
  )
})

function MedalProgress({ trophy, progress }: { trophy: TrophyDefinition; progress: number }) {
  const { cx, cy } = FORM_GEOMETRY.medal.face
  const r = 39.4
  const arc = 2 * Math.PI * r
  return (
    <Circle
      cx={cx}
      cy={cy}
      r={r}
      stroke={SERIES_META[trophy.series].ribbon[1]}
      strokeWidth={2.4}
      fill="none"
      strokeLinecap="round"
      strokeDasharray={`${Math.max(0.5, progress * arc)} ${arc}`}
      transform={`rotate(-90 ${cx} ${cy})`}
    />
  )
}

/** The lettering or icon: raised in metal on enamel, cut into metal, or etched in glass. */
function Face({ trophy, earned, scale }: { trophy: TrophyDefinition; earned: boolean; scale: number }) {
  const { face } = FORM_GEOMETRY[trophy.form]
  const metal = METALS[earned ? trophy.tier : "locked"]
  const glyph = trophy.glyph
  const Icon = ICONS[trophy.icon]
  const box = face.r * 2
  // Sized to sit inside the face: short numbers big, "100K" smaller.
  const glyphSize = glyph ? box * (glyph.length <= 1 ? 0.82 : glyph.length === 2 ? 0.66 : glyph.length === 3 ? 0.5 : 0.4) : 0
  const iconSize = box * (face.kind === "glass" ? 1.1 : 0.66)

  const color =
    face.kind === "metal"
      ? earned
        ? metal.deep
        : "#0c0e10"
      : face.kind === "glass"
        ? earned
          ? "#ffffff"
          : "#7b848e"
        : metal.glyph
  const shadow =
    face.kind === "metal"
      ? { color: earned ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.12)", y: 0.9 }
      : face.kind === "glass"
        ? { color: earned ? SERIES_META[trophy.series].ribbon[1] : "rgba(0,0,0,0)", y: 0 }
        : { color: earned ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.35)", y: 1.1 }

  return (
    <View
      style={[
        styles.face,
        { left: (face.cx - face.r) * scale, top: (face.cy - face.r) * scale, width: box * scale, height: box * scale },
      ]}
    >
      {glyph ? (
        <T
          size={glyphSize * scale}
          c={color}
          style={[
            styles.glyph,
            {
              lineHeight: glyphSize * scale * 1.05,
              marginTop: -0.05 * box * scale,
              opacity: face.kind === "glass" && earned ? 0.92 : 1,
              textShadowColor: shadow.color,
              textShadowOffset: { width: 0, height: Math.max(0.5, shadow.y * scale) },
              textShadowRadius: face.kind === "glass" ? 4 * scale : 0.6 * scale,
            },
          ]}
          maxFontSizeMultiplier={1}
          allowFontScaling={false}
        >
          {glyph}
        </T>
      ) : (
        <View>
          {face.kind !== "glass" ? (
            <Icon size={iconSize * scale} color={shadow.color} strokeWidth={2.4} style={[styles.iconShadow, { top: shadow.y * scale }]} />
          ) : null}
          <Icon size={iconSize * scale} color={color} strokeWidth={face.kind === "glass" ? 1.6 : 2.4} opacity={face.kind === "glass" ? 0.85 : 1} />
        </View>
      )}
    </View>
  )
}

/** The name engraved on a plaque's plate, once it is big enough to read. */
function PlateName({ trophy, earned, scale }: { trophy: TrophyDefinition; earned: boolean; scale: number }) {
  const metal = METALS[earned ? trophy.tier : "locked"]
  return (
    <View style={[styles.plate, { left: 26 * scale, top: 74 * scale, width: 48 * scale, height: 20 * scale }]}>
      <T
        size={6.4 * scale}
        c={earned ? metal.deep : "#0c0e10"}
        numberOfLines={2}
        style={[styles.plateText, { lineHeight: 7.4 * scale }]}
        maxFontSizeMultiplier={1}
        allowFontScaling={false}
      >
        {trophy.name.toUpperCase()}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  face: { position: "absolute", alignItems: "center", justifyContent: "center" },
  glyph: { fontFamily: kellySlab, letterSpacing: 0, textAlign: "center" },
  iconShadow: { position: "absolute", left: 0 },
  plate: { position: "absolute", alignItems: "center", justifyContent: "center" },
  plateText: { fontFamily: kellySlab, letterSpacing: 0.6, textAlign: "center" },
})
