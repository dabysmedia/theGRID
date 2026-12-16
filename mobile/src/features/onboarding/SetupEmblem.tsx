import { Check } from "lucide-react-native"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg"

import { AREA_COLOR } from "./areas"
import { usePop } from "./parts"

/** The locked-in plan. */
export function SetupEmblem() {
  const pop = usePop()
  const size = 96
  return (
    <View style={[styles.field, { height: size }]} accessible={false} pointerEvents="none">
      <Svg style={StyleSheet.absoluteFill} height="100%" width="100%" viewBox="0 0 400 160" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="wave" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#daf03a" stopOpacity={0} />
            <Stop offset="38%" stopColor="#daf03a" stopOpacity={0.38} />
            <Stop offset="62%" stopColor="#daf03a" stopOpacity={0.38} />
            <Stop offset="100%" stopColor="#daf03a" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {Array.from({ length: 11 }, (_, i) => (
          <Path key={i} stroke="url(#wave)" strokeWidth={0.8} fill="none"
            d={`M0 ${55 + 6*i} C98 ${160 - 7*i} 106 ${6 + 6*i} 200 ${42 + 7*i} S302 ${130 - 9*i} 400 ${46 + 7*i}`} />
        ))}
      </Svg>
      <Animated.View style={[styles.dial, { width: size, height: size }, pop]}>
        <Svg width={size} height={size} viewBox="0 0 160 160">
          {Array.from({ length: 60 }, (_, i) => (
            <Line key={i} x1={80} x2={80} y1={i % 5 ? 5 : 1} y2={9} stroke="#e5ee79"
              strokeOpacity={i % 5 ? 0.3 : 0.74} transform={`rotate(${6*i} 80 80)`} />
          ))}
          <Circle cx={80} cy={80} r={66} fill="#0c1011" stroke="#33391e" strokeWidth={4} />
          <Circle cx={80} cy={80} r={66} fill="none" stroke={AREA_COLOR.accent} strokeWidth={4} />
        </Svg>
        <View style={styles.core}>
          <Check size={38} color={AREA_COLOR.accent} strokeWidth={3} />
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  field: { alignItems: "center", marginBottom: 21, marginHorizontal: -20 },
  dial: { alignItems: "center", justifyContent: "center" },
  core: {
    position: "absolute", width: "68%", height: "68%", overflow: "hidden",
    borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#0a0d0d",
    boxShadow: "0 0 30px rgba(222,240,24,0.21), inset 0 2px 4px rgba(255,255,255,0.12)",
  },
})
