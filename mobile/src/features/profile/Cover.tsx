/**
 * The banner across the top of the profile: a photo the member uploaded, or one of the designs
 * (COVER_PRESETS in src/lib/profile-look.ts), drawn here so they stay sharp at any size. Each
 * design is drawn in a 360 × 120 box and fills the banner, cropped to its middle.
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { memo, useId, useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Svg, { Circle, Defs, G, LinearGradient as SvgGradient, Path, Pattern, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg"

import { coverPresetOf, type CoverPreset } from "@/lib/profile-look"

import { API_URL } from "~/api/client"
import { colors } from "~/theme"
import { kellySlab } from "~/ui/Text"

export const COVER_LABEL: Record<CoverPreset, string> = {
  grid: "Grid",
  track: "Track",
  topo: "Topo",
  sunrise: "Sunrise",
  aurora: "Aurora",
  carbon: "Carbon",
  podium: "Podium",
}

function uploadUri(url: string) {
  return url.startsWith("/") && API_URL ? `${API_URL}${url}` : url
}

export const Cover = memo(function Cover({
  preset,
  photo,
  style,
  fade = true,
}: {
  preset: string | null | undefined
  photo?: string | null
  style?: StyleProp<ViewStyle>
  /** Darkens its foot, so what sits over it reads (the profile's photo and name). */
  fade?: boolean
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const showPhoto = photo != null && failed !== photo
  return (
    <View style={[styles.cover, style]} pointerEvents="none">
      {showPhoto ? (
        <Image
          source={{ uri: uploadUri(photo) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
          onError={() => setFailed(photo)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <CoverArt preset={coverPresetOf(preset)} />
      )}
      {fade ? (
        <LinearGradient
          colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.12)", "rgba(10,13,17,0.72)"]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  )
})

/** One design, filling whatever it is put in. */
export function CoverArt({ preset }: { preset: CoverPreset }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const Art = ARTS[preset]
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice">
      <Art id={id} />
    </Svg>
  )
}

/** The same scatter every time (stars, confetti), from a seed. */
function scatter(seed: number, count: number) {
  let s = seed
  const next = () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
  return Array.from({ length: count }, () => [next(), next(), next()] as const)
}

const LIME = "#cccd00"

function Grid({ id }: { id: string }) {
  const lines: ReactNode[] = []
  // The floor: lines running to the horizon, rungs closing up as they near it.
  for (let i = -12; i <= 12; i++) {
    lines.push(<Path key={`v${i}`} d={`M180 66 L${180 + i * 42} 120`} stroke={LIME} strokeWidth={0.7} opacity={0.4} />)
  }
  for (let i = 1; i <= 8; i++) {
    const y = 66 + 54 * Math.pow(i / 8, 2.1)
    lines.push(<Path key={`h${i}`} d={`M0 ${y.toFixed(2)} L360 ${y.toFixed(2)}`} stroke={LIME} strokeWidth={0.7} opacity={0.18 + i * 0.04} />)
  }
  return (
    <G>
      <Defs>
        <SvgGradient id={`sky${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#05080b" />
          <Stop offset="0.55" stopColor="#0d1405" />
          <Stop offset="1" stopColor="#090c06" />
        </SvgGradient>
        <RadialGradient id={`glow${id}`} cx="0.5" cy="0.55" rx="0.5" ry="0.35">
          <Stop offset="0" stopColor={LIME} stopOpacity={0.45} />
          <Stop offset="1" stopColor={LIME} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={360} height={120} fill={`url(#sky${id})`} />
      <Rect width={360} height={120} fill={`url(#glow${id})`} />
      {scatter(7, 40).map(([x, y, r], i) => (
        <Circle key={i} cx={x * 360} cy={y * 58} r={0.4 + r * 0.7} fill="#ffffff" opacity={0.25 + r * 0.45} />
      ))}
      <Path d="M0 66 L360 66" stroke={LIME} strokeWidth={1.2} opacity={0.85} />
      {lines}
    </G>
  )
}

function Track({ id }: { id: string }) {
  return (
    <G>
      <Defs>
        <SvgGradient id={`tartan${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#d9481c" />
          <Stop offset="1" stopColor="#7c2410" />
        </SvgGradient>
        <RadialGradient id={`vig${id}`} cx="0.5" cy="0.5" r="0.75">
          <Stop offset="0.5" stopColor="#000" stopOpacity={0} />
          <Stop offset="1" stopColor="#000" stopOpacity={0.55} />
        </RadialGradient>
      </Defs>
      <Rect width={360} height={120} fill={`url(#tartan${id})`} />
      {/* Infield turf beyond the inside lane. */}
      <Circle cx={250} cy={300} r={204} fill="#1f6f3a" />
      {Array.from({ length: 8 }, (_, i) => (
        <Circle key={i} cx={250} cy={300} r={210 + i * 16} stroke="#ffffff" strokeWidth={1.6} fill="none" opacity={0.85} />
      ))}
      {[1, 2, 3, 4, 5, 6].map((lane, i) => (
        <SvgText key={lane} x={58 - i * 4} y={112 - i * 15.5} fill="#ffffff" opacity={0.85} fontSize={10} fontFamily={kellySlab} transform={`rotate(-58 ${58 - i * 4} ${112 - i * 15.5})`}>
          {lane}
        </SvgText>
      ))}
      <Rect width={360} height={120} fill={`url(#vig${id})`} />
    </G>
  )
}

function contour(cx: number, cy: number, r: number, k: number) {
  let d = ""
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2
    const rr = r * (1 + 0.13 * Math.sin(3 * a + k * 0.7) + 0.07 * Math.sin(5 * a - k))
    d += `${i === 0 ? "M" : "L"}${(cx + rr * Math.cos(a) * 1.5).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`
  }
  return d + "Z"
}

function Topo() {
  return (
    <G>
      <Rect width={360} height={120} fill="#071416" />
      {Array.from({ length: 10 }, (_, k) => (
        <Path key={`a${k}`} d={contour(250, 40, 8 + k * 9, k)} stroke="#2dd4bf" strokeWidth={k % 5 === 4 ? 1.3 : 0.7} fill="none" opacity={0.75 - k * 0.05} />
      ))}
      {Array.from({ length: 7 }, (_, k) => (
        <Path key={`b${k}`} d={contour(60, 100, 10 + k * 10, k + 3)} stroke="#2dd4bf" strokeWidth={k % 5 === 4 ? 1.3 : 0.7} fill="none" opacity={0.6 - k * 0.06} />
      ))}
      <Circle cx={250} cy={40} r={2.2} fill={LIME} />
      <Path d="M250 40 L262 30" stroke={LIME} strokeWidth={0.8} />
    </G>
  )
}

function Sunrise({ id }: { id: string }) {
  return (
    <G>
      <Defs>
        <SvgGradient id={`dawn${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#1e1b4b" />
          <Stop offset="0.45" stopColor="#9d174d" />
          <Stop offset="0.8" stopColor="#f97316" />
          <Stop offset="1" stopColor="#fbbf24" />
        </SvgGradient>
        <SvgGradient id={`sun${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff7c2" />
          <Stop offset="1" stopColor="#fb923c" />
        </SvgGradient>
      </Defs>
      <Rect width={360} height={120} fill={`url(#dawn${id})`} />
      <Circle cx={240} cy={86} r={38} fill={`url(#sun${id})`} />
      {/* Bands cut through the sun, thicker toward the horizon. */}
      {[0, 1, 2, 3].map((i) => (
        <Rect key={i} x={190} y={72 + i * 7} width={100} height={1.2 + i * 0.9} fill="#c2410c" />
      ))}
      <Polygon points="0,120 0,84 40,66 82,90 128,58 176,92 214,76 262,100 300,80 360,96 360,120" fill="#3b0d2a" opacity={0.85} />
      <Polygon points="0,120 0,100 54,86 110,104 160,90 230,108 290,94 360,106 360,120" fill="#14051a" />
    </G>
  )
}

function Aurora({ id }: { id: string }) {
  return (
    <G>
      <Defs>
        <SvgGradient id={`night${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#02040c" />
          <Stop offset="1" stopColor="#0a1630" />
        </SvgGradient>
        <SvgGradient id={`green${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#4ade80" stopOpacity={0} />
          <Stop offset="0.55" stopColor="#4ade80" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#22d3ee" stopOpacity={0} />
        </SvgGradient>
        <SvgGradient id={`violet${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#a855f7" stopOpacity={0} />
          <Stop offset="0.6" stopColor="#c084fc" stopOpacity={0.45} />
          <Stop offset="1" stopColor="#a855f7" stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Rect width={360} height={120} fill={`url(#night${id})`} />
      {scatter(19, 70).map(([x, y, r], i) => (
        <Circle key={i} cx={x * 360} cy={y * 100} r={0.3 + r * 0.8} fill="#ffffff" opacity={0.3 + r * 0.6} />
      ))}
      <Path d="M-10 70 C 60 10, 120 80, 190 30 C 250 -10, 300 50, 370 20 L370 70 C 300 100, 250 50, 190 80 C 120 120, 60 60, -10 100 Z" fill={`url(#green${id})`} />
      <Path d="M-10 40 C 80 0, 140 60, 220 20 C 280 -6, 320 30, 370 10 L370 40 C 320 60, 280 30, 220 50 C 140 90, 80 30, -10 70 Z" fill={`url(#violet${id})`} />
      <Polygon points="0,120 0,104 30,96 70,108 120,92 170,106 230,98 290,110 360,96 360,120" fill="#02040a" />
    </G>
  )
}

function Carbon({ id }: { id: string }) {
  return (
    <G>
      <Defs>
        {/* The weave: a 12-unit tile of four squares, each shaded along its own grain. */}
        <Pattern id={`weave${id}`} width={12} height={12} patternUnits="userSpaceOnUse">
          <Rect width={6} height={6} fill="#1b1d21" />
          <Rect x={6} width={6} height={6} fill="#24272c" />
          <Rect y={6} width={6} height={6} fill="#24272c" />
          <Rect x={6} y={6} width={6} height={6} fill="#1b1d21" />
          <Rect width={6} height={1.2} fill="#ffffff" opacity={0.05} />
          <Rect x={6} y={6} width={6} height={1.2} fill="#ffffff" opacity={0.05} />
          <Rect x={6} width={1.2} height={6} fill="#ffffff" opacity={0.04} />
          <Rect y={6} width={1.2} height={6} fill="#ffffff" opacity={0.04} />
        </Pattern>
        <SvgGradient id={`sheen${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0} />
          <Stop offset="0.45" stopColor="#ffffff" stopOpacity={0.09} />
          <Stop offset="0.55" stopColor="#ffffff" stopOpacity={0.09} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Rect width={360} height={120} fill={`url(#weave${id})`} />
      <Rect width={360} height={120} fill={`url(#sheen${id})`} />
      <Polygon points="250,0 278,0 208,120 180,120" fill={LIME} />
      <Polygon points="288,0 298,0 228,120 218,120" fill={LIME} opacity={0.85} />
    </G>
  )
}

function Podium({ id }: { id: string }) {
  const confetti = ["#cccd00", "#38d8ff", "#f472d0", "#ffd21f", "#4cf58a", "#ffffff"]
  return (
    <G>
      <Defs>
        <SvgGradient id={`stage${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#0b0d12" />
          <Stop offset="1" stopColor="#1a1408" />
        </SvgGradient>
        <SvgGradient id={`beam${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff6c2" stopOpacity={0.4} />
          <Stop offset="1" stopColor="#fff6c2" stopOpacity={0} />
        </SvgGradient>
      </Defs>
      <Rect width={360} height={120} fill={`url(#stage${id})`} />
      <Polygon points="150,0 170,0 230,120 110,120" fill={`url(#beam${id})`} />
      <Polygon points="40,0 52,0 110,120 40,120" fill={`url(#beam${id})`} opacity={0.5} />
      <Polygon points="310,0 322,0 330,120 250,120" fill={`url(#beam${id})`} opacity={0.5} />
      {scatter(5, 46).map(([x, y, r], i) => (
        <Rect
          key={i}
          x={x * 360}
          y={y * 90}
          width={2 + r * 2}
          height={1.2 + r}
          fill={confetti[i % confetti.length]}
          opacity={0.75}
          transform={`rotate(${r * 180} ${x * 360} ${y * 90})`}
        />
      ))}
      <Rect x={148} y={84} width={44} height={36} fill="#f4c430" />
      <Rect x={104} y={96} width={44} height={24} fill="#cfd6de" />
      <Rect x={192} y={102} width={44} height={18} fill="#d08850" />
      <SvgText x={170} y={106} fill="#5c3d02" fontSize={16} fontFamily={kellySlab} textAnchor="middle">
        1
      </SvgText>
      <SvgText x={126} y={114} fill="#3f4852" fontSize={12} fontFamily={kellySlab} textAnchor="middle">
        2
      </SvgText>
      <SvgText x={214} y={117} fill="#4f2810" fontSize={10} fontFamily={kellySlab} textAnchor="middle">
        3
      </SvgText>
    </G>
  )
}

const ARTS: Record<CoverPreset, (props: { id: string }) => ReactNode> = {
  grid: Grid,
  track: Track,
  topo: Topo,
  sunrise: Sunrise,
  aurora: Aurora,
  carbon: Carbon,
  podium: Podium,
}

const styles = StyleSheet.create({
  cover: { overflow: "hidden", backgroundColor: colors.card },
})
