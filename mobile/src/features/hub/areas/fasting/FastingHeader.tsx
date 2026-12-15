/**
 * Fasting's header, in the shape Water and Cardio share (TrackerHeader): the
 * small dial as the glyph, then one line level with its middle: the area's
 * name, where the day stands (the fast so far against its goal, or what is
 * left of the eating window), and More at the end. No "+": starting and ending
 * a fast are the detail's own buttons.
 */
import { useId } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { ratioLabel } from "@/lib/fasting-cycle"

import type { FastingState } from "~/features/hub/areas/fasting/data"
import { FastDial } from "~/features/hub/areas/fasting/FastDial"
import { FASTING_COLOR } from "~/features/hub/areas/fasting/palette"
import { Settle } from "~/features/hub/areas/water/motion"
import { FeedAreaTitle, FeedMoreToggle, type FeedMoreState } from "~/features/hub/feed/Feed"
import { mutedFg, px, rem, sp, ui } from "~/theme"
import { T } from "~/ui/Text"

const GLOW = sp(24)

/** "9:05": hours and minutes, the countdown's own shape without the seconds (the line is short). */
function hoursMinutes(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`
}

/** The header's figure: the fast so far against its goal, the window left, or the plan. */
function headline(fasting: FastingState): { value: string; unit: string } {
  const { view, now, loading, failed } = fasting
  if (loading || failed) return { value: "—", unit: "" }
  if (view.phase === "fasting") return { value: hoursMinutes(now - view.startedAt), unit: `/ ${view.fast.goalHours}h` }
  if (view.phase === "eating") return { value: hoursMinutes(view.closesAt - now), unit: "left" }
  return { value: ratioLabel(view.plan.fastHours), unit: "off" }
}

export function FastingHeader({ fasting, more }: { fasting: FastingState; more: FeedMoreState }) {
  const glowId = "fastingGlow" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const { value, unit } = headline(fasting)
  const note = fasting.failed ? "Could not load fasting" : null

  return (
    <View style={styles.row}>
      {/* A soft pool of the area's colour behind its glyph. */}
      <Svg width={GLOW} height={GLOW} style={styles.glow} pointerEvents="none">
        <Defs>
          <RadialGradient id={glowId} cx="0.4" cy="0.5" r="0.5" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={FASTING_COLOR} stopOpacity={0.1} />
            <Stop offset="0.68" stopColor={FASTING_COLOR} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
      </Svg>

      <View style={styles.glyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <FastDial view={fasting.view} now={fasting.now} size={sp(10)} stroke={ui(3.5)} mini />
      </View>

      <View style={styles.text}>
        <View style={styles.titleRow}>
          <View style={styles.titleLine}>
            <View style={styles.title}>
              <FeedAreaTitle color={FASTING_COLOR}>Fasting</FeedAreaTitle>
            </View>
            {/* Settles in when the phase turns, not with every minute. */}
            <Settle value={fasting.view.phase} style={styles.valueLine}>
              <T size={rem(1.125)} w="bold" tabular numberOfLines={1} style={styles.value}>
                {value}
              </T>
              {unit ? (
                <T size={px(10)} w="medium" c={mutedFg(0.65)} numberOfLines={1} style={styles.unit}>
                  {unit}
                </T>
              ) : null}
            </Settle>
          </View>
          <FeedMoreToggle {...more} color={FASTING_COLOR} title="Fasting" shape="pill" />
        </View>

        {note ? (
          <T size={px(10)} c={mutedFg(0.55)} numberOfLines={1} style={styles.under}>
            {note}
          </T>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  glow: { position: "absolute", left: 0, top: "50%", marginTop: -GLOW / 2 },
  glyph: { width: sp(10), height: rem(4), alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(2) },
  titleLine: { flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(2.5) },
  title: { flexShrink: 0 },
  valueLine: { flexShrink: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  value: { flexShrink: 0, lineHeight: rem(1.5), letterSpacing: rem(1.125) * -0.025 },
  unit: { flexShrink: 1, textTransform: "uppercase", letterSpacing: px(10) * 0.025 },
  under: { position: "absolute", left: 0, right: 0, top: "100%", marginTop: sp(1.5) },
})
