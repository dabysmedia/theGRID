/**
 * Marks that come alive as their area scrolls into view, and the small parts
 * every area's detail card is built from. Native counterparts of the web app's
 * `.feed-grow-y / .feed-fade / .feed-rise / .feed-pop` classes and of
 * DetailHeading / MiniStat / StatChip / GoalLine in HubFeedDetails.tsx.
 */
import type { LucideIcon } from "lucide-react-native"
import type { ReactNode } from "react"
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from "react-native-reanimated"

import { inset } from "~/features/hub/glass"
import { ExpandGlyph, useCardGlyph, useFeedProgress } from "~/features/hub/feed/Feed"
import { colors, mutedFg, px, radius, sp, wash, white } from "~/theme"
import { DashedLine } from "~/ui/DashedLine"
import { T } from "~/ui/Text"

/** A chart's stagger: `step` is the delay per mark, `span` = step × last index (so the last mark lands at p = 1). */
export type Stagger = { step?: number; span?: number }

/**
 * One mark's growth, 0 → 1, staggered by its index (the web's `--g`):
 * g = clamp(p × (1 + span) − index × step).
 */
export function useGrow(index = 0, { step = 0, span = 0 }: Stagger = {}): SharedValue<number> {
  const p = useFeedProgress()
  return useDerivedValue(() => Math.max(0, Math.min(1, p.value * (1 + span) - index * step)))
}

type MarkProps = Stagger & { index?: number; children?: ReactNode; style?: StyleProp<ViewStyle> }

/** Grows up from its bottom edge: a bar. */
export function GrowY({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleY: Math.max(0.001, g.value) }] }))
  return <Animated.View style={[{ transformOrigin: "bottom" }, style, animated]}>{children}</Animated.View>
}

/** Grows out from its left edge: a progress fill. */
export function GrowX({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.001, g.value) }] }))
  return <Animated.View style={[{ transformOrigin: "left" }, style, animated]}>{children}</Animated.View>
}

/** Fades in: a label, a goal line. */
export function Fade({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ opacity: g.value }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** Fades in while rising 10pt: a tile, a chip. */
export function Rise({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ opacity: g.value, transform: [{ translateY: (1 - g.value) * 10 }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** Fades in while scaling up from 30%: a dot, a badge. */
export function Pop({ index, step, span, children, style }: MarkProps) {
  const g = useGrow(index, { step, span })
  const animated = useAnimatedStyle(() => ({ opacity: g.value, transform: [{ scale: 0.3 + g.value * 0.7 }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/* ── Detail card parts ──────────────────────────────────────────────────── */

export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`
}

/** A detail card's first line: a small caps title on the left, a summary on the right. */
export function DetailHeading({ title, children }: { title: string; children?: ReactNode }) {
  // On a card that opens its area, the first heading ends in the expand glyph.
  const glyph = useCardGlyph()
  const summary =
    children != null ? (
      <T size={px(11)} c="#b5c0cb" tabular>
        {children}
      </T>
    ) : null
  return (
    <View style={styles.heading}>
      <T v="hudMicro" numberOfLines={1} adjustsFontSizeToFit style={styles.headingTitle}>
        {title}
      </T>
      {glyph ? (
        <View style={styles.headingEnd}>
          {summary}
          <ExpandGlyph shown={glyph.shown} color={glyph.color} />
        </View>
      ) : (
        summary
      )}
    </View>
  )
}

/** Inline emphasis inside a DetailHeading summary: `<Strong>2</Strong> of 7 at goal`. */
export function Strong({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <T size={px(11)} w="semibold" c={color ?? colors.foreground} tabular>
      {children}
    </T>
  )
}

/** A small stat tile; put three in a row with `flex: 1` each. */
export function MiniStat({
  label,
  value,
  unit,
  detail,
  index,
}: {
  label: string
  value: ReactNode
  unit?: string
  detail?: ReactNode
  index: number
}) {
  return (
    <Rise index={index} step={0.05} span={0.1} style={styles.miniStat}>
      <T v="hudMicro" numberOfLines={1} adjustsFontSizeToFit style={styles.headingTitle}>
        {label}
      </T>
      <T v="sm" w="semibold" tabular numberOfLines={1} style={{ marginTop: sp(1) }}>
        {value}
        {unit ? (
          <T size={px(10)} w="medium" c={colors.mutedForeground}>
            {" "}
            {unit}
          </T>
        ) : null}
      </T>
      {detail != null && (
        <T size={px(10)} c={mutedFg(0.7)} numberOfLines={1}>
          {detail}
        </T>
      )}
    </Rise>
  )
}

/** One fact that explains itself: icon, value, a word for what it is. Goes in a wrapping row. */
export function StatChip({
  icon: Icon,
  color,
  value,
  label,
  index,
}: {
  icon: LucideIcon
  color: string
  value: ReactNode
  label: string
  index: number
}) {
  return (
    <Rise index={index} step={0.05} span={0.1} style={styles.statChip}>
      <View style={[styles.statChipIcon, { backgroundColor: wash(color, 18) }]}>
        <Icon size={sp(3)} color={color} strokeWidth={2.2} />
      </View>
      <T size={px(12)} w="semibold" tabular>
        {value}
      </T>
      <T size={px(11)} c={colors.mutedForeground} numberOfLines={1}>
        {label}
      </T>
    </Rise>
  )
}

/**
 * The dashed amber goal line across a chart. Place it inside the chart's
 * relatively-positioned plot area; `bottom` is how far up it sits ("62%").
 */
export function GoalLine({ bottom, label }: { bottom: DimensionValue; label: string }) {
  return (
    <Fade style={[styles.goalLine, { bottom }]}>
      <DashedLine color="rgba(252, 211, 77, 0.9)" thickness={1.5} />
      <T size={px(8)} w="semibold" c="rgba(252, 211, 77, 0.85)" style={styles.goalLabel}>
        {label.toUpperCase()}
      </T>
    </Fade>
  )
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  headingTitle: { flexShrink: 1, fontSize: 10, lineHeight: 14, letterSpacing: 1, color: "#9ca7b2" },
  headingEnd: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  miniStat: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    ...inset,
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
  },
  statChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: white(0.07),
    ...inset,
    paddingVertical: sp(1),
    paddingLeft: sp(1),
    paddingRight: sp(2.5),
  },
  statChipIcon: { width: sp(5), height: sp(5), borderRadius: 9999, alignItems: "center", justifyContent: "center" },
  goalLine: { position: "absolute", left: 0, right: 0, height: 1, zIndex: 10 },
  goalLabel: { position: "absolute", top: -sp(3.5), right: 0, letterSpacing: px(8) * 0.14 },
})
