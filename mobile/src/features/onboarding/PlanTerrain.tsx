import { memo } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg"

// A folded wire mesh. Project the same vertices along both axes so the
// highlighted intersections always land on the ridges, even on narrow phones.
const depth = 22
const columns = 48
function vertex(i: number, j: number) {
  const v = j / depth
  const x = (i / columns) * 540 - 65 + v * 28
  const crest = (center: number, spread: number) => Math.exp(-(((x - center) / spread) ** 2))
  const y = 93 + 64 * v
    - (38 - v * 25) * crest(50 + v * 65, 61)
    - (73 - v * 52) * crest(314 - v * 120, 77 + v * 25)
    + 13 * Math.sin(x / 53 + v * 6)
  return `${x.toFixed(1)} ${y.toFixed(1)}`
}

const lines = Array.from({ length: depth + 1 }, (_, j) =>
  Array.from({ length: columns + 1 }, (_, i) => vertex(i, j)),
)
const cross = Array.from({ length: columns + 1 }, (_, i) => "M" + lines.map(row => row[i]).join("L")).join("")
const points = lines.flatMap((row, j) => j % 3 ? [] :
  row.filter((_, i) => i % 2 === 0).map(p => `M${p}h0.1`)).join("")

export const PlanTerrain = memo(function PlanTerrain({ height }: { height: number }) {
  return (
    <View pointerEvents="none" style={[styles.terrain, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 440 180" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="ridge" x1="0%" x2="0%" y1="0%" y2="100%" gradientUnits="userSpaceOnUse">
            <Stop offset="0%" stopColor="#f2ffa4" />
            <Stop offset="39%" stopColor="#dfed47" stopOpacity={0.78} />
            <Stop offset="76%" stopColor="#c0d449" stopOpacity={0.29} />
            <Stop offset="100%" stopColor="#b5bd58" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {lines.map((line, j) => (
          <Path key={j} d={"M" + line.join("L")} stroke="url(#ridge)" fill="none"
            strokeWidth={j % 6 ? 0.65 : 1} opacity={j % 6 ? 0.46 : 0.83} />
        ))}
        <Path d={cross} stroke="url(#ridge)" strokeWidth={0.55} opacity={0.42} fill="none" />
        <Path d={points} stroke="url(#ridge)" strokeWidth={2} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  )
})

const styles = StyleSheet.create({
  terrain: {
    marginHorizontal: -20,
    backgroundImage: "radial-gradient(55% 56% at 69% 47%, rgba(210,238,44,0.105) 0%, rgba(210,238,44,0) 100%)",
  },
})
