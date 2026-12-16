/** A 100 × 120 trophy. The SVG mount and engraving share a centre with the native
 * type and icon. Locked progress lights the medal rim or rises through the body. */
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

import { BOX_H, BOX_W, FORM_GEOMETRY, TrophyFormArt } from "~/features/trophies/forms"
import { paintFor, PaintDefs, type Paint } from "~/features/trophies/paint"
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
        <TrophyFormArt p={paint} trophy={trophy} uid={uid} />
        {filled ? (
          <>
            <PaintDefs paint={filled} id={`${uid}f`} />
            <Defs>
              <ClipPath id={`rise${uid}`}>
                <Rect x={0} y={level} width={BOX_W} height={BOX_H - level} />
              </ClipPath>
            </Defs>
            <G clipPath={`url(#rise${uid})`} opacity={0.62}>
              <TrophyFormArt p={filled} trophy={trophy} uid={`${uid}f`} />
            </G>
          </>
        ) : null}
        {!earned && trophy.form === "medal" && shown > 0 ? <MedalProgress trophy={trophy} progress={shown} /> : null}
      </Svg>
      <Face trophy={trophy} paint={paint} scale={scale} />
    </View>
  )
})

function MedalProgress({ trophy, progress }: { trophy: TrophyDefinition; progress: number }) {
  const cx = BOX_W / 2
  const cy = FORM_GEOMETRY.medal.pivot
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

/** Milestones use Geist. A and S keep the Hub dial's distinctive letterforms. */
function Face({ trophy, paint, scale }: { trophy: TrophyDefinition; paint: Paint; scale: number }) {
  const { pivot, diameter } = FORM_GEOMETRY[trophy.form]
  const { glyph } = trophy
  const Icon = ICONS[trophy.icon]
  const grade = trophy.series === "grade"
  const width = diameter * scale
  const length = glyph?.length ?? 0
  const fontSize = width * (length === 1 ? 0.47 : length === 2 ? 0.39 : length === 3 ? 0.32 : 0.275)
  const symbol = glyph ? paint.accent : paint.ice
  const iconSize = width * (glyph ? 0.18 : 0.41)
  return (
    <View style={[styles.face, { width, height: width, left: (BOX_W * scale - width) / 2, top: pivot * scale - width / 2 }]}>
      {glyph ? (
        <T
          w="bold"
          c={paint.earned ? "#f7fbff" : "#a0abba"}
          size={fontSize}
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.glyph,
            { lineHeight: fontSize * 1.32, letterSpacing: -fontSize * 0.06 },
            grade && styles.grade,
          ]}
        >
          {glyph}
        </T>
      ) : null}
      <View style={glyph ? styles.mark : undefined}>
        <Icon size={iconSize} color={paint.earned ? symbol : "#9aa6b3"} strokeWidth={glyph ? 2.25 : 1.8} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  face: { position: "absolute", alignItems: "center", justifyContent: "center" },
  mark: { position: "absolute", top: "10%" },
  glyph: {
    maxWidth: "89%",
    textAlign: "center",
    textShadowOffset: { width: 0, height: 1 },
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowRadius: 3,
  },
  grade: { fontFamily: kellySlab, letterSpacing: 0 },
})
