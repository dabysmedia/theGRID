/**
 * Small parts the Sleep full view repeats: the caption under a section title,
 * a section heading row and the metric tile. Ports of the matching markup in
 * the web app's HubSleepFocus.tsx (`MetricCard`) and SleepStageViews.tsx.
 */
import type { LucideIcon } from "lucide-react-native"
import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { Reveal } from "~/features/hub/areas/sleep/motion"
import { fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { T } from "~/ui/Text"

/** The quiet line under a section title (`type-hud-caption normal-case tracking-normal`). */
export function Caption({
  children,
  opacity = 0.55,
  top = sp(0.5),
}: {
  children: ReactNode
  opacity?: number
  /** Space above, in points. */
  top?: number
}) {
  return (
    <T v="hudCaption" c={mutedFg(opacity)} style={[styles.caption, { marginTop: top }]}>
      {children}
    </T>
  )
}

/** A section's heading: title and caption on the left, a small note on the right. */
export function SectionHeading({
  title,
  caption,
  note,
  noteColor = mutedFg(0.45),
  noteWidth,
  delay,
}: {
  title: string
  caption?: string
  note: string
  noteColor?: string
  /** Caps the note so it breaks onto a second line and leaves the caption room. */
  noteWidth?: number
  delay: number
}) {
  return (
    <Reveal delay={delay} style={styles.heading}>
      <View style={styles.headingText}>
        <T v="hudSubsection" accessibilityRole="header">
          {title}
        </T>
        {caption ? <Caption opacity={0.5}>{caption}</Caption> : null}
      </View>
      <T v="hudMicro" c={noteColor} style={[styles.note, noteWidth ? { maxWidth: noteWidth } : null]}>
        {note}
      </T>
    </Reveal>
  )
}

/** One sleep metric: icon and label, the value, a line that says where it came from. */
export function MetricCard({
  label,
  value,
  unit,
  detail,
  icon: Icon,
  delay,
  accent = "#a5b4fc",
  minHeight,
}: {
  label: string
  value: string
  unit?: string
  detail: string
  icon: LucideIcon
  /** Entrance delay in milliseconds, as on the web. */
  delay: number
  accent?: string
  /** The web tile is at least 1.15 : 1; the row passes the height that makes. */
  minHeight?: number
}) {
  return (
    <Reveal delay={delay} style={[styles.metric, minHeight ? { minHeight } : null]}>
      <View
        accessible
        accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ""}. ${detail}`}
        style={styles.metricBody}
      >
        <View style={styles.metricLabel}>
          <Icon size={sp(4)} color={accent} strokeWidth={2} />
          <T v="hudMicro" numberOfLines={1} style={styles.metricLabelText}>
            {label}
          </T>
        </View>
        <View style={styles.metricValue}>
          <T size={rem(1.65)} w="semibold" c={fg(0.9)} tabular style={styles.metricValueText}>
            {value}
          </T>
          {unit ? (
            <T size={px(10)} c={mutedFg(0.5)} style={styles.metricUnit}>
              {unit}
            </T>
          ) : null}
        </View>
        <T size={px(10)} c={mutedFg(0.52)} style={styles.metricDetail}>
          {detail}
        </T>
      </View>
    </Reveal>
  )
}

const styles = StyleSheet.create({
  caption: { letterSpacing: 0 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  headingText: { flex: 1, minWidth: 0 },
  note: { flexShrink: 0 },
  metric: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.065),
    backgroundColor: white(0.025),
    padding: sp(3.5),
  },
  metricBody: { flex: 1 },
  metricLabel: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  metricLabelText: { flexShrink: 1 },
  metricValue: { flexDirection: "row", alignItems: "baseline", gap: sp(1.5), marginTop: sp(2) },
  metricValueText: { lineHeight: rem(1.65) * 1.625, letterSpacing: rem(1.65) * -0.025 },
  metricUnit: { textTransform: "uppercase", letterSpacing: px(10) * 0.12 },
  metricDetail: { marginTop: "auto", paddingTop: sp(2), lineHeight: px(10) * 1.625 },
})
