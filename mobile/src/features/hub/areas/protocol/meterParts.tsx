/**
 * Pieces the Protocol full view repeats: a ruled section, its heading line,
 * the big violet readout and the filled meter bar. Ports of the matching
 * blocks in HubPeptidesExpand, PeptideHalfLifeMeter.tsx and PeptideHungerMeter.tsx.
 *
 * Motion: a meter's fill glides to its new level (the web's
 * `transition-[width] duration-500`); the readout settles in when a log
 * changes it (phone-only).
 */
import { LinearGradient } from "expo-linear-gradient"
import type { ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"

import { PEPTIDE_COLOR } from "@/lib/peptides"

import { VIOLET } from "~/features/hub/areas/protocol/palette"
import { GlideWidth, meterGlide, Settle } from "~/features/hub/areas/water/motion"
import { alpha, mutedFg, px, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

/** A block of the full view, ruled off from the one above. */
export function Section({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.section, style]}>{children}</View>
}

/** "Schedule … 5d until next": a quiet title on the left, a note on the right. */
export function SectionHeading({ title, tinted = false, children }: { title: string; tinted?: boolean; children?: ReactNode }) {
  return (
    <View style={styles.heading}>
      <T v="hudCaption" c={tinted ? alpha(VIOLET.s100, 0.65) : undefined} numberOfLines={1}>
        {title}
      </T>
      {children}
    </View>
  )
}

/** The small caps note the meters use ("12 shots · 85d", "From daily appetite logs"). */
export function Micro({ children, opacity = 0.45, style }: { children: ReactNode; opacity?: number; style?: StyleProp<TextStyle> }) {
  return (
    <T v="hudMicro" c={mutedFg(opacity)} style={style}>
      {children}
    </T>
  )
}

/** "8.5 MG" */
export function MeterValue({ value, unit }: { value: string; unit: string }) {
  return (
    <Settle value={value}>
      <T size={rem(1.875)} w="semibold" c={PEPTIDE_COLOR} tabular style={styles.value}>
        {value}
        <T size={px(11)} w="semibold" c={mutedFg(0.65)} style={styles.unit}>
          {" "}
          {unit.toUpperCase()}
        </T>
      </T>
    </Settle>
  )
}

/** A rounded track filled from the left; `children` draw over it (day ticks). */
export function MeterBar({
  percent,
  color,
  children,
}: {
  percent: number
  /** A flat fill instead of the violet gradient (overdue, due today). */
  color?: string
  children?: ReactNode
}) {
  const width = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <View style={styles.track}>
      <GlideWidth percent={width} config={meterGlide} style={[styles.fill, color ? { backgroundColor: color } : null]}>
        {!color && (
          <LinearGradient
            colors={[alpha(PEPTIDE_COLOR, 0.6), PEPTIDE_COLOR]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={absoluteFill}
          />
        )}
      </GlideWidth>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { borderTopWidth: 1, borderTopColor: alpha(VIOLET.s300, 0.1), paddingVertical: sp(4), gap: sp(2.5) },
  heading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2) },
  value: { lineHeight: rem(2.25), letterSpacing: rem(1.875) * -0.025 },
  unit: { letterSpacing: px(11) * 0.12 },
  track: {
    height: sp(3),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.035),
    backgroundColor: white(0.06),
    overflow: "hidden",
  },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 9999, overflow: "hidden" },
})
