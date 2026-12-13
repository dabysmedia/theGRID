/**
 * The vial inside its dashed ring, with the dose on a badge hanging off the
 * ring's bottom-right. Port of PeptideVialGraphic.tsx (its `md` size).
 */
import { Image } from "expo-image"
import { useId } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg"

import { PEPTIDE_COLOR } from "@/lib/peptides"

import { alpha, colors, mutedFg, px, rem, sp } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

// Bundled copy of the web's /images/peptide-vial-reta.png.
const VIAL = require("./peptide-vial-reta.png") as number

/** The badge's centre: the ring's rim at 45°, as a share of the box from its centre. */
const RIM = 0.342

export function PeptideVial({
  size,
  doseMg,
  color = PEPTIDE_COLOR,
}: {
  /** Edge of the square box, in points. */
  size: number
  /** Last logged dose, on the badge. */
  doseMg?: number | null
  color?: string
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  const ring = size * 1.08
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg
        width={ring}
        height={ring}
        viewBox="0 0 76 76"
        style={{ position: "absolute", left: -size * 0.04, top: -size * 0.04 }}
        pointerEvents="none"
      >
        <Defs>
          <RadialGradient id={`${id}glow`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={color} stopOpacity={0.2} />
            <Stop offset="0.68" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={38} cy={38} r={36} fill={`url(#${id}glow)`} />
        <Circle
          cx={38}
          cy={38}
          r={34}
          fill="none"
          stroke={color}
          strokeWidth={1.75}
          strokeDasharray="3.5 5.5"
          strokeLinecap="round"
          opacity={0.38}
        />
      </Svg>
      <Image source={VIAL} contentFit="contain" style={[absoluteFill, styles.vial]} />
      <View style={[styles.badgeAnchor, { left: size * (0.5 + RIM), top: size * (0.5 + RIM) }]}>
        <View style={[styles.badge, { borderColor: alpha(color, 0.27) }]}>
          <T size={rem(1.125)} w="bold" c={color} tabular style={styles.dose}>
            {doseMg != null ? String(doseMg) : "—"}
          </T>
          {doseMg != null && (
            <T size={px(7)} w="semibold" c={mutedFg(0.8)} style={styles.unit}>
              MG
            </T>
          )}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  vial: { transform: [{ scale: 1.34 }] },
  // A zero-size point the badge centres itself on.
  badgeAnchor: { position: "absolute", width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  badge: {
    minWidth: rem(2.75),
    alignItems: "center",
    borderRadius: 9999,
    borderWidth: 1,
    backgroundColor: alpha(colors.background, 0.9),
    paddingHorizontal: sp(2),
    paddingVertical: sp(1),
  },
  dose: { lineHeight: rem(1.75), letterSpacing: rem(1.125) * -0.025 },
  unit: { marginTop: 1, lineHeight: px(7), letterSpacing: px(7) * 0.14 },
})
