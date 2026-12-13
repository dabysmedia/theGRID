/**
 * Protocol's scroll detail: where the dose cycle stands (a pill per day), the
 * last dose and how it has stepped, the last few doses as bars, and hunger
 * against the person's usual. Port of `ProtocolDetail` in HubBodyDetails.tsx.
 *
 * Motion: the marks grow in with the section's scroll progress. Phone-only,
 * where the web jumps: after an appetite log the hunger dot and the usual
 * tick glide along the scale to their new places.
 */
import { addDays, format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { CalendarDays, Check, Syringe, TrendingDown, TrendingUp } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, { useAnimatedStyle } from "react-native-reanimated"

import { compareToUsual, doseCycle, doseHistory } from "@/lib/hub-body-feed"
import { PEPTIDE_COLOR, injectionSiteLabel } from "@/lib/peptides"
import { parseLocalDate } from "@/lib/utils"

import { trimMg, type ProtocolState } from "~/features/hub/areas/protocol/data"
import { useGlide } from "~/features/hub/areas/water/motion"
import { AMBER_200, EMERALD_200 } from "~/features/hub/areas/water/palette"
import { FeedDetailCard } from "~/features/hub/feed/Feed"
import { DetailHeading, Fade, GrowX, GrowY, StatChip, Strong } from "~/features/hub/feed/marks"
import { alpha, colors, fg, mutedFg, px, rem, sp, tint, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

/** Doses and hunger logs drawn as bars. */
const RECENT_DOSES = 6
const RECENT_HUNGER = 7
const HUNGER_TRACK = ["rgba(52, 211, 153, 0.4)", "rgba(251, 191, 36, 0.4)", "rgba(251, 113, 133, 0.45)"] as const

export function ProtocolDetail({ protocol }: { protocol: ProtocolState }) {
  const { next, lastDoseMg, lastInjectedAt, todayMg, intervalDays, entries, lastSiteUsed, dosedWeekCount, hungerLogs } = protocol
  const [scaleWidth, setScaleWidth] = useState(0)

  const cycle = next ? doseCycle(next.daysUntil, intervalDays) : null
  const late = next?.overdue ?? false
  const history = doseHistory(entries)
  const doses = (history?.doses ?? []).slice(-RECENT_DOSES)
  const maxDose = Math.max(...doses.map((dose) => dose.doseMg), 0)
  const hunger = [...hungerLogs]
    .filter((log) => log.hungerLevel >= 1)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-RECENT_HUNGER)
  const latestHunger = hunger[hunger.length - 1]
  // Hunger against the days before it: lower is the protocol doing its job.
  const hungerUsual = latestHunger
    ? compareToUsual(
        latestHunger.hungerLevel,
        hunger.slice(0, -1).map((log) => log.hungerLevel),
        { higherIsBetter: false, tolerance: 1 },
      )
    : null
  const segments = cycle && cycle.interval <= 14 ? cycle.interval : 0
  const fill = late ? colors.negative : PEPTIDE_COLOR
  // Older rows carry a long site name ("Abdomen — upper left"); the area is enough here.
  const site = lastSiteUsed ? injectionSiteLabel(lastSiteUsed).split(" — ")[0].toLowerCase() : null

  const hungerAt = latestHunger ? (Math.min(10, latestHunger.hungerLevel) - 1) / 9 : 0
  const usualAt = hungerUsual ? (hungerUsual.usual - 1) / 9 : 0
  const usualLabelAt = Math.min(Math.max(usualAt * scaleWidth, rem(0.75)), Math.max(scaleWidth - rem(0.75), rem(0.75)))

  return (
    <FeedDetailCard accent={PEPTIDE_COLOR}>
      {todayMg > 0 ? (
        <View style={styles.heading}>
          <T v="hudMicro" numberOfLines={1} style={styles.headingTitle}>
            This cycle
          </T>
          <View style={styles.dosed}>
            <Check size={sp(3)} color={EMERALD_200} strokeWidth={2.4} />
            <Strong color={EMERALD_200}>Dosed today</Strong>
          </View>
        </View>
      ) : (
        <DetailHeading title="This cycle">
          {cycle ? (
            <>
              day <Strong>{Math.max(cycle.elapsed, 1)}</Strong> of {cycle.interval}
            </>
          ) : null}
        </DetailHeading>
      )}

      {cycle && next ? (
        <View style={styles.cycle}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={
              late
                ? `Dose is ${cycle.late} ${cycle.late === 1 ? "day" : "days"} overdue`
                : `Day ${cycle.elapsed} of ${cycle.interval} in the dose cycle`
            }
          >
            {segments ? (
              <View style={styles.segments}>
                {Array.from({ length: segments }, (_, index) => (
                  <View key={index} style={styles.segment}>
                    {index < cycle.elapsed && (
                      <GrowX
                        index={index}
                        step={0.07}
                        span={0.07 * Math.max(segments - 1, 0)}
                        style={[styles.segmentFill, { backgroundColor: fill }]}
                      />
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.segment}>
                <GrowX style={[styles.segmentFill, { width: `${cycle.fraction * 100}%`, backgroundColor: fill }]} />
              </View>
            )}
          </View>
          {/* Each pill is a day: its weekday underneath, today in bold, the syringe on dose day. */}
          {segments > 0 && (
            <View style={styles.weekdays} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {Array.from({ length: segments }, (_, index) => {
                const today = !late && index === cycle.elapsed - 1
                return (
                  <View key={index} style={styles.weekday}>
                    {index === segments - 1 ? (
                      <Syringe size={sp(3)} color={fill} strokeWidth={2} />
                    ) : (
                      <T
                        size={px(9)}
                        w={today ? "bold" : "regular"}
                        c={today ? colors.foreground : mutedFg(0.6)}
                        style={styles.weekdayText}
                      >
                        {format(addDays(parseLocalDate(next.nextDateKey), index - (segments - 1)), "EEEEE")}
                      </T>
                    )}
                  </View>
                )
              })}
            </View>
          )}
          <View style={styles.cycleEnds}>
            <T size={px(10)} c={mutedFg(0.75)} tabular numberOfLines={1} style={styles.cycleEnd}>
              Last dose{lastInjectedAt ? ` · ${format(new Date(lastInjectedAt), "EEE, MMM d")}` : ""}
            </T>
            <T
              size={px(10)}
              w={late ? "semibold" : "medium"}
              c={late ? colors.negative : fg(0.85)}
              tabular
              numberOfLines={1}
              style={[styles.cycleEnd, styles.right]}
            >
              {late ? "Was due" : "Next dose"} · {next.nextLabel}
            </T>
          </View>
        </View>
      ) : (
        <View style={styles.emptyNote}>
          <T size={px(11)} c={colors.mutedForeground} style={styles.emptyText}>
            No dose logged yet. Log your first shot to start the cycle.
          </T>
        </View>
      )}

      {(lastDoseMg != null || dosedWeekCount > 0) && (
        <View style={styles.chips}>
          {lastDoseMg != null && (
            <StatChip
              index={0}
              icon={Syringe}
              color={PEPTIDE_COLOR}
              value={`${trimMg(lastDoseMg)} mg`}
              label={site ? `last · ${site}` : "last dose"}
            />
          )}
          {history?.previous != null && (
            <StatChip
              index={1}
              icon={history.current > history.previous ? TrendingUp : TrendingDown}
              color={PEPTIDE_COLOR}
              value={`${trimMg(history.previous)} → ${trimMg(history.current)} mg`}
              label={format(new Date(history.since), "MMM d")}
            />
          )}
          {dosedWeekCount > 0 && (
            <StatChip
              index={2}
              icon={CalendarDays}
              color={PEPTIDE_COLOR}
              value={`${dosedWeekCount} ${dosedWeekCount === 1 ? "week" : "weeks"}`}
              label="on protocol"
            />
          )}
        </View>
      )}

      {doses.length > 1 && (
        <>
          <View style={styles.block}>
            <DetailHeading title={`Last ${doses.length} doses`}>mg per dose</DetailHeading>
          </View>
          <View style={styles.doses}>
            {doses.map((dose, index) => {
              const latest = index === doses.length - 1
              // Name the amount only where it changes (and on the first and latest bar).
              const named = index === 0 || latest || dose.stepped
              const stagger = { step: 0.07, span: 0.07 * (doses.length - 1) }
              return (
                <View
                  key={dose.injectedAt}
                  style={styles.dose}
                  accessible
                  accessibilityLabel={`${format(new Date(dose.injectedAt), "MMM d")}: ${trimMg(dose.doseMg)} milligrams`}
                >
                  <Fade index={index} {...stagger} style={styles.doseLabel}>
                    <T
                      size={px(10)}
                      w="semibold"
                      c={latest ? colors.foreground : colors.mutedForeground}
                      tabular
                      numberOfLines={1}
                      style={styles.doseLabelText}
                    >
                      {named ? `${trimMg(dose.doseMg)} mg` : ""}
                    </T>
                  </Fade>
                  <View style={styles.doseBarBox}>
                    <GrowY
                      index={index}
                      {...stagger}
                      style={[
                        styles.doseBar,
                        { height: `${Math.max(14, maxDose > 0 ? (dose.doseMg / maxDose) * 100 : 0)}%` },
                        latest ? styles.doseBarLatest : { backgroundColor: alpha(PEPTIDE_COLOR, 0.38) },
                      ]}
                    >
                      {latest && (
                        <LinearGradient colors={[tint(PEPTIDE_COLOR, 70), PEPTIDE_COLOR]} style={StyleSheet.absoluteFill} />
                      )}
                    </GrowY>
                  </View>
                  <T size={px(9)} c={mutedFg(0.65)} tabular numberOfLines={1}>
                    {format(new Date(dose.injectedAt), "MMM d")}
                  </T>
                </View>
              )
            })}
          </View>
        </>
      )}

      {latestHunger && (
        <View style={styles.block}>
          <DetailHeading title="Hunger">
            {hungerUsual ? (
              <Strong
                color={
                  hungerUsual.verdict === "better"
                    ? EMERALD_200
                    : hungerUsual.verdict === "worse"
                      ? AMBER_200
                      : colors.mutedForeground
                }
              >
                {hungerUsual.verdict === "better"
                  ? "Lower than usual"
                  : hungerUsual.verdict === "worse"
                    ? "Higher than usual"
                    : "About usual"}
              </Strong>
            ) : null}
          </DetailHeading>
          {/* A 1–10 scale read straight off the graphic: the numbered dot is the latest log, the tick is the usual. */}
          <View
            style={styles.scale}
            onLayout={(event) => setScaleWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Hunger ${latestHunger.hungerLevel} out of 10${hungerUsual ? `, usual ${hungerUsual.usual}` : ""}`}
          >
            <LinearGradient colors={HUNGER_TRACK} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.scaleTrack} />
            {scaleWidth > 0 && hungerUsual && (
              <>
                <SlideX x={usualLabelAt} style={[styles.anchor, styles.usualLabel]}>
                  <Fade style={styles.anchorBox}>
                    <T size={px(9)} w="medium" c={colors.mutedForeground} tabular style={styles.usualText}>
                      usual {hungerUsual.usual}
                    </T>
                  </Fade>
                </SlideX>
                <SlideX x={usualAt * scaleWidth} style={styles.anchor}>
                  <Fade style={styles.anchorBox}>
                    <View style={styles.usualTick} />
                  </Fade>
                </SlideX>
              </>
            )}
            {scaleWidth > 0 && (
              <SlideX x={hungerAt * scaleWidth} style={styles.anchor}>
                <Fade style={styles.anchorBox}>
                  <View style={styles.hungerDot}>
                    <T size={px(10)} w="bold" c="#000000" tabular style={styles.hungerDotText}>
                      {latestHunger.hungerLevel}
                    </T>
                  </View>
                </Fade>
              </SlideX>
            )}
          </View>
          <View style={styles.scaleEnds} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <T size={px(9)} c={mutedFg(0.6)} style={styles.scaleEnd}>
              NOT HUNGRY
            </T>
            <T size={px(9)} c={mutedFg(0.6)} style={styles.scaleEnd}>
              VERY HUNGRY
            </T>
          </View>
        </View>
      )}
    </FeedDetailCard>
  )
}

/** A mark on the hunger scale that glides to a new place instead of jumping (phone-only). */
function SlideX({ x, style, children }: { x: number; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const left = useGlide(x)
  const animated = useAnimatedStyle(() => ({ left: left.value }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(3) },
  headingTitle: { flexShrink: 1 },
  dosed: { flexDirection: "row", alignItems: "center", gap: sp(1) },
  cycle: { marginTop: sp(3) },
  segments: { flexDirection: "row", gap: sp(1) },
  segment: { flex: 1, height: sp(2), borderRadius: 9999, backgroundColor: white(0.07), overflow: "hidden" },
  segmentFill: { position: "absolute", left: 0, top: 0, bottom: 0, width: "100%", borderRadius: 9999 },
  weekdays: { flexDirection: "row", gap: sp(1), marginTop: sp(1.5) },
  weekday: { flex: 1, height: sp(3), alignItems: "center", justifyContent: "center" },
  weekdayText: { lineHeight: sp(3) },
  cycleEnds: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: sp(2), marginTop: sp(1.5) },
  cycleEnd: { flexShrink: 1, minWidth: 0 },
  right: { textAlign: "right" },
  emptyNote: {
    marginTop: sp(3),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: white(0.1),
    paddingHorizontal: sp(3),
    paddingVertical: sp(4),
  },
  emptyText: { textAlign: "center", lineHeight: px(11) * 1.625 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5), marginTop: sp(3.5) },
  block: { marginTop: sp(4) },
  doses: { flexDirection: "row", alignItems: "flex-end", gap: sp(1.5), marginTop: sp(2) },
  dose: { flex: 1, minWidth: 0, alignItems: "center", gap: sp(1) },
  doseLabel: { height: sp(3.5), justifyContent: "center" },
  doseLabelText: { lineHeight: sp(3.5) },
  doseBarBox: { width: "100%", height: sp(10), justifyContent: "flex-end" },
  doseBar: { width: "100%", borderRadius: rem(0.375), overflow: "hidden" },
  doseBarLatest: { boxShadow: `0 0 12px ${alpha(PEPTIDE_COLOR, 0.45)}` },
  scale: { marginHorizontal: sp(2.5), marginTop: sp(8), height: sp(2) },
  scaleTrack: { ...absoluteFill, borderRadius: 9999 },
  // A zero-size point on the track that its mark centres itself on.
  anchor: { position: "absolute", top: sp(1), width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  anchorBox: { width: 0, height: 0, alignItems: "center", justifyContent: "center" },
  usualLabel: { top: -sp(2.5) - px(9) * 0.75 },
  usualText: { width: rem(4), textAlign: "center" },
  usualTick: { width: sp(0.5), height: sp(4), borderRadius: 9999, backgroundColor: white(0.6) },
  hungerDot: {
    width: sp(5),
    height: sp(5),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    boxShadow: "0 0 10px rgba(255, 255, 255, 0.35)",
  },
  hungerDotText: { lineHeight: sp(5) },
  scaleEnds: { flexDirection: "row", justifyContent: "space-between", marginTop: sp(3) },
  scaleEnd: { letterSpacing: px(9) * 0.12 },
})
