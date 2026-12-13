import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Svg, { Line } from "react-native-svg"

/**
 * A dashed hairline (the web's `border-t border-dashed` / `border-l border-dashed`).
 * Drawn with SVG because iOS only dashes a border when all four sides match, so a
 * one-sided dashed border comes out solid or not at all.
 *
 *   <DashedLine color={alpha(colors.amber, 0.9)} thickness={1.5} />
 *   <DashedLine vertical color={white(0.2)} style={{ height: 40 }} />
 */
export function DashedLine({
  color,
  thickness = 1,
  dash = 4,
  gap = 3,
  vertical = false,
  style,
}: {
  color: string
  thickness?: number
  dash?: number
  gap?: number
  vertical?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const half = thickness / 2
  return (
    <View
      pointerEvents="none"
      style={[vertical ? { width: thickness, alignSelf: "stretch" } : { height: thickness, alignSelf: "stretch" }, style]}
    >
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Line
          x1={vertical ? half : 0}
          y1={vertical ? 0 : half}
          x2={vertical ? half : "100%"}
          y2={vertical ? "100%" : half}
          stroke={color}
          strokeWidth={thickness}
          strokeDasharray={[dash, gap]}
        />
      </Svg>
    </View>
  )
}
